import crypto from 'node:crypto';
import * as OTPAuth from 'otpauth';
import QRCode from 'qrcode';
import { decryptSecret, encryptSecret, sha256Hex, timingSafeStringEqual } from './crypto';

export interface TotpEnrollmentResult {
  secretEncrypted: string;
  secretBase32: string;
  otpauthUri: string;
  qrCodeDataUrl: string;
  recoveryCodes: string[];
  recoveryCodeHashes: string[];
}

export async function createTotpEnrollment(accountLabel: string): Promise<TotpEnrollmentResult> {
  const secret = new OTPAuth.Secret({ size: 20 });
  const totp = new OTPAuth.TOTP({
    issuer: 'BahariMart',
    label: accountLabel,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret,
  });

  const otpauthUri = totp.toString();
  const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri, {
    width: 220,
    margin: 1,
  });

  const recoveryCodes: string[] = [];
  const recoveryCodeHashes: string[] = [];
  for (let i = 0; i < 8; i += 1) {
    const raw = `${crypto.randomBytes(2).toString('hex').toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    recoveryCodes.push(raw);
    recoveryCodeHashes.push(sha256Hex(raw));
  }

  return {
    secretEncrypted: encryptSecret(secret.base32),
    secretBase32: secret.base32,
    otpauthUri,
    qrCodeDataUrl,
    recoveryCodes,
    recoveryCodeHashes,
  };
}

export function verifyTotpOrRecoveryCode(input: {
  secretEncrypted: string;
  recoveryCodeHashes?: string[];
  code: string;
}): { valid: boolean; usedRecoveryHash?: string } {
  const clean = (input.code || '').trim().replace(/\s+/g, '');
  if (!clean) return { valid: false };

  // 1. Standard 6-digit TOTP verification (RFC 6238, +/- 30s clock drift window)
  if (/^\d{6}$/.test(clean)) {
    try {
      const secretBase32 = decryptSecret(input.secretEncrypted);
      if (!secretBase32) return { valid: false };
      const totp = new OTPAuth.TOTP({
        issuer: 'BahariMart',
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
        secret: OTPAuth.Secret.fromBase32(secretBase32),
      });
      const delta = totp.validate({ token: clean, window: 1 });
      if (delta !== null) {
        return { valid: true };
      }
    } catch {
      return { valid: false };
    }
  }

  // 2. Single-use recovery code fallback
  const hashes = Array.isArray(input.recoveryCodeHashes) ? input.recoveryCodeHashes : [];
  if (hashes.length > 0) {
    const candidateHash = sha256Hex(clean.toUpperCase());
    for (const storedHash of hashes) {
      if (timingSafeStringEqual(candidateHash, storedHash)) {
        return { valid: true, usedRecoveryHash: storedHash };
      }
    }
  }

  return { valid: false };
}
