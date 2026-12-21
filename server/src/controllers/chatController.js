import mongoose from 'mongoose';
import { getEnv } from '../config/env.js';
import { Chat } from '../models/Chat.js';
import { Project } from '../models/Project.js';
import { streamRagQuery } from '../services/ragClient.js';
import { AppError, asyncHandler } from '../utils/errors.js';

export function verifyCitedIds(answerText, retrievedSources) {
  const validIds = new Set(retrievedSources.map((s) => s.id));
  const cited = new Set();
  const invalid = new Set();

  const matches = answerText.matchAll(/\[(S\d+)\]/g);
  for (const match of matches) {
    const id = match[1];
    if (validIds.has(id)) {
      cited.add(id);
    } else {
      invalid.add(id);
    }
  }

  return {
    citedIds: Array.from(cited),
    invalidIds: Array.from(invalid),
  };
}

function writeSse(res, event, data) {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

export const getChatHistory = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError(400, 'Invalid project ID', 'INVALID_ID');
  }

  const project = await Project.findOne({ _id: req.params.id, userId: req.user.id });
  if (!project) {
    throw new AppError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }

  const chat = await Chat.findOne({ projectId: project._id, userId: req.user.id });
  res.json({
    messages: chat ? chat.messages : [],
  });
});

export const streamChat = asyncHandler(async (req, res) => {
  const { question } = req.body;
  const projectId = req.params.id;
  const userId = req.user.id;

  if (!mongoose.isValidObjectId(projectId)) {
    throw new AppError(400, 'Invalid project ID', 'INVALID_ID');
  }

  const project = await Project.findOne({ _id: projectId, userId });
  if (!project) {
    throw new AppError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }

  if (project.status !== 'ready') {
    throw new AppError(
      409,
      'Project must finish ingesting before you can chat with it',
      'PROJECT_NOT_READY'
    );
  }

  const chat = await Chat.findOneAndUpdate(
    { projectId: project._id, userId },
    { $setOnInsert: { projectId: project._id, userId, messages: [] } },
    { upsert: true, new: true }
  );

  // Build compact history for follow-up context (last 6 messages)
  const history = chat.messages.slice(-6).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  const env = getEnv();
  const abortController = new AbortController();
  req.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  // Call FastAPI before flushing SSE headers so clean JSON errors return on upstream failure
  const ragRes = await streamRagQuery({
    projectId,
    userId,
    question,
    history,
    topK: env.TOP_K,
    signal: abortController.signal,
  });

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const decoder = new TextDecoder();
  const reader = ragRes.body.getReader();
  let buffer = '';
  let sources = [];
  let answerText = '';
  let donePayload = null;
  let streamErrored = false;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const frames = buffer.split('\n\n');
      buffer = frames.pop() || '';

      for (const frame of frames) {
        if (!frame.trim() || frame.startsWith(':')) continue;
        let eventName = 'message';
        let dataLine = '';
        for (const line of frame.split('\n')) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          if (line.startsWith('data:')) dataLine += line.slice(5).trim();
        }
        if (!dataLine) continue;

        let parsed;
        try {
          parsed = JSON.parse(dataLine);
        } catch {
          continue;
        }

        if (eventName === 'sources') {
          sources = parsed.sources || [];
          writeSse(res, 'sources', { sources });
        } else if (eventName === 'token') {
          answerText += parsed.token || '';
          writeSse(res, 'token', { token: parsed.token || '' });
        } else if (eventName === 'done') {
          donePayload = parsed;
        } else if (eventName === 'error') {
          streamErrored = true;
          writeSse(res, 'error', { message: parsed.message || 'Streaming error' });
          return;
        }
      }
    }

    const finalText = (donePayload?.answer || answerText).trim();
    if (streamErrored || !finalText) {
      writeSse(res, 'error', {
        message: 'The AI model returned an empty response. Check your LLM provider, model name, and API key.',
      });
      return;
    }
    const verification = verifyCitedIds(finalText, sources);
    const verifiedCitations = sources.filter((s) => verification.citedIds.includes(s.id));
    const invalidCitations = Array.from(
      new Set([...(donePayload?.invalid_citations || []), ...verification.invalidIds])
    );

    // Save user & assistant messages scoped to owner
    chat.messages.push(
      { role: 'user', content: question, citations: [], invalidCitations: [] },
      {
        role: 'assistant',
        content: finalText,
        citations: verifiedCitations.length > 0 ? verifiedCitations : sources,
        invalidCitations,
      }
    );
    await chat.save();

    writeSse(res, 'done', {
      answer: finalText,
      citations: sources,
      citedIds: verification.citedIds,
      invalidCitations,
    });
  } catch (err) {
    if (err.name !== 'AbortError') {
      writeSse(res, 'error', { message: err.message || 'Failed to stream answer' });
    }
  } finally {
    res.end();
  }
});
