import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);

const MAX_PASSWORD_BYTES = 128;

// Curated subset of high-frequency breached/common passwords (NIST SP 800-63B §5.1.1.2)
const BREACHED_PASSWORDS = new Set([
  '123456',
  '12345678',
  '123456789',
  '1234567890',
  'password',
  'password1',
  'password123',
  'password1234',
  'admin123',
  'admin1234',
  'admin123456',
  'admin@123',
  'qwerty',
  'qwerty123',
  'qwertyuiop',
  'letmein',
  'welcome',
  'welcome123',
  'iloveyou',
  'bangladesh',
  'bangladesh123',
  'dhaka123',
  'dhaka1234',
  'baharimart',
  'baharimart123',
  'pass1234',
  'pass123456',
  'test1234',
  'test123456',
  '00000000',
  '11111111',
  '88888888',
  'aaaaaaaa',
  'abc12345',
  'abc123456',
  'changeme',
  'changeme123',
  'superadmin',
  'superadmin123',
  'root1234',
  'seller123',
  'seller1234',
  'customer123',
]);

export type PasswordAccountTier = 'ADMIN' | 'STAFF' | 'SELLER' | 'CUSTOMER';

export function validatePasswordPolicy(
  password: string,
  tier: PasswordAccountTier,
  enforceStrong = true
): { valid: boolean; error?: string } {
  if (typeof password !== 'string') {
    return { valid: false, error: 'Password is required.' };
  }
  const byteLen = Buffer.byteLength(password, 'utf8');
  if (byteLen > MAX_PASSWORD_BYTES) {
    return { valid: false, error: `Password must not exceed ${MAX_PASSWORD_BYTES} bytes.` };
  }

  const minLen = tier === 'ADMIN' || tier === 'STAFF' ? 12 : 8;
  if (password.length < minLen) {
    return {
      valid: false,
      error: `Password must be at least ${minLen} characters for ${tier.toLowerCase()} accounts.`,
    };
  }

  const normalized = password.trim().toLowerCase();
  if (BREACHED_PASSWORDS.has(normalized)) {
    return {
      valid: false,
      error: 'This password appears in known breach lists. Please choose a stronger passphrase.',
    };
  }

  if (/(.)\1{5,}/.test(password)) {
    return {
      valid: false,
      error: 'Password cannot contain long repeated character sequences.',
    };
  }

  if ((tier === 'ADMIN' || tier === 'STAFF') && enforceStrong) {
    const hasLetter = /[a-zA-Z]/.test(password);
    const hasDigit = /\d/.test(password);
    const hasUpperOrSymbol = /[A-Z]/.test(password) || /[^a-zA-Z0-9\s]/.test(password);
    if (!hasLetter || !hasDigit || !hasUpperOrSymbol) {
      return {
        valid: false,
        error:
          'Admin/staff passwords must include letters, numbers, and at least one uppercase letter or symbol.',
      };
    }
  }

  return { valid: true };
}

/**
 * Async scrypt hashing offloaded to Node's libuv thread pool so concurrent logins
 * cannot block the single-threaded event loop (fixes HIGH-06).
 */
export async function hashPasswordScryptAsync(password: string): Promise<string> {
  if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
    throw new Error('Password exceeds maximum allowed length');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${salt}:${derived.toString('hex')}`;
}

/**
 * Constant-time async scrypt password verification.
 */
export async function verifyPasswordScryptAsync(
  password: string,
  storedHash: string
): Promise<boolean> {
  if (!password || !storedHash || Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
    return false;
  }
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex || keyHex.length !== 128) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derivedBuf = (await scryptAsync(password, salt, 64)) as Buffer;
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}
