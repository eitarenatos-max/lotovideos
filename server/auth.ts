import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 10;

interface ScryptRecord {
  salt: string;
  hashHex: string;
}

interface AttemptTracker {
  failures: number;
  resetAt: number;
}

const SESSION_SIGNING_KEY = process.env.SESSION_SECRET?.trim()
  ? crypto.createHash('sha256').update(process.env.SESSION_SECRET.trim()).digest()
  : crypto.randomBytes(32);

// Cache do hash da senha configurada via variável de ambiente (se existir)
let cachedEnvSource: string | null = null;
let cachedEnvRecord: ScryptRecord | null = null;

// Hash de primeiro acesso caso APP_ACCESS_PASSCODE não esteja definido no ambiente
let claimedRecord: ScryptRecord | null = null;

const revokedJtis = new Map<string, number>();
const failedAttemptsByIp = new Map<string, AttemptTracker>();

function hashPassword(password: string, salt?: string): ScryptRecord {
  const actualSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hashHex: derived };
}

function verifyPasswordAgainstRecord(password: string, record: ScryptRecord): boolean {
  const candidate = crypto.scryptSync(password, record.salt, 64);
  const expected = Buffer.from(record.hashHex, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

function getEnvPasscodeRecord(): ScryptRecord | null {
  const envPass = process.env.APP_ACCESS_PASSCODE?.trim() || '';
  if (!envPass) return null;
  if (cachedEnvSource !== envPass || !cachedEnvRecord) {
    cachedEnvSource = envPass;
    cachedEnvRecord = hashPassword(envPass);
  }
  return cachedEnvRecord;
}

export function isPasscodeConfigured(): boolean {
  return Boolean(getEnvPasscodeRecord() || claimedRecord);
}

export function isEnvPasscodeLocked(): boolean {
  return Boolean(getEnvPasscodeRecord());
}

function signSessionToken(): string {
  const now = Date.now();
  const payload = {
    iat: now,
    exp: now + TOKEN_TTL_MS,
    jti: crypto.randomUUID(),
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(
  token: string,
): { valid: true; jti: string; exp: number } | { valid: false } {
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false };
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return { valid: false };

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false };
  }

  try {
    const decoded = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as {
      exp?: unknown;
      jti?: unknown;
    };
    if (typeof decoded.exp !== 'number' || typeof decoded.jti !== 'string') {
      return { valid: false };
    }
    if (decoded.exp <= Date.now()) {
      return { valid: false };
    }
    if (revokedJtis.has(decoded.jti)) {
      return { valid: false };
    }
    return { valid: true, jti: decoded.jti, exp: decoded.exp };
  } catch {
    return { valid: false };
  }
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string') return null;
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  return token || null;
}

function getClientKey(req: Request): string {
  return req.ip || 'unknown';
}

function isRateLimited(ipKey: string): boolean {
  const entry = failedAttemptsByIp.get(ipKey);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    failedAttemptsByIp.delete(ipKey);
    return false;
  }
  return entry.failures >= MAX_FAILED_ATTEMPTS;
}

function recordFailure(ipKey: string): void {
  const now = Date.now();
  const existing = failedAttemptsByIp.get(ipKey);
  if (!existing || now > existing.resetAt) {
    failedAttemptsByIp.set(ipKey, { failures: 1, resetAt: now + RATE_WINDOW_MS });
  } else {
    existing.failures += 1;
  }
}

function clearFailures(ipKey: string): void {
  failedAttemptsByIp.delete(ipKey);
}

export function handleAuthStatus(_req: Request, res: Response): void {
  res.json({
    ok: true,
    configured: isPasscodeConfigured(),
    envManaged: isEnvPasscodeLocked(),
  });
}

export function handleAuthSetup(req: Request, res: Response): void {
  if (isPasscodeConfigured()) {
    res.status(409).json({
      ok: false,
      message: 'A senha de acesso já foi configurada.',
    });
    return;
  }

  const body = req.body as { password?: unknown } | undefined;
  const password = typeof body?.password === 'string' ? body.password : '';
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({
      ok: false,
      message: 'Informe uma senha entre 6 e 128 caracteres.',
    });
    return;
  }

  claimedRecord = hashPassword(password);
  const token = signSessionToken();
  res.status(201).json({
    ok: true,
    token,
  });
}

export function handleAuthLogin(req: Request, res: Response): void {
  const clientKey = getClientKey(req);
  if (isRateLimited(clientKey)) {
    res.status(429).json({
      ok: false,
      message: 'Muitas tentativas incorretas. Aguarde 15 minutos antes de tentar novamente.',
    });
    return;
  }

  const activeRecord = getEnvPasscodeRecord() ?? claimedRecord;
  if (!activeRecord) {
    res.status(409).json({
      ok: false,
      message: 'Nenhuma senha configurada ainda. Crie a senha inicial primeiro.',
    });
    return;
  }

  const body = req.body as { password?: unknown } | undefined;
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!password || password.length > 128) {
    res.status(400).json({
      ok: false,
      message: 'Informe a senha de acesso.',
    });
    return;
  }

  if (!verifyPasswordAgainstRecord(password, activeRecord)) {
    recordFailure(clientKey);
    res.status(401).json({
      ok: false,
      message: 'Senha incorreta.',
    });
    return;
  }

  clearFailures(clientKey);
  const token = signSessionToken();
  res.json({
    ok: true,
    token,
  });
}

export function handleAuthLogout(req: Request, res: Response): void {
  const token = extractBearerToken(req);
  if (token) {
    const verified = verifySessionToken(token);
    if (verified.valid) {
      const now = Date.now();
      for (const [jti, exp] of revokedJtis.entries()) {
        if (exp <= now) revokedJtis.delete(jti);
      }
      revokedJtis.set(verified.jti, verified.exp);
    }
  }
  res.json({ ok: true });
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({
      ok: false,
      errorCode: 'UNAUTHORIZED',
      message: 'Autenticação necessária. Faça login para acessar este recurso.',
    });
    return;
  }

  const verified = verifySessionToken(token);
  if (!verified.valid) {
    res.status(401).json({
      ok: false,
      errorCode: 'UNAUTHORIZED',
      message: 'Sessão expirada ou inválida. Entre novamente com sua senha.',
    });
    return;
  }

  next();
}
