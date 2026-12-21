import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { z } from 'zod';
import { getEnv } from '../config/env.js';
import { getChatHistory, streamChat } from '../controllers/chatController.js';
import {
  createOverview,
  getOverview,
  getProgress,
  listInterviews,
  listMismatches,
  runMismatchCheck,
  startInterview,
  updateMismatchDecision,
} from '../controllers/coachController.js';
import {
  createProject,
  deleteDocument,
  deleteProject,
  getProject,
  getProjectStatus,
  listProjects,
  startIngestion,
  uploadDocuments,
} from '../controllers/projectController.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { Project } from '../models/Project.js';
import { AppError, asyncHandler } from '../utils/errors.js';

const router = Router();

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.docx', '.md', '.markdown', '.txt']);

const createProjectSchema = z.object({
  name: z.string().trim().min(2, 'Project name must be at least 2 characters').max(120),
  description: z.string().trim().max(500).optional().default(''),
  repoUrl: z.string().trim().max(300).optional().default(''),
});

const chatSchema = z.object({
  question: z.string().trim().min(2, 'Question cannot be empty').max(2000),
});

const startInterviewSchema = z.object({
  topics: z.array(z.string().trim().min(1)).max(8).optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
  mode: z.enum(['standard', 'revision']).default('standard'),
  maxQuestions: z.coerce.number().int().min(1).max(10).default(5),
  maxFollowUps: z.coerce.number().int().min(0).max(2).default(1),
});

const mismatchScanSchema = z.object({
  customClaimsText: z.string().max(15000).optional().default(''),
});

const mismatchDecisionSchema = z.object({
  userDecision: z.enum(['pending', 'confirmed', 'dismissed', 'fixed']),
});

// Verify project exists and belongs to the authenticated user before accepting file writes.
const ensureOwnedProject = asyncHandler(async (req, _res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError(400, 'Invalid project ID', 'INVALID_ID');
  }
  const project = await Project.findOne({ _id: req.params.id, userId: req.user.id }).select('_id');
  if (!project) {
    throw new AppError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }
  next();
});

const storage = multer.diskStorage({
  destination(req, _file, cb) {
    const env = getEnv();
    const dest = path.join(env.UPLOAD_DIR, req.user.id, req.params.id);
    fs.mkdirSync(dest, { recursive: true });
    cb(null, dest);
  },
  filename(_req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

function createUploadMiddleware() {
  return (req, res, next) => {
    const env = getEnv();
    const upload = multer({
      storage,
      limits: {
        fileSize: env.MAX_UPLOAD_SIZE_MB * 1024 * 1024,
        files: 10,
      },
      fileFilter(_req, file, cb) {
        const ext = path.extname(file.originalname).toLowerCase();
        if (!ALLOWED_EXTENSIONS.has(ext)) {
          return cb(
            new AppError(
              400,
              `Unsupported file type: ${ext || 'unknown'}. Allowed: .pdf, .docx, .md, .txt`,
              'UNSUPPORTED_FILE_TYPE'
            )
          );
        }
        return cb(null, true);
      },
    }).array('files', 10);

    upload(req, res, next);
  };
}

router.use(requireAuth);

router.get('/', listProjects);
router.post('/', validate(createProjectSchema), createProject);
router.get('/:id', getProject);
router.delete('/:id', deleteProject);

router.post('/:id/documents', ensureOwnedProject, createUploadMiddleware(), uploadDocuments);
router.delete('/:id/documents/:docId', deleteDocument);

router.post('/:id/ingest', startIngestion);
router.get('/:id/status', getProjectStatus);

router.get('/:id/chat', getChatHistory);
router.post('/:id/chat', validate(chatSchema), streamChat);

router.get('/:id/overview', getOverview);
router.post('/:id/overview', createOverview);

router.get('/:id/interviews', listInterviews);
router.post('/:id/interviews', validate(startInterviewSchema), startInterview);

router.get('/:id/progress', getProgress);

router.get('/:id/mismatches', listMismatches);
router.post('/:id/mismatches', validate(mismatchScanSchema), runMismatchCheck);
router.patch('/:id/mismatches/:mismatchId', validate(mismatchDecisionSchema), updateMismatchDecision);

export default router;
