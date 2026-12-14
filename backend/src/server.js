import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';

import { env, assertEnv } from './config/env.js';
import { getPrisma, disconnectPrisma } from './config/database.js';
import { notFoundHandler, errorHandler } from './middleware/error.js';

assertEnv();

const app = express();

// Security and request middleware
app.use(helmet());

app.use(cors({
  origin(origin, callback) {
    if (!origin || env.corsOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error('Not allowed by CORS'));
  },
}));

app.use(express.json({ limit: env.requestBodyLimit }));
app.use(express.urlencoded({ extended: true }));

if (env.logRequests) {
  app.use(morgan(env.isProduction ? 'combined' : 'dev'));
}

// Basic API information
app.get('/', (_req, res) => {
  res.json({
    name: 'Rosterly API',
    status: 'running',
  });
});

// Health check, including database connectivity
app.get('/api/health', async (_req, res, next) => {
  try {
    await getPrisma().$queryRaw`SELECT 1`;
    res.json({
      status: 'ok',
      database: 'connected',
    });
  } catch (error) {
    next(error);
  }
});

// Unknown routes and centralized error handling
app.use(notFoundHandler);
app.use(errorHandler);

// Start server
const server = app.listen(env.port, () => {
  console.log(`Rosterly API running on port ${env.port}`);
});

// Graceful shutdown
async function shutdown(signal) {
  console.log(`${signal} received. Shutting down...`);

  server.close(async () => {
    try {
      await disconnectPrisma();
      process.exit(0);
    } catch (error) {
      console.error('Error during shutdown:', error);
      process.exit(1);
    }
  });
}

process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));
