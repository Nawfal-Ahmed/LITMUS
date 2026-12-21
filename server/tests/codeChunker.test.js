import { describe, expect, it } from 'vitest';
import { chunkCodeFile } from '../src/services/codeChunker.js';

describe('codeChunker (@babel/parser)', () => {
  it('chunks functions, classes, and Express routes with accurate line numbers', () => {
    const source = `import express from 'express';
const router = express.Router();

export function calculateScore(answer, expected) {
  if (!answer) return 0;
  return answer === expected ? 10 : 5;
}

class InterviewSession {
  constructor(topic) {
    this.topic = topic;
  }
}

router.post('/answers', async (req, res) => {
  const score = calculateScore(req.body.answer, 'ok');
  res.json({ score });
});
`;

    const chunks = chunkCodeFile('server/src/routes/interview.js', source);
    const symbols = chunks.map((c) => c.symbol);

    expect(symbols).toContain('calculateScore');
    expect(symbols).toContain('InterviewSession');
    expect(symbols).toContain('POST /answers');

    const fnChunk = chunks.find((c) => c.symbol === 'calculateScore');
    expect(fnChunk.startLine).toBe(4);
    expect(fnChunk.endLine).toBe(7);

    const routeChunk = chunks.find((c) => c.symbol === 'POST /answers');
    expect(routeChunk.type).toBe('route');
    expect(routeChunk.startLine).toBe(15);
    expect(routeChunk.endLine).toBe(18);
  });

  it('parses TypeScript syntax cleanly', () => {
    const tsSource = `export interface UserRecord {
  id: string;
  email: string;
}

export const getUserById = async (id: string): Promise<UserRecord | null> => {
  return { id, email: 'test@example.com' };
};
`;
    const chunks = chunkCodeFile('src/users.ts', tsSource);
    expect(chunks.some((c) => c.symbol === 'getUserById')).toBe(true);
  });
});
