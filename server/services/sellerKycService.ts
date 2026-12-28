import { encryptSecret } from '../security/crypto';
import type { CommerceStore } from '../db/store';
import type { SellerKycProfileRow } from '../db/sqlDatabase';

export interface SellerKycSubmissionInput {
  tradeLicenseNo: string;
  nidNumber: string;
  tinNumber?: string;
  bankName?: string;
  bankAccountName?: string;
  bankAccountNumber?: string;
  mfsProvider?: 'BKASH' | 'NAGAD' | 'ROCKET' | '';
  mfsNumber?: string;
}

function maskTail4(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  return digits.slice(-4);
}

function maskMfs(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 7) return digits;
  return `${digits.slice(0, 3)}*****${digits.slice(-3)}`;
}

/**
 * Seller KYC & Payout Account Verification Service (C06):
 * Stores encrypted full payout details at rest, exposes only masked/last-4 fields in API responses,
 * supports admin KYC review & separate payout verification, and blocks settlements for unverified accounts.
 */
export function submitSellerKycProfile(
  store: CommerceStore,
  sellerId: string,
  input: SellerKycSubmissionInput
): SellerKycProfileRow {
  const tradeLicenseNo = (input.tradeLicenseNo || '').trim();
  const nidDigits = (input.nidNumber || '').replace(/\D/g, '');
  const bankAccDigits = (input.bankAccountNumber || '').replace(/\D/g, '');
  const mfsDigits = (input.mfsNumber || '').replace(/\D/g, '');

  if (tradeLicenseNo.length < 4) {
    throw new Error('Valid trade license or business registration number is required.');
  }
  if (nidDigits.length < 10 || nidDigits.length > 17) {
    throw new Error('Valid Bangladesh NID number (10–17 digits) is required.');
  }
  if (bankAccDigits.length < 6 && mfsDigits.length < 11) {
    throw new Error('Provide either a valid bank account number or a verified Bangladesh MFS wallet number.');
  }

  const nowIso = new Date().toISOString();
  const sensitivePayoutJson = JSON.stringify({
    nidNumber: nidDigits,
    bankName: (input.bankName || '').trim(),
    bankAccountName: (input.bankAccountName || '').trim(),
    bankAccountNumber: bankAccDigits,
    mfsProvider: input.mfsProvider || '',
    mfsNumber: mfsDigits,
  });

  const row: SellerKycProfileRow = {
    sellerId,
    kycStatus: 'PENDING_REVIEW',
    tradeLicenseNo: tradeLicenseNo.slice(0, 80),
    nidLast4: maskTail4(nidDigits),
    tinNumber: (input.tinNumber || '').trim().slice(0, 40) || null,
    bankName: (input.bankName || '').trim().slice(0, 80) || null,
    bankAccountName: (input.bankAccountName || '').trim().slice(0, 100) || null,
    bankAccountLast4: bankAccDigits ? maskTail4(bankAccDigits) : null,
    mfsProvider: input.mfsProvider || null,
    mfsNumberMasked: mfsDigits ? maskMfs(mfsDigits) : null,
    payoutAccountEnc: encryptSecret(sensitivePayoutJson),
    // Changing payout details ALWAYS resets payout verification until re-verified by Finance!
    payoutVerified: false,
    payoutVerifiedBy: null,
    payoutVerifiedAt: null,
    reviewedBy: null,
    reviewedAt: null,
    rejectionReason: null,
    submittedAt: nowIso,
    updatedAt: nowIso,
  };

  store.sql.upsertSellerKycProfile(row);
  return row;
}

export function reviewSellerKycProfile(
  store: CommerceStore,
  input: {
    sellerId: string;
    decision: 'VERIFIED' | 'REJECTED';
    verifyPayoutAccount?: boolean;
    rejectionReason?: string;
    reviewerId: string;
  }
): SellerKycProfileRow {
  const existing = store.sql.getSellerKycProfile(input.sellerId);
  if (!existing) {
    throw new Error('Seller has not submitted a KYC profile yet.');
  }
  const nowIso = new Date().toISOString();
  const updated: SellerKycProfileRow = {
    ...existing,
    kycStatus: input.decision,
    reviewedBy: input.reviewerId,
    reviewedAt: nowIso,
    rejectionReason:
      input.decision === 'REJECTED'
        ? (input.rejectionReason || 'KYC documents could not be verified.').trim().slice(0, 240)
        : null,
    payoutVerified:
      input.decision === 'VERIFIED' && Boolean(input.verifyPayoutAccount)
        ? true
        : input.decision === 'REJECTED'
          ? false
          : existing.payoutVerified,
    payoutVerifiedBy:
      input.decision === 'VERIFIED' && Boolean(input.verifyPayoutAccount)
        ? input.reviewerId
        : input.decision === 'REJECTED'
          ? null
          : existing.payoutVerifiedBy,
    payoutVerifiedAt:
      input.decision === 'VERIFIED' && Boolean(input.verifyPayoutAccount)
        ? nowIso
        : input.decision === 'REJECTED'
          ? null
          : existing.payoutVerifiedAt,
    updatedAt: nowIso,
  };

  store.sql.upsertSellerKycProfile(updated);

  store.mutate((draft) => {
    const seller = draft.sellers.find((s) => s.id === input.sellerId);
    if (seller) {
      seller.verified = input.decision === 'VERIFIED';
    }
  });

  return updated;
}

export function sanitizeSellerKycForResponse(profile: SellerKycProfileRow | null) {
  if (!profile) return null;
  const { payoutAccountEnc: _omitEnc, ...safe } = profile;
  return safe;
}

/**
 * Enforces Seller KYC & payout verification before approving or disbursing vendor payouts (C06).
 */
export function assertSellerEligibleForPayout(store: CommerceStore, sellerId: string): SellerKycProfileRow {
  const kyc = store.sql.getSellerKycProfile(sellerId);
  if (!kyc || kyc.kycStatus !== 'VERIFIED') {
    throw new Error(
      'Seller KYC is not verified. Complete and approve seller KYC before payout approval or disbursement.'
    );
  }
  if (!kyc.payoutVerified) {
    throw new Error(
      'Seller payout bank/MFS account is not verified. Finance must verify the payout account before settlement.'
    );
  }
  return kyc;
}
