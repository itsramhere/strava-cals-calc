export const metMap: Record<string, number> = {
  'Run': 9.8,
  'Ride': 8.0,
  'Swim': 8.3,
  'Walk': 3.5,
  'Hike': 6.0,
  'Workout': 6.0,
  'WeightTraining': 3.5,
  'Yoga': 2.5,
  'Rowing': 7.0,
  'Crossfit': 8.0
};

export function getMetValue(activityType: string): number {
  return metMap[activityType] || 5.0;
}

export function calculateCalories(activityType: string, weightKg: number, durationSeconds: number): number {
  const met = getMetValue(activityType);
  const durationHours = durationSeconds / 3600;
  return Math.round(met * weightKg * durationHours);
}

export function calculateBMR(weightKg: number, heightCm: number, age: number, gender: string): number {
  // Mifflin-St Jeor Equation
  let bmr = (10 * weightKg) + (6.25 * heightCm) - (5 * age);
  if (gender.toLowerCase() === 'male' || gender.toLowerCase() === 'm') {
    bmr += 5;
  } else {
    bmr -= 161;
  }
  return Math.round(bmr);
}
