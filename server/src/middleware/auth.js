import jwt from 'jsonwebtoken';
import { getEnv } from '../config/env.js';
import { AppError } from '../utils/errors.js';

export const AUTH_COOKIE_NAME = 'litmus_token';

export function signAuthToken(user) {
  const { JWT_SECRET } = getEnv();
  return jwt.sign(
    {
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

export function setAuthCookie(res, token) {
  const { COOKIE_SECURE, COOKIE_SAMESITE, NODE_ENV } = getEnv();
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: COOKIE_SECURE || COOKIE_SAMESITE === 'none' || NODE_ENV === 'production',
    sameSite: COOKIE_SAMESITE,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearAuthCookie(res) {
  const { COOKIE_SECURE, COOKIE_SAMESITE, NODE_ENV } = getEnv();
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: COOKIE_SECURE || COOKIE_SAMESITE === 'none' || NODE_ENV === 'production',
    sameSite: COOKIE_SAMESITE,
    path: '/',
  });
}

export function requireAuth(req, _res, next) {
  const token = req.cookies?.[AUTH_COOKIE_NAME];
  if (!token) {
    return next(new AppError(401, 'Authentication required', 'UNAUTHORIZED'));
  }

  try {
    const { JWT_SECRET } = getEnv();
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = {
      id: payload.sub,
      email: payload.email,
      role: payload.role,
    };
    return next();
  } catch {
    return next(new AppError(401, 'Invalid or expired session', 'INVALID_TOKEN'));
  }
}
