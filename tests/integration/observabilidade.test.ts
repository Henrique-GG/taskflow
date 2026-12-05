import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { registry } from '../../src/observability/metrics.js';
import { InMemoryTaskRepository } from '../../src/repositories/in-memory-task.repository.js';
import { TaskService } from '../../src/services/task.service.js';

const NOW = new Date('2026-12-05T12:00:00.000Z');

function buildApp() {
  const repository = new InMemoryTaskRepository();
  const service = new TaskService(repository, { now: () => NOW });
  return createApp(service);
}

let app: ReturnType<typeof buildApp>;

const payload = {
  title: 'Instrumentar a aplicacao',
  subject: 'Integracao DevOps',
  dueDate: '2026-12-09',
  priority: 'alta' as const,
};

/** Soma um contador no texto exposto pelo /metrics, filtrando por rotulos. */
function valorDoContador(texto: string, metrica: string, filtros: string[]): number {
  return texto
    .split('\n')
    .filter((linha) => linha.startsWith(`${metrica}{`))
    .filter((linha) => filtros.every((f) => linha.includes(f)))
    .reduce((total, linha) => total + Number(linha.split(' ').pop()), 0);
}

beforeEach(() => {
  registry.resetMetrics();
  app = buildApp();
});

describe('GET /metrics', () => {
  it('responde no formato que o Prometheus espera', async () => {
    const resposta = await request(app).get('/metrics');

    expect(resposta.status).toBe(200);
    expect(resposta.headers['content-type']).toContain('text/plain');
    expect(resposta.text).toContain('# HELP');
    expect(resposta.text).toContain('# TYPE');
  });

  it('expoe apenas valores que o Prometheus consegue interpretar', async () => {
    const { text } = await request(app).get('/metrics');

    // O parser do Prometheus usa ParseFloat, que aceita numeros e os
    // literais NaN, +Inf e -Inf sem diferenciar maiusculas.
    const especiais = ['nan', '+inf', '-inf', 'inf'];
    const invalidos = text
      .split('\n')
      .filter((linha) => linha && !linha.startsWith('#'))
      .map((linha) => linha.split(' ').pop() ?? '')
      .filter(
        (valor) =>
          valor !== '' && !especiais.includes(valor.toLowerCase()) && Number.isNaN(Number(valor))
      );

    expect(invalidos).toEqual([]);
  });

  it('expoe os quatro indicadores exigidos', async () => {
    const { text } = await request(app).get('/metrics');

    expect(text).toContain('http_requests_total'); // trafego
    expect(text).toContain('http_request_duration_seconds'); // latencia
    expect(text).toContain('process_cpu_seconds_total'); // recursos
    expect(text).toContain('nodejs_heap_size_used_bytes'); // recursos
  });
});

describe('contagem de requisicoes', () => {
  it('registra uma requisicao bem-sucedida com a rota e o status', async () => {
    await request(app).get('/api/tasks');
    const { text } = await request(app).get('/metrics');

    expect(
      valorDoContador(text, 'http_requests_total', ['route="/api/tasks"', 'status_code="200"'])
    ).toBe(1);
  });

  it('mede a duracao de cada requisicao', async () => {
    await request(app).get('/api/tasks');
    const { text } = await request(app).get('/metrics');

    expect(
      valorDoContador(text, 'http_request_duration_seconds_count', ['route="/api/tasks"'])
    ).toBe(1);
  });

  it('nao contabiliza o proprio /metrics como trafego da API', async () => {
    await request(app).get('/metrics');
    const { text } = await request(app).get('/metrics');

    expect(text).not.toContain('route="/metrics"');
  });
});

describe('normalizacao da rota', () => {
  it('agrupa ids sob o template, em vez de criar uma serie por id', async () => {
    const criada = await request(app).post('/api/tasks').send(payload);
    const id = criada.body.data.id;

    await request(app).get(`/api/tasks/${id}`);
    const { text } = await request(app).get('/metrics');

    expect(text).toContain('route="/api/tasks/:id"');
    expect(text).not.toContain(id);
  });

  it('mantem o prefixo /api quando a resposta sai pelo tratador de erros', async () => {
    // Regressao: o Express restaura req.baseUrl ao sair do router, entao
    // uma resposta de erro registrava /tasks/:id em vez de /api/tasks/:id,
    // partindo a mesma rota em duas series no Prometheus.
    await request(app).get('/api/tasks/inexistente').expect(404);
    const { text } = await request(app).get('/metrics');

    expect(text).toContain('route="/api/tasks/:id"');
    expect(text).not.toContain('route="/tasks/:id"');
  });

  it('mantem o prefixo /api tambem quando a validacao falha', async () => {
    await request(app)
      .post('/api/tasks')
      .send({ title: 'ab', subject: 'x', dueDate: '2026-12-09' });
    const { text } = await request(app).get('/metrics');

    expect(
      valorDoContador(text, 'http_requests_total', ['route="/api/tasks"', 'status_code="422"'])
    ).toBe(1);
    expect(text).not.toContain('route="/tasks"');
  });
});

describe('taxa de erros', () => {
  it('separa respostas de erro das bem-sucedidas', async () => {
    await request(app).get('/api/tasks');
    await request(app).get('/api/tasks/inexistente');
    const { text } = await request(app).get('/metrics');

    expect(valorDoContador(text, 'http_requests_total', ['status_code="200"'])).toBe(1);
    expect(valorDoContador(text, 'http_requests_total', ['status_code="404"'])).toBe(1);
  });
});
