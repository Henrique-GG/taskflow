import type { IncomingMessage, ServerResponse } from 'node:http';
import pino from 'pino';
import { pinoHttp } from 'pino-http';

const emProducao = process.env.NODE_ENV === 'production';
// Durante os testes o log so atrapalha a leitura da saida.
const emTeste = process.env.NODE_ENV === 'test' || process.env.VITEST !== undefined;

/**
 * Logs estruturados em JSON.
 *
 * JSON e pesquisavel: da para filtrar por status, rota ou tempo de resposta
 * sem depender de expressao regular. Em desenvolvimento o pino-pretty deixa
 * legivel no terminal.
 */
export const logger = pino({
  level: emTeste ? 'silent' : (process.env.LOG_LEVEL ?? (emProducao ? 'info' : 'debug')),
  base: { aplicacao: 'taskflow' },
  redact: {
    // Nunca registrar credenciais, nem por acidente.
    paths: ['req.headers.authorization', 'req.headers.cookie', 'DATABASE_URL'],
    remove: true,
  },
  transport:
    emProducao || emTeste
      ? undefined
      : { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' } },
});

/** Middleware que registra uma linha por requisicao, com duracao e status. */
export const httpLogger = pinoHttp({
  logger,
  // Requisicao bem-sucedida nao precisa poluir o log em nivel info.
  customLogLevel: (_req: IncomingMessage, res: ServerResponse, erro?: Error) => {
    if (erro || res.statusCode >= 500) return 'error';
    if (res.statusCode >= 400) return 'warn';
    return 'debug';
  },
  customSuccessMessage: (req: IncomingMessage, res: ServerResponse) =>
    `${req.method} ${req.url} ${res.statusCode}`,
  autoLogging: {
    // O proprio Prometheus raspa /metrics de 15 em 15 segundos; logar isso
    // encheria o arquivo de ruido sem informacao util.
    ignore: (req: IncomingMessage) => req.url === '/metrics' || req.url === '/api/health',
  },
});
