import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { apiRouter } from './api/routes.js';
import { pipeline } from './orchestrator/pipeline.js';
import { storage } from './db/storage.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 5000;
// Local-first by default: the API can send email and change data, so do not expose it to the LAN
// unless the operator explicitly asks for it with HOST=0.0.0.0.
const HOST = process.env.HOST || '127.0.0.1';

app.disable('x-powered-by');
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const allowed = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
      callback(null, allowed);
    },
  })
);
app.use(express.json({ limit: '1mb' }));

app.get('/health', (_req, res) => {
  res.json({
    status: 'ONLINE',
    system: 'LocalLead AI',
    version: '2.0.0',
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

app.use('/api', apiRouter);

// Serve the production dashboard when it has been built.
const frontendDist = path.resolve(__dirname, '../../frontend/dist');
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

app.use((req, res) => {
  res.status(404).json({ success: false, error: 'Not found: ' + req.method + ' ' + req.path });
});

app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  // Malformed JSON and other client mistakes are not server failures.
  const status = Number(err?.status || err?.statusCode || 0);
  if (status >= 400 && status < 500) {
    const message =
      err?.type === 'entity.parse.failed'
        ? 'Request body is not valid JSON'
        : err?.type === 'entity.too.large'
          ? 'Request body is too large'
          : err?.message || 'Bad request';
    res.status(status).json({ success: false, error: message });
    return;
  }

  console.error('[server] Unhandled error:', err);
  res.status(500).json({ success: false, error: 'Internal server error' });
});

const server = app.listen(PORT, HOST, () => {
  console.log('=======================================================');
  console.log('  LocalLead AI running on http://localhost:' + PORT);
  console.log('  Health: http://localhost:' + PORT + '/health');
  console.log('  Data:   OpenStreetMap (free, no API key)');
  console.log('=======================================================');
  storage.addLog('SYSTEM', 'SUCCESS', 'LocalLead AI v2 started on port ' + PORT);
  pipeline.startScheduler();
});

process.on('unhandledRejection', (reason) => {
  console.error('[server] Unhandled promise rejection:', reason);
  storage.addLog('SYSTEM', 'ERROR', 'Unhandled rejection: ' + String(reason));
});

function shutdown(signal: string) {
  console.log('\n[server] ' + signal + ' received, flushing data...');
  storage.addLog('SYSTEM', 'INFO', 'Server shutting down (' + signal + ')');
  pipeline.stopScheduler();
  storage.flush();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 4000);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
