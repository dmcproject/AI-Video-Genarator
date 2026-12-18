import type { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { DecodedIdToken } from 'firebase-admin/auth';

const ADMIN_EMAILS = new Set(['dsmanthai26@gmail.com']);

function loadFirebaseProjectId(): string {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { projectId?: string };
      if (parsed.projectId && parsed.projectId !== 'remixed-project-id') {
        return parsed.projectId;
      }
    }
  } catch {
    // fallback below
  }
  return '';
}

function getFirebaseAdminAuth() {
  const projectId = loadFirebaseProjectId();
  if (!projectId) {
    throw new Error('Firebase projectId is not configured.');
  }
  const app = getApps().length ? getApp() : initializeApp({ projectId });
  return getAuth(app);
}

export interface AuthenticatedRequest extends Request {
  authUser?: {
    uid: string;
    email: string;
    emailVerified: boolean;
    isAdmin: boolean;
  };
}

export function isTokenAdmin(decoded: DecodedIdToken): boolean {
  const email = (decoded.email ?? '').toLowerCase();
  return Boolean(decoded.email_verified && ADMIN_EMAILS.has(email));
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({
      code: 'UNAUTHORIZED',
      message: 'Authentication required. Please sign in to continue.',
    });
    return;
  }

  try {
    const decoded = await getFirebaseAdminAuth().verifyIdToken(match[1]);
    if (!decoded.email_verified) {
      res.status(403).json({
        code: 'FORBIDDEN',
        message: 'Verified email authentication is required.',
      });
      return;
    }
    req.authUser = {
      uid: decoded.uid,
      email: decoded.email ?? '',
      emailVerified: Boolean(decoded.email_verified),
      isAdmin: isTokenAdmin(decoded),
    };
    next();
  } catch {
    res.status(401).json({
      code: 'UNAUTHORIZED',
      message: 'Invalid or expired session token. Please sign in again.',
    });
  }
}

export async function optionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    next();
    return;
  }
  try {
    const decoded = await getFirebaseAdminAuth().verifyIdToken(match[1]);
    if (decoded.email_verified) {
      req.authUser = {
        uid: decoded.uid,
        email: decoded.email ?? '',
        emailVerified: true,
        isAdmin: isTokenAdmin(decoded),
      };
    }
  } catch {
    // ignore invalid optional token
  }
  next();
}

export function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.authUser) {
    res.status(401).json({
      code: 'UNAUTHORIZED',
      message: 'Administrator sign-in required.',
    });
    return;
  }
  if (!req.authUser.isAdmin) {
    res.status(403).json({
      code: 'FORBIDDEN',
      message: 'Administrator privileges are required to configure providers and API keys.',
    });
    return;
  }
  next();
}
