import { connectMongo } from '../db/mongo.js';
import { logger } from '../utils/logger.js';
import { startIngestWorker } from './ingestWorker.js';

async function main() {
  await connectMongo();
  const worker = startIngestWorker();

  const shutdown = async () => {
    logger.info('Shutting down ingestion worker...');
    await worker.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  logger.fatal({ err }, 'Worker startup failed');
  process.exit(1);
});
