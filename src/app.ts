import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZodError } from 'zod';
import { DomainError } from './domain/task.js';
import { logger, httpLogger } from './observability/logger.js';
import { marcarPrefixo, metricsHandler, metricsMiddleware } from './observability/metrics.js';
import { healthRoutes } from './routes/health.routes.js';
import { taskRoutes } from './routes/task.routes.js';
import type { TaskService } from './services/task.service.js';

const here = dirname(fileURLToPath(import.meta.url));
const publicDir = join(here, '..', 'public');

export function createApp(service: TaskService): Express {
  const app = express();

  // Observabilidade antes de tudo: uma requisicao que falhe no parse do corpo
  // ainda precisa aparecer no log e nas metricas.
  app.use(httpLogger);

  // O /metrics fica antes do middleware de medicao de proposito: o
  // Prometheus raspa esse caminho a cada 15 segundos, e contabiliza-lo
  // inflaria o trafego da aplicacao com a propria coleta.
  app.get('/metrics', metricsHandler);

  app.use(metricsMiddleware);

  app.use(express.json());
  app.use(express.static(publicDir));
  app.use('/api', marcarPrefixo('/api'), healthRoutes());
  app.use('/api', marcarPrefixo('/api'), taskRoutes(service));

  app.use((_req, res) => {
    res.status(404).json({ error: 'Rota nao encontrada.' });
  });

  app.use((error: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof ZodError) {
      return res.status(400).json({ error: error.issues[0]?.message ?? 'Requisicao invalida.' });
    }
    if (error instanceof DomainError) {
      return res.status(error.status).json({ error: error.message });
    }
    logger.error({ err: error, rota: req.path }, 'erro nao tratado');
    return res.status(500).json({ error: 'Erro interno do servidor.' });
  });

  return app;
}
