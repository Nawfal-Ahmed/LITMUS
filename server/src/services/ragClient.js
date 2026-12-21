import fs from 'node:fs/promises';
import path from 'node:path';
import { getEnv } from '../config/env.js';
import { AppError } from '../utils/errors.js';

function buildHeaders(extra = {}) {
  const { RAG_INTERNAL_TOKEN } = getEnv();
  const headers = { ...extra };
  if (RAG_INTERNAL_TOKEN) {
    headers['X-Internal-Token'] = RAG_INTERNAL_TOKEN;
  }
  return headers;
}

async function parseErrorResponse(res) {
  try {
    const body = await res.json();
    return body?.detail || body?.error?.message || `RAG service returned ${res.status}`;
  } catch {
    return `RAG service returned ${res.status}`;
  }
}

export async function indexChunks({ projectId, userId, chunks, clearExisting = false }) {
  const { RAG_SERVICE_URL } = getEnv();
  const res = await fetch(`${RAG_SERVICE_URL}/ingest/chunks`, {
    method: 'POST',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      project_id: projectId,
      user_id: userId,
      clear_existing: clearExisting,
      chunks,
    }),
  });

  if (!res.ok) {
    const message = await parseErrorResponse(res);
    throw new AppError(502, `RAG chunk indexing failed: ${message}`, 'RAG_INGEST_FAILED');
  }
  return res.json();
}

export async function indexDocumentFile({ projectId, userId, filePath, displayPath, docType }) {
  const { RAG_SERVICE_URL } = getEnv();
  const fileBytes = await fs.readFile(filePath);
  const form = new FormData();
  form.append('project_id', projectId);
  form.append('user_id', userId);
  form.append('display_path', displayPath);
  form.append('doc_type', docType);
  form.append('file', new Blob([fileBytes]), path.basename(displayPath));

  const res = await fetch(`${RAG_SERVICE_URL}/ingest/document-upload`, {
    method: 'POST',
    headers: buildHeaders(),
    body: form,
  });

  if (!res.ok) {
    const message = await parseErrorResponse(res);
    throw new AppError(502, `RAG document ingestion failed: ${message}`, 'RAG_DOC_FAILED');
  }
  return res.json();
}

export async function deleteProjectVectors({ projectId, userId }) {
  const { RAG_SERVICE_URL } = getEnv();
  const res = await fetch(
    `${RAG_SERVICE_URL}/projects/${encodeURIComponent(projectId)}?user_id=${encodeURIComponent(userId)}`,
    {
      method: 'DELETE',
      headers: buildHeaders(),
    }
  );
  if (!res.ok && res.status !== 404) {
    const message = await parseErrorResponse(res);
    throw new AppError(502, `Failed to delete project vectors: ${message}`, 'RAG_DELETE_FAILED');
  }
  return res.status === 404 ? { deleted: false } : res.json();
}

export async function streamRagQuery({ projectId, userId, question, history, topK, signal }) {
  const { RAG_SERVICE_URL } = getEnv();
  const res = await fetch(`${RAG_SERVICE_URL}/query/stream`, {
    method: 'POST',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      project_id: projectId,
      user_id: userId,
      question,
      history,
      top_k: topK,
    }),
    signal,
  });

  if (!res.ok) {
    const message = await parseErrorResponse(res);
    throw new AppError(502, `RAG query failed: ${message}`, 'RAG_QUERY_FAILED');
  }
  return res;
}

async function postRagJson(endpoint, payload, errorCode) {
  const { RAG_SERVICE_URL } = getEnv();
  const res = await fetch(`${RAG_SERVICE_URL}${endpoint}`, {
    method: 'POST',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const message = await parseErrorResponse(res);
    throw new AppError(502, message, errorCode);
  }
  return res.json();
}

export function generateOverview({ projectId, userId }) {
  return postRagJson(
    '/coach/overview',
    { project_id: projectId, user_id: userId },
    'RAG_OVERVIEW_FAILED'
  );
}

export function generateInterviewQuestion({
  projectId,
  userId,
  topic,
  difficulty,
  previousQuestions = [],
}) {
  return postRagJson(
    '/coach/question',
    {
      project_id: projectId,
      user_id: userId,
      topic,
      difficulty,
      previous_questions: previousQuestions,
    },
    'RAG_QUESTION_FAILED'
  );
}

export function evaluateInterviewAnswer({
  projectId,
  userId,
  topic,
  difficulty,
  question,
  answer,
  canFollowUp,
}) {
  return postRagJson(
    '/coach/evaluate',
    {
      project_id: projectId,
      user_id: userId,
      topic,
      difficulty,
      question,
      answer,
      can_follow_up: canFollowUp,
    },
    'RAG_EVALUATE_FAILED'
  );
}

export function detectReportMismatches({ projectId, userId, customClaimsText = '' }) {
  return postRagJson(
    '/coach/mismatches',
    {
      project_id: projectId,
      user_id: userId,
      custom_claims_text: customClaimsText,
    },
    'RAG_MISMATCH_FAILED'
  );
}
