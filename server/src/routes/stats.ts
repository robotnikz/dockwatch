import { Router, type Request, type Response } from 'express';
import { getAllContainerStats, getHostInfo } from '../services/stats.js';
import rateLimit from 'express-rate-limit';
import { apiRateLimitOptions } from '../middleware/apiRateLimit.js';

const router = Router();
// Each open tab polls every 5 s (12/min); results are shared for a few seconds on the server
// (services/stats.ts), so several tabs or users behind one IP stay well inside this limit.
const statsRateLimit = rateLimit(apiRateLimitOptions({ windowMs: 60_000, maxRequests: 120 }));

router.use(statsRateLimit);

router.get('/', async (_req: Request, res: Response) => {
  try {
    const [stats, host] = await Promise.all([getAllContainerStats(), getHostInfo()]);
    res.json({ host, containers: stats });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/containers', async (_req: Request, res: Response) => {
  try {
    const stats = await getAllContainerStats();
    res.json(stats);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/host', async (_req: Request, res: Response) => {
  try {
    const host = await getHostInfo();
    res.json(host);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
