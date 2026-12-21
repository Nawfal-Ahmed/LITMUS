import fs from 'node:fs/promises';
import path from 'node:path';
import { Worker } from 'bullmq';
import { getEnv } from '../config/env.js';
import { Document } from '../models/Document.js';
import { Project } from '../models/Project.js';
import { chunkCodeFile } from '../services/codeChunker.js';
import { cloneGitHubRepo, collectRepositoryFiles } from '../services/githubImport.js';
import { deleteProjectVectors, indexChunks, indexDocumentFile } from '../services/ragClient.js';
import { logger } from '../utils/logger.js';
import { createRedisConnection, INGEST_QUEUE_NAME } from './queue.js';

const CHUNK_BATCH_SIZE = 64;

async function updateProgress(projectId, userId, progress, message, extra = {}) {
  await Project.updateOne(
    { _id: projectId, userId },
    {
      $set: {
        progress,
        progressMessage: message,
        ...extra,
      },
    }
  );
}

export async function processIngestionJob(job) {
  const { projectId, userId } = job.data;
  const env = getEnv();

  const project = await Project.findOne({ _id: projectId, userId });
  if (!project) {
    logger.warn({ projectId, userId }, 'Skipping ingestion for deleted/missing project');
    return { skipped: true };
  }

  const repoDir = path.join(env.REPO_CACHE_DIR, `${projectId}-${Date.now()}`);
  let fileCount = 0;
  let chunkCount = 0;
  let redactedSecrets = 0;
  let docCount = 0;
  let commitSha = project.commitSha || '';

  try {
    await updateProgress(projectId, userId, 10, 'Preparing ingestion workspace...', {
      status: 'processing',
      error: '',
    });

    // Clear previous vectors for this project so re-ingestion stays clean.
    await deleteProjectVectors({ projectId, userId });

    // Step 1: Ingest GitHub repository (if configured)
    if (project.repoUrl) {
      await updateProgress(projectId, userId, 20, 'Cloning public GitHub repository...');
      const cloneInfo = await cloneGitHubRepo(project.repoUrl, repoDir);
      commitSha = cloneInfo.commitSha;

      await updateProgress(projectId, userId, 38, 'Scanning files and redacting secrets...');
      const scanned = await collectRepositoryFiles(repoDir);
      fileCount = scanned.files.length;
      redactedSecrets = scanned.redactedSecrets;

      await updateProgress(projectId, userId, 52, `Chunking ${fileCount} source files with AST parser...`);
      const allChunks = [];
      for (const file of scanned.files) {
        const fileChunks = chunkCodeFile(file.path, file.content);
        allChunks.push(...fileChunks);
      }

      if (allChunks.length > 0) {
        const totalBatches = Math.ceil(allChunks.length / CHUNK_BATCH_SIZE);
        for (let i = 0; i < totalBatches; i += 1) {
          const batch = allChunks.slice(i * CHUNK_BATCH_SIZE, (i + 1) * CHUNK_BATCH_SIZE);
          await indexChunks({
            projectId,
            userId,
            chunks: batch,
            clearExisting: false,
          });
          chunkCount += batch.length;
          const pct = 55 + Math.round(((i + 1) / totalBatches) * 20);
          await updateProgress(
            projectId,
            userId,
            pct,
            `Embedding code chunks (${chunkCount}/${allChunks.length})...`
          );
        }
      }
    }

    // Step 2: Ingest uploaded documents via FastAPI Unstructured parser
    const docs = await Document.find({ projectId, userId }).sort({ createdAt: 1 });
    docCount = docs.length;
    if (docs.length > 0) {
      for (let i = 0; i < docs.length; i += 1) {
        const doc = docs[i];
        const pct = 75 + Math.round((i / docs.length) * 20);
        await updateProgress(projectId, userId, pct, `Parsing document: ${doc.originalName}...`);

        const result = await indexDocumentFile({
          projectId,
          userId,
          filePath: doc.path,
          displayPath: `docs/${doc.originalName}`,
          docType: doc.type,
        });
        chunkCount += result.chunks_indexed || 0;
      }
    }

    if (chunkCount === 0) {
      throw new Error('No indexable code or document chunks were found for this project.');
    }

    await updateProgress(projectId, userId, 100, 'Ready for questions', {
      status: 'ready',
      error: '',
      commitSha,
      lastIngestedAt: new Date(),
      stats: {
        fileCount,
        docCount,
        chunkCount,
        redactedSecrets,
      },
    });

    logger.info(
      { projectId, fileCount, docCount, chunkCount, redactedSecrets },
      'Project ingestion completed'
    );
    return { fileCount, docCount, chunkCount, redactedSecrets };
  } catch (err) {
    logger.error({ err, projectId }, 'Project ingestion failed');
    await Project.updateOne(
      { _id: projectId, userId },
      {
        $set: {
          status: 'failed',
          progressMessage: 'Ingestion failed',
          error: err.message || 'Unknown ingestion error',
        },
      }
    );
    throw err;
  } finally {
    await fs.rm(repoDir, { recursive: true, force: true }).catch(() => {});
  }
}

export function startIngestWorker() {
  const connection = createRedisConnection();
  const worker = new Worker(INGEST_QUEUE_NAME, processIngestionJob, {
    connection,
    concurrency: 2,
  });

  worker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err: err?.message }, 'Ingestion job failed');
  });

  worker.on('error', (err) => {
    logger.error({ err: err?.message }, 'BullMQ worker connection error');
  });

  logger.info('BullMQ ingestion worker started');
  return worker;
}
