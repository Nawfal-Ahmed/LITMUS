import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load root .env first, then server/.env if present
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGO_URI: z.string().min(1).default('mongodb://localhost:27017/interview_coach'),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  RAG_SERVICE_URL: z.string().url().default('http://localhost:8000'),
  RAG_INTERNAL_TOKEN: z.string().optional().default(''),
  RUN_WORKER_IN_PROCESS: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
  UPLOAD_DIR: z.string().default(path.resolve(__dirname, '../../uploads')),
  REPO_CACHE_DIR: z.string().default(path.resolve(__dirname, '../../repo-cache')),
  MAX_UPLOAD_SIZE_MB: z.coerce.number().positive().default(20),
  MAX_REPO_SIZE_MB: z.coerce.number().positive().default(50),
  MAX_REPO_FILES: z.coerce.number().int().positive().default(400),
  MAX_FILE_BYTES: z.coerce.number().int().positive().default(300000),
  GITHUB_TOKEN: z.string().optional().default(''),
  TOP_K: z.coerce.number().int().min(1).max(30).default(8),
});

let cachedEnv = null;

export function getEnv() {
  if (cachedEnv) return cachedEnv;
  const fallbackSecret =
    process.env.NODE_ENV === 'test' && !process.env.JWT_SECRET
      ? 'test-only-jwt-secret-at-least-32-chars'
      : process.env.JWT_SECRET;

  const parsed = envSchema.safeParse({
    ...process.env,
    JWT_SECRET: fallbackSecret,
  });

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  cachedEnv = {
    ...parsed.data,
    UPLOAD_DIR: path.resolve(parsed.data.UPLOAD_DIR),
    REPO_CACHE_DIR: path.resolve(parsed.data.REPO_CACHE_DIR),
  };
  return cachedEnv;
}
