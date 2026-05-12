import type { FastifyInstance } from 'fastify';
import axios from 'axios';
import { prisma } from '../utils/prisma.js';
import { calculateCalories, getMetValue, calculateBMR } from '../utils/met.js';
import { getValidAccessToken } from '../utils/stravaToken.js';

export default async function apiRoutes(server: FastifyInstance) {
  
  // Update User Metrics (Height/Weight/Age/Gender)
  server.post('/api/user/metrics', async (request, reply) => {
    const userId = request.cookies.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });

    const { height, weight, age, gender } = request.body as { height?: number, weight?: number, age?: number, gender?: string };

    // --- Fix #2: Validate all inputs before trusting them ---
    const updateData: { height?: number; weight?: number; age?: number; gender?: string } = {};

    if (height !== undefined) {
      if (typeof height !== 'number' || height < 50 || height > 280) {
        return reply.status(400).send({ error: 'Height must be a number between 50 and 280 cm.' });
      }
      updateData.height = height;
    }
    if (weight !== undefined) {
      if (typeof weight !== 'number' || weight < 20 || weight > 500) {
        return reply.status(400).send({ error: 'Weight must be a number between 20 and 500 kg.' });
      }
      updateData.weight = weight;
    }
    if (age !== undefined) {
      if (typeof age !== 'number' || !Number.isInteger(age) || age < 10 || age > 120) {
        return reply.status(400).send({ error: 'Age must be a whole number between 10 and 120.' });
      }
      updateData.age = age;
    }
    if (gender !== undefined) {
      if (gender !== 'Male' && gender !== 'Female') {
        return reply.status(400).send({ error: 'Gender must be "Male" or "Female".' });
      }
      updateData.gender = gender;
    }

    if (Object.keys(updateData).length === 0) {
      return reply.status(400).send({ error: 'No valid fields provided to update.' });
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data: updateData,
      select: { id: true, height: true, weight: true, age: true, gender: true }
    });

    return { success: true, user };
  });

  // Calculate user BMR endpoint
  server.get('/api/user/bmr', async (request, reply) => {
    const userId = request.cookies.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.weight || !user.height || !user.age || !user.gender) {
      return { bmr: null, message: "Missing metrics for BMR calculation" };
    }
    
    const bmr = calculateBMR(user.weight, user.height, user.age, user.gender);
    return { bmr };
  });

  // Fetch Activities from Local DB with Pagination and Filtering
  server.get('/api/activities', async (request, reply) => {
    const userId = request.cookies.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });

    const { startDate, endDate, type, page = '1', limit = '10' } = request.query as any;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    // --- Fix #3: Cap limit to a max of 50 to prevent DB DoS ---
    const limitNum = Math.min(50, Math.max(1, parseInt(limit, 10) || 10));
    const skip = (pageNum - 1) * limitNum;

    const whereClause: any = { userId };
    
    if (startDate || endDate) {
      whereClause.startDate = {};
      if (startDate) whereClause.startDate.gte = new Date(startDate);
      if (endDate) whereClause.startDate.lte = new Date(new Date(endDate).getTime() + 86400000);
    }
    
    if (type) {
      // Whitelist allowed activity types
      const allowedTypes = ['Run', 'Ride', 'Swim', 'Walk', 'Hike', 'Workout', 'WeightTraining', 'Yoga', 'Rowing', 'Crossfit'];
      if (!allowedTypes.includes(type)) {
        return reply.status(400).send({ error: 'Invalid activity type.' });
      }
      whereClause.type = type;
    }

    try {
      const totalActivities = await prisma.activity.count({ where: whereClause });
      const activities = await prisma.activity.findMany({
        where: whereClause,
        orderBy: { startDate: 'desc' },
        skip,
        take: limitNum
      });

      return { activities, totalActivities, totalPages: Math.ceil(totalActivities / limitNum), currentPage: pageNum };
    } catch (err) {
      server.log.error(err, 'Failed to fetch local activities');
      // Fix #9: Generic message — don't leak DB internals
      return reply.status(500).send({ error: 'Failed to fetch activities.' });
    }
  });

  // Sync Activities from Strava
  // --- Fix #8: Stricter rate limit — max 5 syncs per minute per user ---
  server.post('/api/activities/sync', {
    config: { rateLimit: { max: 5, timeWindow: '1 minute' } }
  }, async (request, reply) => {
    const userId = request.cookies.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { weight: true, refreshToken: true }
    });

    if (!user || !user.refreshToken) {
      return reply.status(401).send({ error: 'Strava connection required. Please log in again.' });
    }
    
    if (!user.weight) {
      return reply.status(400).send({ error: 'Weight is required to calculate calories. Please update your metrics.' });
    }

    try {
      // getValidAccessToken will auto-refresh if the token is expired
      const accessToken = await getValidAccessToken(userId);

      const stravaUrl = 'https://www.strava.com/api/v3/athlete/activities?per_page=100';
      const response = await axios.get(stravaUrl, {
        headers: { Authorization: `Bearer ${accessToken}` }
      });

      const activitiesToSave = response.data.map((act: any) => {
        const calculatedCalories = calculateCalories(act.type, user.weight!, act.moving_time);
        const metValueUsed = getMetValue(act.type);

        return {
          id: act.id.toString(),
          userId,
          name: act.name,
          type: act.type,
          distance: act.distance,
          movingTime: act.moving_time,
          startDate: new Date(act.start_date),
          averageSpeed: act.average_speed,
          stravaCalories: act.calories || null,
          calculatedCalories,
          elevationGain: act.total_elevation_gain || null,
          averageHeartrate: act.average_heartrate || null,
          mapPolyline: act.map?.summary_polyline || null,
          metValueUsed
        };
      });

      // Upsert activities to database
      for (const act of activitiesToSave) {
        await prisma.activity.upsert({
          where: { id: act.id },
          update: act,
          create: act
        });
      }

      return { success: true, count: activitiesToSave.length };
    } catch (err: any) {
      // Fix #9: Log internally but send a generic message to the client
      server.log.error('Failed to sync Strava activities');
      if (err.response?.status === 401 || err.message?.includes('Strava connection required')) {
        return reply.status(401).send({ error: 'Your Strava session has expired. Please log out and reconnect.' });
      }
      return reply.status(500).send({ error: 'Failed to sync activities from Strava.' });
    }
  });
}
