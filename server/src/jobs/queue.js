import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { getEnv } from '../config/env.js';

export const INGEST_QUEUE_NAME = 'project-ingestion';

let sharedRedis = null;
let ingestQueue = null;

export function createRedisConnection() {
  const { REDIS_URL } = getEnv();
  return new IORedis(REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    ...(REDIS_URL.startsWith('rediss://') ? { tls: {} } : {}),
  });
}

export function getIngestQueue() {
  if (!ingestQueue) {
    sharedRedis = createRedisConnection();
    ingestQueue = new Queue(INGEST_QUEUE_NAME, {
      connection: sharedRedis,
      defaultJobOptions: {
        attempts: 2,
        backoff: { type: 'exponential', delay: 3000 },
        removeOnComplete: { count: 100 },
        removeOnFail: { count: 200 },
      },
    });
  }
  return ingestQueue;
}

export async function enqueueIngestionJob({ projectId, userId }) {
  const queue = getIngestQueue();
  const job = await queue.add(
    'ingest-project',
    { projectId, userId },
    { jobId: `ingest-${projectId}-${Date.now()}` }
  );
  return job;
}

export async function closeQueue() {
  if (ingestQueue) {
    await ingestQueue.close();
    ingestQueue = null;
  }
  if (sharedRedis) {
    await sharedRedis.quit();
    sharedRedis = null;
  }
}
