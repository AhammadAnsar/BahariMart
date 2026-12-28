/**
 * Exact integer-poisha money primitives for Bangladesh Taka (BDT).
 * 1 BDT = 100 poisha. All allocations use deterministic largest-remainder
 * rounding so split sums always equal the exact parent amount (B12).
 */

export const CURRENCY_BDT = 'BDT' as const;
export const POISHA_PER_BDT = 100;

export function bdtToPoisha(amountBdt: number): number {
  if (!Number.isFinite(amountBdt)) {
    throw new Error('Money amount must be a finite number');
  }
  return Math.round(amountBdt * POISHA_PER_BDT);
}

export function poishaToBdt(amountPoisha: number): number {
  if (!Number.isSafeInteger(amountPoisha)) {
    throw new Error('Poisha amount must be a safe integer');
  }
  return amountPoisha / POISHA_PER_BDT;
}

export function poishaToWholeBdt(amountPoisha: number): number {
  if (!Number.isSafeInteger(amountPoisha)) {
    throw new Error('Poisha amount must be a safe integer');
  }
  return Math.round(amountPoisha / POISHA_PER_BDT);
}

/**
 * Allocates an exact integer total (in poisha or whole BDT) across weighted buckets
 * using deterministic largest-remainder distribution.
 * Guarantee: sum(result) === total (for total >= 0 and positive weight sum).
 */
export function allocateProRataInteger(total: number, weights: number[]): number[] {
  if (!Number.isSafeInteger(total) || total < 0) {
    throw new Error('Total allocation must be a non-negative integer');
  }
  if (weights.length === 0) return [];
  const cleanWeights = weights.map((w) => (Number.isFinite(w) && w > 0 ? w : 0));
  const weightSum = cleanWeights.reduce((acc, w) => acc + w, 0);
  if (total === 0 || weightSum === 0) {
    return cleanWeights.map(() => 0);
  }

  const rawShares = cleanWeights.map((w, idx) => {
    const exact = (total * w) / weightSum;
    const floor = Math.floor(exact);
    return { idx, floor, remainder: exact - floor };
  });

  let allocated = rawShares.reduce((acc, r) => acc + r.floor, 0);
  let residual = total - allocated;

  const sortedByRemainder = [...rawShares].sort((a, b) => {
    if (b.remainder !== a.remainder) return b.remainder - a.remainder;
    return a.idx - b.idx;
  });

  const result = rawShares.map((r) => r.floor);
  let cursor = 0;
  while (residual > 0 && cursor < sortedByRemainder.length) {
    result[sortedByRemainder[cursor].idx] += 1;
    residual -= 1;
    cursor += 1;
  }

  return result;
}

export interface JournalPostingInput {
  accountCode: string;
  direction: 'DEBIT' | 'CREDIT';
  amountPoisha: number;
  sellerId?: string | null;
  orderId?: string | null;
  referenceId?: string | null;
  memo: string;
}

/**
 * Verifies double-entry accounting invariant: sum(DEBIT) === sum(CREDIT) > 0.
 */
export function assertBalancedJournal(postings: JournalPostingInput[]): void {
  if (!Array.isArray(postings) || postings.length < 2) {
    throw new Error('Double-entry journal requires at least two postings');
  }
  let debitTotal = 0;
  let creditTotal = 0;
  for (const p of postings) {
    if (!Number.isSafeInteger(p.amountPoisha) || p.amountPoisha <= 0) {
      throw new Error(`Invalid journal posting amount for ${p.accountCode}`);
    }
    if (p.direction === 'DEBIT') debitTotal += p.amountPoisha;
    else creditTotal += p.amountPoisha;
  }
  if (debitTotal !== creditTotal) {
    throw new Error(
      `Unbalanced journal entry: debit=${debitTotal} poisha !== credit=${creditTotal} poisha`
    );
  }
}
