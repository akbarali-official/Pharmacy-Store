import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config';
import { prisma } from './db';
import { errorHandler, wrap } from './middleware';
import { r as authR } from './routes/auth';
import { r as settingsR } from './routes/settings';
import { r as catalogR } from './routes/catalog';
import { r as inventoryR } from './routes/inventory';
import { r as posR } from './routes/pos';
import { r as partnersR } from './routes/partners';
import { r as financeR } from './routes/finance';
import { r as reportsR } from './routes/reports';
import { r as storeR } from './routes/store';
import { r as analyticsR } from './routes/analytics';
import { r as rxR } from './routes/rx';
import { r as securityR } from './routes/security';
import { r as branchesR } from './routes/branches';
import { r as stockcountR } from './routes/stockcount';
import { r as creditR } from './routes/credit';
import { r as dataioR } from './routes/dataio';
import { r as payablesR } from './routes/payables';
import { r as toolsR } from './routes/tools';
import { r as signupR } from './routes/signup';

export const app = express();
app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors((req: any, cb: any) => {
  const origin = req.headers.origin;
  const url = req.originalUrl || req.url || '';
  const isDecideLink = url.startsWith('/api/v1/platform/decide');
  if (!origin || isDecideLink || config.corsOrigins.includes(origin)) {
    cb(null, { origin: true });
  } else {
    cb(new Error('CORS: this website is not allowed'));
  }
}));
app.use(express.json({ limit: '1mb' }));

const api = express.Router();
api.get('/health', wrap(async (_req: any, res: any) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({ ok: true, time: new Date().toISOString() });
}));
[signupR, securityR, creditR, authR, settingsR, catalogR, inventoryR, posR, partnersR, financeR, reportsR, storeR, toolsR, payablesR, dataioR, stockcountR, branchesR, rxR, analyticsR].forEach((rt) => api.use(rt));
app.use('/api/v1', api);
app.use((_req, res) => res.status(404).json({ error: 'Route not found' }));
app.use(errorHandler);
