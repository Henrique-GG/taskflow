import { loadConfig } from './config/env.js';
import { createPool, runMigrations } from './db/pool.js';
import { logger } from './observability/logger.js';
import { tarefasPorStatus } from './observability/metrics.js';
import { InMemoryTaskRepository } from './repositories/in-memory-task.repository.js';
import { PostgresTaskRepository } from './repositories/postgres-task.repository.js';
import type { TaskRepository } from './repositories/task.repository.js';
import { TaskService } from './services/task.service.js';
import { createApp } from './app.js';

/** Mantem a metrica de dominio atualizada sem onerar o caminho das requisicoes. */
function acompanharTarefas(service: TaskService): void {
  const atualizar = async (): Promise<void> => {
    try {
      const resumo = await service.summary();
      tarefasPorStatus.set({ situacao: 'pendentes' }, resumo.pendentes);
      tarefasPorStatus.set({ situacao: 'concluidas' }, resumo.concluidas);
      tarefasPorStatus.set({ situacao: 'atrasadas' }, resumo.atrasadas);
    } catch (erro) {
      logger.warn({ err: erro }, 'nao foi possivel atualizar as metricas de tarefas');
    }
  };

  void atualizar();
  // unref: este temporizador nao deve impedir o processo de encerrar.
  setInterval(() => void atualizar(), 15_000).unref();
}

async function main(): Promise<void> {
  const config = loadConfig();
  let repository: TaskRepository;

  if (config.repoDriver === 'postgres') {
    const pool = createPool(config.databaseUrl as string);
    await runMigrations(pool);
    repository = new PostgresTaskRepository(pool);
    logger.info({ repositorio: 'postgres' }, 'repositorio selecionado');
  } else {
    repository = new InMemoryTaskRepository();
    logger.info({ repositorio: 'memoria' }, 'repositorio selecionado');
  }

  const service = new TaskService(repository);
  acompanharTarefas(service);

  const app = createApp(service);
  app.listen(config.port, () => {
    logger.info({ porta: config.port }, 'aplicacao no ar');
  });
}

main().catch((erro) => {
  logger.fatal({ err: erro }, 'falha ao iniciar');
  process.exit(1);
});
