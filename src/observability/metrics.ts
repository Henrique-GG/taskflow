import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';
import type { NextFunction, Request, Response } from 'express';
import './types.js';

/** Grava o prefixo do router para que ele sobreviva ao tratador de erros. */
export function marcarPrefixo(prefixo: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    req.prefixoDaRota = prefixo;
    next();
  };
}

interface Rotulos {
  method: string;
  route: string;
  status_code: string;
}

/**
 * Registro proprio em vez do global: deixa o estado explicito e permite
 * zerar as metricas entre testes sem afetar outros modulos.
 */
export const registry = new Registry();

registry.setDefaultLabels({ aplicacao: 'taskflow' });

// Consumo de recursos: CPU, memoria, event loop e handles do processo.
collectDefaultMetrics({ register: registry });

/** Trafego: quantas requisicoes a aplicacao recebeu. */
export const httpRequestsTotal = new Counter({
  name: 'http_requests_total',
  help: 'Total de requisicoes HTTP recebidas',
  labelNames: ['method', 'route', 'status_code'] as const,
  registers: [registry],
});

/** Latencia: quanto tempo cada requisicao levou, em segundos. */
export const httpRequestDuration = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duracao das requisicoes HTTP em segundos',
  labelNames: ['method', 'route', 'status_code'] as const,
  // Faixas pensadas para uma API web: da resposta instantanea ao limite do
  // aceitavel. Com as faixas padrao, largas demais, o p95 perde resolucao
  // justamente na faixa que importa.
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [registry],
});

/** Requisicoes em andamento neste instante. */
export const httpRequestsInFlight = new Gauge({
  name: 'http_requests_in_flight',
  help: 'Requisicoes HTTP sendo processadas neste momento',
  registers: [registry],
});

/** Metrica de dominio: quantas tarefas existem, por situacao. */
export const tarefasPorStatus = new Gauge({
  name: 'taskflow_tarefas',
  help: 'Quantidade de tarefas por situacao',
  labelNames: ['situacao'] as const,
  registers: [registry],
});

/**
 * Normaliza a rota para o template registrado no Express.
 *
 * Sem isso, cada id viraria uma serie temporal propria
 * (/api/tasks/abc, /api/tasks/def, ...) e o Prometheus degradaria
 * rapidamente. Com isso, todas caem em /api/tasks/:id.
 */
function nomeDaRota(req: Request): string {
  const rota = req.route?.path;
  if (typeof rota === 'string') {
    // req.prefixoDaRota e gravado na entrada do router e sobrevive ao
    // tratador de erros, ao contrario de req.baseUrl.
    const base = req.prefixoDaRota ?? req.baseUrl ?? '';
    const caminho = `${base}${rota === '/' ? '' : rota}`;
    return caminho === '' ? '/' : caminho;
  }
  // Requisicao que nao casou com rota nenhuma (404) ou arquivo estatico.
  return req.path.startsWith('/api') ? 'rota_desconhecida' : 'estatico';
}

/**
 * Mede cada requisicao e alimenta as tres metricas HTTP.
 *
 * Os rotulos sao capturados no momento em que a resposta e enviada, e nao
 * no evento "finish": quando a resposta sai pelo tratador de erros, o
 * Express ja restaurou req.baseUrl para vazio, e a mesma rota seria
 * registrada ora como /api/tasks/:id, ora como /tasks/:id — duas series
 * distintas no Prometheus para o mesmo endpoint.
 */
export function metricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const fim = httpRequestDuration.startTimer();
  httpRequestsInFlight.inc();

  let rotulos: Rotulos | undefined;
  const endOriginal = res.end.bind(res);

  res.end = function (this: Response, ...args: Parameters<Response['end']>) {
    rotulos ??= {
      method: req.method,
      route: nomeDaRota(req),
      status_code: String(res.statusCode),
    };
    return endOriginal(...args);
  } as Response['end'];

  res.on('finish', () => {
    const finais = rotulos ?? {
      method: req.method,
      route: nomeDaRota(req),
      status_code: String(res.statusCode),
    };
    fim(finais);
    httpRequestsTotal.inc(finais);
    httpRequestsInFlight.dec();
  });

  next();
}

/** Handler do endpoint /metrics, no formato que o Prometheus raspa. */
export async function metricsHandler(_req: Request, res: Response): Promise<void> {
  res.setHeader('Content-Type', registry.contentType);
  res.send(await registry.metrics());
}
