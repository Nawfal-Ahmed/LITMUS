import { createApp } from './app.js';
import { getEnv } from './config/env.js';
import { connectMongo, disconnectMongo } from './db/mongo.js';
import { startIngestWorker } from './jobs/ingestWorker.js';
import { closeQueue } from './jobs/queue.js';
import { logger } from './utils/logger.js';

async function main() {
  const env = getEnv();
  await connectMongo();

  const app = createApp();
  let worker = null;

  if (env.RUN_WORKER_IN_PROCESS) {
    try {
      worker = startIngestWorker();
    } catch (err) {
      logger.warn({ err: err.message }, 'Ingestion worker failed to start (is Redis running?)');
    }
  }

  const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'Litmus Express API listening');
  });

  const shutdown = async (signal) => {
    logger.info({ signal }, 'Shutting down gracefully...');
    server.close();
    if (worker) await worker.close().catch(() => {});
    await closeQueue().catch(() => {});
    await disconnectMongo().catch(() => {});
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.fatal({ err }, 'Failed to start Litmus API');
  process.exit(1);
});
