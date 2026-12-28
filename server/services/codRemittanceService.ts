import { bdtToPoisha } from '../../src/shared/money';
import type { CommerceStore } from '../db/store';
import type { CodRemittanceRow } from '../db/sqlDatabase';

/**
 * Independent COD Remittance Lifecycle Service (B04 / B06):
 * Separates customer cash collection by courier (`COLLECTED` -> COURIER_RECEIVABLE)
 * from actual bank/statement remittance settlement (`REMITTED` -> `RECONCILED` -> CASH_BANK_SETTLEMENT).
 */
export function recordCodCollectedAtDelivery(
  store: CommerceStore,
  input: {
    orderId: string;
    subOrderId: string;
    sellerId: string;
    courierSlug: string;
    consignmentRef: string | null;
    amountDueBdt: number;
    amountCollectedBdt: number;
    nowIso?: string;
  }
): CodRemittanceRow {
  const nowIso = input.nowIso || new Date().toISOString();
  const existing = store.sql.getCodRemittanceByIdOrSubOrder(input.subOrderId);
  const duePoisha = bdtToPoisha(Math.max(0, input.amountDueBdt));
  const collectedPoisha = bdtToPoisha(Math.max(0, input.amountCollectedBdt));

  const nextStatus: CodRemittanceRow['status'] =
    existing?.status === 'RECONCILED' || existing?.status === 'REMITTED'
      ? existing.status
      : 'COLLECTED';

  const row: CodRemittanceRow = {
    id: existing?.id || `codr:${input.subOrderId}`,
    orderId: input.orderId,
    subOrderId: input.subOrderId,
    sellerId: input.sellerId,
    courierSlug: input.courierSlug,
    consignmentRef: input.consignmentRef,
    amountDuePoisha: Math.max(existing?.amountDuePoisha ?? 0, duePoisha),
    amountCollectedPoisha: Math.max(existing?.amountCollectedPoisha ?? 0, collectedPoisha),
    amountRemittedPoisha: existing?.amountRemittedPoisha ?? 0,
    status: nextStatus,
    collectedAt: existing?.collectedAt || nowIso,
    remittedAt: existing?.remittedAt || null,
    reconciledAt: existing?.reconciledAt || null,
    reconciledBy: existing?.reconciledBy || null,
    bankOrStatementRef: existing?.bankOrStatementRef || null,
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso,
  };
  store.sql.upsertCodRemittance(row);
  return row;
}

export function reconcileCodRemittance(
  store: CommerceStore,
  input: {
    remittanceIdOrSubOrderId: string;
    remittedAmountBdt: number;
    bankOrStatementRef: string;
    actorId: string;
    targetStatus?: 'REMITTED' | 'RECONCILED';
  }
): CodRemittanceRow {
  const cleanRef = input.bankOrStatementRef.trim();
  if (cleanRef.length < 4) {
    throw new Error('Courier bank/statement remittance reference (min 4 chars) is required.');
  }
  const remittedPoisha = bdtToPoisha(input.remittedAmountBdt);
  if (remittedPoisha <= 0) {
    throw new Error('Remitted amount must be greater than zero.');
  }

  return store.sql.inTransaction(() => {
    const existing = store.sql.getCodRemittanceByIdOrSubOrder(input.remittanceIdOrSubOrderId);
    if (!existing) {
      throw new Error('COD remittance record not found.');
    }
    if (existing.status === 'DUE') {
      throw new Error('Cannot reconcile COD remittance before courier delivery collects cash.');
    }
    if (existing.status === 'RECONCILED') {
      throw new Error('COD remittance is already reconciled.');
    }

    const nowIso = new Date().toISOString();
    const finalStatus = input.targetStatus || 'RECONCILED';
    const updated: CodRemittanceRow = {
      ...existing,
      amountRemittedPoisha: remittedPoisha,
      status: finalStatus,
      remittedAt: existing.remittedAt || nowIso,
      reconciledAt: finalStatus === 'RECONCILED' ? nowIso : existing.reconciledAt,
      reconciledBy: input.actorId,
      bankOrStatementRef: cleanRef,
      updatedAt: nowIso,
    };

    store.sql.upsertCodRemittance(updated);

    // Post balanced double-entry journal clearing courier receivable into bank cash
    const variancePoisha = existing.amountCollectedPoisha - remittedPoisha;
    const postings: Array<{
      accountCode: string;
      direction: 'DEBIT' | 'CREDIT';
      amountPoisha: number;
      sellerId?: string | null;
      orderId?: string | null;
      referenceId?: string | null;
      memo: string;
    }> = [
      {
        accountCode: 'CASH_BANK_SETTLEMENT',
        direction: 'DEBIT',
        amountPoisha: remittedPoisha,
        sellerId: existing.sellerId,
        orderId: existing.orderId,
        referenceId: cleanRef,
        memo: `Courier COD remittance received (${existing.courierSlug}) ref ${cleanRef}`,
      },
      {
        accountCode: `COURIER_RECEIVABLE:${existing.courierSlug}`,
        direction: 'CREDIT',
        amountPoisha: Math.max(remittedPoisha, existing.amountCollectedPoisha),
        sellerId: existing.sellerId,
        orderId: existing.orderId,
        referenceId: cleanRef,
        memo: `Clear courier COD receivable for ${existing.subOrderId}`,
      },
    ];
    if (variancePoisha > 0) {
      postings.push({
        accountCode: 'COURIER_COD_FEE_AND_VARIANCE',
        direction: 'DEBIT',
        amountPoisha: variancePoisha,
        sellerId: existing.sellerId,
        orderId: existing.orderId,
        referenceId: cleanRef,
        memo: `Courier COD fee/shortage variance on ${existing.subOrderId}`,
      });
    } else if (variancePoisha < 0) {
      postings.push({
        accountCode: 'COURIER_REMITTANCE_SUSPENSE',
        direction: 'CREDIT',
        amountPoisha: Math.abs(variancePoisha),
        sellerId: existing.sellerId,
        orderId: existing.orderId,
        referenceId: cleanRef,
        memo: `Courier overpayment suspense on ${existing.subOrderId}`,
      });
    }

    store.sql.appendBalancedLedgerJournal(`jrn:codrem:${existing.id}`, postings);

    // Also update matching dispatch settlementStatus & COD transaction status if present
    store.mutate((draft) => {
      const dispatch = draft.courierDispatches.find((d) => d.subOrderId === existing.subOrderId);
      if (dispatch) {
        dispatch.settlementStatus = finalStatus === 'RECONCILED' ? 'cleared' : 'pending';
        dispatch.updatedAt = nowIso;
      }
      const pendingCodTx = draft.transactions.find(
        (t) => t.orderId === existing.orderId && (t.type === 'COD_PENDING' || t.gatewayMethod === 'COD') && t.status !== 'CLEARED'
      );
      if (pendingCodTx && finalStatus === 'RECONCILED') {
        pendingCodTx.status = 'CLEARED';
        pendingCodTx.reference = cleanRef;
        pendingCodTx.note = `COD remitted & reconciled by ${input.actorId} (Statement Ref: ${cleanRef})`;
      }
    });

    return updated;
  });
}
