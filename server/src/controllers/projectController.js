import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import { getEnv } from '../config/env.js';
import { enqueueIngestionJob } from '../jobs/queue.js';
import { Chat } from '../models/Chat.js';
import { Document } from '../models/Document.js';
import { Interview } from '../models/Interview.js';
import { Mismatch } from '../models/Mismatch.js';
import { Project } from '../models/Project.js';
import { TopicStat } from '../models/TopicStat.js';
import { Turn } from '../models/Turn.js';
import { parseAndValidateGitHubUrl } from '../services/githubImport.js';
import { deleteProjectVectors } from '../services/ragClient.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

function assertObjectId(id, label = 'project ID') {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, `Invalid ${label}`, 'INVALID_ID');
  }
}

async function getOwnedProject(projectId, userId) {
  assertObjectId(projectId);
  const project = await Project.findOne({ _id: projectId, userId });
  if (!project) {
    throw new AppError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }
  return project;
}

function serializeProject(project, docs = undefined) {
  const base = {
    id: project._id.toString(),
    name: project.name,
    description: project.description,
    repoUrl: project.repoUrl,
    commitSha: project.commitSha,
    status: project.status,
    progress: project.progress,
    progressMessage: project.progressMessage,
    error: project.error,
    lastIngestedAt: project.lastIngestedAt,
    stats: project.stats,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
  if (docs) {
    base.documents = docs.map((d) => ({
      id: d._id.toString(),
      originalName: d.originalName,
      type: d.type,
      size: d.size,
      hash: d.hash,
      createdAt: d.createdAt,
    }));
  }
  return base;
}

export const listProjects = asyncHandler(async (req, res) => {
  const projects = await Project.find({ userId: req.user.id }).sort({ createdAt: -1 });
  res.json({ projects: projects.map((p) => serializeProject(p)) });
});

export const createProject = asyncHandler(async (req, res) => {
  const { name, description, repoUrl } = req.body;
  let canonicalRepoUrl = '';

  if (repoUrl && repoUrl.trim()) {
    canonicalRepoUrl = parseAndValidateGitHubUrl(repoUrl).canonicalUrl;
  }

  const project = await Project.create({
    userId: req.user.id,
    name,
    description: description || '',
    repoUrl: canonicalRepoUrl,
    status: 'idle',
    progress: 0,
    progressMessage: canonicalRepoUrl ? 'Ready to ingest' : 'Upload documents or add a repo URL',
  });

  res.status(201).json({ project: serializeProject(project, []) });
});

export const getProject = asyncHandler(async (req, res) => {
  const project = await getOwnedProject(req.params.id, req.user.id);
  const docs = await Document.find({ projectId: project._id, userId: req.user.id }).sort({ createdAt: -1 });
  res.json({ project: serializeProject(project, docs) });
});

export const deleteProject = asyncHandler(async (req, res) => {
  const project = await getOwnedProject(req.params.id, req.user.id);
  const env = getEnv();
  const projectId = project._id.toString();
  const userId = req.user.id;

  // Delete vectors in Qdrant (best-effort if RAG service is temporarily unavailable)
  try {
    await deleteProjectVectors({ projectId, userId });
  } catch (err) {
    logger.warn({ err: err.message, projectId }, 'Could not remove Qdrant vectors during project delete');
  }

  // Delete uploaded files folder scoped strictly under UPLOAD_DIR/userId/projectId
  const uploadDir = path.join(env.UPLOAD_DIR, userId, projectId);
  await fs.rm(uploadDir, { recursive: true, force: true }).catch(() => {});

  await Promise.all([
    Document.deleteMany({ projectId: project._id, userId }),
    Chat.deleteMany({ projectId: project._id, userId }),
    Interview.deleteMany({ projectId: project._id, userId }),
    Turn.deleteMany({ projectId: project._id, userId }),
    TopicStat.deleteMany({ projectId: project._id, userId }),
    Mismatch.deleteMany({ projectId: project._id, userId }),
    Project.deleteOne({ _id: project._id, userId }),
  ]);

  res.json({ ok: true, id: projectId });
});

function inferDocType(originalName) {
  const ext = path.extname(originalName).toLowerCase();
  if (ext === '.pdf') return 'pdf';
  if (ext === '.docx') return 'docx';
  if (ext === '.md' || ext === '.markdown') return 'md';
  if (ext === '.txt') return 'txt';
  return null;
}

export const uploadDocuments = asyncHandler(async (req, res) => {
  const project = await getOwnedProject(req.params.id, req.user.id);
  const files = req.files || [];

  if (files.length === 0) {
    throw new AppError(400, 'Please attach at least one PDF, DOCX, Markdown, or TXT file', 'NO_FILES');
  }

  const created = [];
  try {
    for (const file of files) {
      const docType = inferDocType(file.originalname);
      if (!docType) {
        await fs.rm(file.path, { force: true }).catch(() => {});
        throw new AppError(
          400,
          `Unsupported file type: ${file.originalname}. Allowed: .pdf, .docx, .md, .txt`,
          'UNSUPPORTED_FILE_TYPE'
        );
      }

      const buf = await fs.readFile(file.path);
      const hash = crypto.createHash('sha256').update(buf).digest('hex');

      const doc = await Document.create({
        projectId: project._id,
        userId: req.user.id,
        originalName: path.basename(file.originalname).slice(0, 180),
        path: file.path,
        type: docType,
        size: file.size,
        hash,
      });

      created.push({
        id: doc._id.toString(),
        originalName: doc.originalName,
        type: doc.type,
        size: doc.size,
        hash: doc.hash,
        createdAt: doc.createdAt,
      });
    }
  } catch (err) {
    // Clean up any temp files that weren't saved
    await Promise.all(
      files.map((f) =>
        Document.exists({ path: f.path }).then((exists) =>
          exists ? null : fs.rm(f.path, { force: true }).catch(() => {})
        )
      )
    );
    throw err;
  }

  await Project.updateOne(
    { _id: project._id, userId: req.user.id },
    { $set: { 'stats.docCount': await Document.countDocuments({ projectId: project._id, userId: req.user.id }) } }
  );

  res.status(201).json({ documents: created });
});

export const deleteDocument = asyncHandler(async (req, res) => {
  const project = await getOwnedProject(req.params.id, req.user.id);
  assertObjectId(req.params.docId, 'document ID');

  const doc = await Document.findOneAndDelete({
    _id: req.params.docId,
    projectId: project._id,
    userId: req.user.id,
  });

  if (!doc) {
    throw new AppError(404, 'Document not found', 'DOCUMENT_NOT_FOUND');
  }

  await fs.rm(doc.path, { force: true }).catch(() => {});
  await Project.updateOne(
    { _id: project._id, userId: req.user.id },
    { $set: { 'stats.docCount': await Document.countDocuments({ projectId: project._id, userId: req.user.id }) } }
  );

  res.json({ ok: true, id: doc._id.toString() });
});

export const startIngestion = asyncHandler(async (req, res) => {
  const project = await getOwnedProject(req.params.id, req.user.id);
  const docCount = await Document.countDocuments({ projectId: project._id, userId: req.user.id });

  if (!project.repoUrl && docCount === 0) {
    throw new AppError(
      400,
      'Add a GitHub repository URL or upload at least one document before ingesting',
      'NOTHING_TO_INGEST'
    );
  }

  const job = await enqueueIngestionJob({
    projectId: project._id.toString(),
    userId: req.user.id,
  });

  project.status = 'queued';
  project.progress = 5;
  project.progressMessage = 'Queued for ingestion...';
  project.error = '';
  project.lastJobId = job.id?.toString() || '';
  await project.save();

  res.status(202).json({
    jobId: job.id?.toString() || '',
    status: project.status,
    progress: project.progress,
    progressMessage: project.progressMessage,
  });
});

export const getProjectStatus = asyncHandler(async (req, res) => {
  const project = await getOwnedProject(req.params.id, req.user.id);
  res.json({
    id: project._id.toString(),
    status: project.status,
    progress: project.progress,
    progressMessage: project.progressMessage,
    error: project.error,
    commitSha: project.commitSha,
    lastIngestedAt: project.lastIngestedAt,
    stats: project.stats,
  });
});
