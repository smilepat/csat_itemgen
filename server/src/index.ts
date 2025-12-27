import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { sheetsClient } from './sheets/client';
import { llmClient } from './utils/llmClient';
import routes from './routes';

// Load environment variables
dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Routes
app.use('/api', routes);

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    name: 'CSAT Item Generation System',
    version: '1.0.0',
    endpoints: {
      health: '/api/health',
      requests: '/api/requests',
      runOne: '/api/run-one',
      runById: '/api/run/:id',
      items: '/api/items',
      logs: '/api/logs/:requestId',
      metrics: '/api/metrics',
      tdpPresets: '/api/tdp-presets',
      pDefaults: '/api/p-defaults',
      errorStats: '/api/stats/errors',
      successRate: '/api/stats/success-rate',
    },
  });
});

// Error handling middleware
app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error', message: err.message });
});

// Initialize and start server
async function start() {
  try {
    console.log('Initializing Google Sheets client...');
    await sheetsClient.initialize();
    console.log('Google Sheets client initialized.');

    console.log('Initializing LLM client...');
    llmClient.initialize();
    console.log('LLM client initialized.');

    app.listen(PORT, () => {
      console.log(`Server is running on http://localhost:${PORT}`);
      console.log(`API endpoints available at http://localhost:${PORT}/api`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

start();
