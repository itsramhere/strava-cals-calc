# Strava Burn 

A web app that connects to your Strava account and calculates your true calories burned using the MET (Metabolic Equivalent of Task) formula — more accurately than Strava's own estimates.

## Features

-  **Strava OAuth Login** — connect securely with your Strava account
-  **MET-based Calorie Calculation** — accurate calories using your body metrics
- **Activity History** — paginated, filterable activity list stored locally
-  **Auto Token Refresh** — Strava tokens are refreshed automatically (no re-login)
-  **BMR Calculator** — shows your Basal Metabolic Rate based on age, height, weight & gender
-  **Activity Detail Modal** — view elevation, heart rate, and a calorie comparison vs Strava's estimate

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React, TypeScript, Vite |
| Backend | Fastify, TypeScript, Node.js |
| Database | PostgreSQL via Prisma ORM |
| Auth | Strava OAuth 2.0 + httpOnly Cookies |

## Getting Started

### Prerequisites
- Node.js 18+
- PostgreSQL running locally
- A [Strava API Application](https://www.strava.com/settings/api)

### Backend Setup

```bash
cd backend
npm install

# Copy the env template and fill in your values
cp .env.example .env

# Push the database schema
npx prisma db push

# Start the dev server
npm run dev
```

### Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

The app will be available at **http://localhost:5173**

## Environment Variables

See [`backend/.env.example`](./backend/.env.example) for all required variables.

>  Never commit your `.env` file. It contains secrets.

## Security

- All API routes are protected by httpOnly cookie authentication
- OAuth login uses a cryptographic `state` parameter to prevent CSRF
- Rate limiting is applied globally (100 req/min) and strictly on sync (5/min)
- All user inputs are validated server-side before hitting the database
