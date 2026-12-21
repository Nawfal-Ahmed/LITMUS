import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { verifyCitedIds } from '../src/controllers/chatController.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../src/middleware/auth.js';
import { Project } from '../src/models/Project.js';

describe('Auth, ownership scoping, and citation verification', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects unauthenticated requests to /api/projects', async () => {
    const app = createApp();
    const res = await request(app).get('/api/projects');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('scopes project lookup strictly to the authenticated userId', async () => {
    const app = createApp();
    const userBId = '507f1f77bcf86cd799439022';
    const userAProjectId = '507f1f77bcf86cd799439011';
    const tokenB = signAuthToken({ _id: userBId, email: 'b@example.com', role: 'user' });

    const findOneSpy = vi.spyOn(Project, 'findOne').mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/projects/${userAProjectId}`)
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${tokenB}`]);

    expect(res.status).toBe(404);
    expect(findOneSpy).toHaveBeenCalledWith({
      _id: userAProjectId,
      userId: userBId,
    });
  });

  it('rejects non-GitHub URLs during project creation', async () => {
    const app = createApp();
    const token = signAuthToken({ _id: '507f1f77bcf86cd799439022', email: 'a@example.com', role: 'user' });

    const res = await request(app)
      .post('/api/projects')
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${token}`])
      .send({ name: 'Bad Repo', repoUrl: 'https://evil.example.com/owner/repo' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_GITHUB_URL');
  });

  it('verifies cited IDs against retrieved sources', () => {
    const sources = [
      { id: 'S1', path: 'server/auth.js' },
      { id: 'S2', path: 'docs/report.pdf' },
    ];
    const check = verifyCitedIds('JWT cookies are set in [S1], not [S9], per [S2].', sources);
    expect(check.citedIds).toEqual(['S1', 'S2']);
    expect(check.invalidIds).toEqual(['S9']);
  });
});
