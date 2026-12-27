import type { Response, Router } from 'express';
import {
  buildDefaultBangladeshPoliceStations,
  buildSteadfastCreateOrderPayload,
  computeLocalPaymentReconciliation,
  estimateBdCourierDeliveryChargeBdt,
  normalizeSteadfastPhone,
  validateSteadfastParcelInput,
  type CourierPaymentRecord,
  type CourierPickupRequestRecord,
  type CourierPoliceStationRecord,
  type CourierReturnRequestRecord,
  type SteadfastCreateParcelInput,
} from '../../src/shared/courierDashboard';
import {
  mapSteadfastWebhookStatusToFulfillment,
  validateOutboundCourierUrl,
  type CourierDispatchRecord,
  type CourierIntegrationRecord,
} from '../../src/shared/courierIntegrations';
import type { PermissionKey } from '../../src/shared/financeAndAccess';
import type { AuthenticatedRequest, requireRole as RequireRoleFn } from '../auth/security';
import type { CommerceStore } from '../db/store';
import { decryptCourierRecord, resolveCourierEnvOverrides } from './courierRoutes';
import { safeOutboundFetch } from '../security/ssrf';

export interface CourierDashboardRouteDeps {
  store: CommerceStore;
  requireRole: typeof RequireRoleFn;
  requirePermission: (
    perm: PermissionKey
  ) => (req: AuthenticatedRequest, res: Response, next: () => void) => void;
}

function getEffectiveSteadfastAuth(courier: CourierIntegrationRecord): {
  canCallLive: boolean;
  baseUrl: string | null;
  apiKey: string;
  secretKey: string;
} {
  const envOverrides = resolveCourierEnvOverrides(courier);
  const decrypted = decryptCourierRecord(courier);
  const apiKey = (envOverrides.apiKey ?? '').trim() || decrypted.credentials.apiKey.trim();
  const secretKey =
    (envOverrides.secretKey ?? '').trim() || decrypted.credentials.secretKey.trim();
  const urlCheck = validateOutboundCourierUrl(courier.apiBaseUrl, courier.providerType);
  const canCallLive =
    courier.providerType === 'steadfast' &&
    Boolean(apiKey && secretKey) &&
    urlCheck.valid;

  return {
    canCallLive,
    baseUrl: urlCheck.valid ? urlCheck.normalizedUrl : null,
    apiKey,
    secretKey,
  };
}

function generateNumericConsignmentId(): string {
  return String(320000000 + Math.floor(Math.random() * 9999999));
}

export function registerCourierDashboardRoutes(
  router: Router,
  deps: CourierDashboardRouteDeps
): void {
  const { store, requirePermission } = deps;

  // ---------------------------------------------------------------------------
  // 1. Live Check Balance (GET /get_balance)
  // ---------------------------------------------------------------------------
  router.get(
    '/admin/couriers/:id/balance',
    requirePermission('logistics.manage'),
    async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const courierId = String(req.params.id || '').trim();
      const db = store.snapshot();
      const courier = db.couriers.find((c) => c.id === courierId);
      if (!courier) {
        res.status(404).json({ error: 'Courier not found.' });
        return;
      }

      const auth = getEffectiveSteadfastAuth(courier);
      const nowIso = new Date().toISOString();

      if (auth.canCallLive && auth.baseUrl) {
        try {
          const upstream = await safeOutboundFetch(
            `${auth.baseUrl}/get_balance`,
            {
              method: 'GET',
              headers: {
                'Api-Key': auth.apiKey,
                'Secret-Key': auth.secretKey,
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
            },
            { timeoutMs: 8000 }
          );
          const data = (await upstream.json().catch(() => ({}))) as {
            status?: number;
            current_balance?: number;
            message?: string;
          };

          if (upstream.ok && typeof data.current_balance === 'number') {
            const balanceBdt = data.current_balance;
            store.mutate((draft) => {
              const target = draft.couriers.find((c) => c.id === courierId);
              if (target) {
                target.lastKnownBalanceBdt = balanceBdt;
                target.lastConnectionCheckAt = nowIso;
                target.lastConnectionStatus = 'connected';
                target.lastConnectionMessage = `SteadFast live balance ৳${balanceBdt.toLocaleString()}`;
                target.updatedAt = nowIso;
              }
            });
            res.json({
              ok: true,
              mode: 'live',
              balanceBdt,
              checkedAt: nowIso,
              message: `Live SteadFast balance: ৳${balanceBdt.toLocaleString()}`,
            });
            return;
          }

          res.status(400).json({
            ok: false,
            error:
              data.message ||
              `SteadFast balance API returned HTTP ${upstream.status}. Verify credentials.`,
          });
          return;
        } catch {
          res.status(502).json({
            ok: false,
            error: 'Could not reach SteadFast API (portal.packzy.com) for balance check.',
          });
          return;
        }
      }

      // Sandbox / local ledger calculation when SteadFast keys are not yet configured
      const courierDispatches = db.courierDispatches.filter((d) => d.courierId === courier.id);
      const estimatedUnsettled = courierDispatches
        .filter((d) => d.settlementStatus !== 'cleared' && d.status.toLowerCase() !== 'cancelled')
        .reduce((sum, d) => sum + d.codAmountBdt, 0);
      const fallbackBalance =
        typeof courier.lastKnownBalanceBdt === 'number'
          ? courier.lastKnownBalanceBdt
          : estimatedUnsettled;

      res.json({
        ok: true,
        mode: 'sandbox',
        balanceBdt: fallbackBalance,
        checkedAt: nowIso,
        message:
          'Showing local unsettled COD estimate. Add SteadFast API Key & Secret Key in Settings for live Packzy balance.',
      });
    }
  );

  // ---------------------------------------------------------------------------
  // 2. Single Parcel Creation (POST /create_order — manual OR linked order)
  // ---------------------------------------------------------------------------
  router.post(
    '/admin/couriers/:id/parcels',
    requirePermission('logistics.manage'),
    async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const courierId = String(req.params.id || '').trim();
      const db = store.snapshot();
      const courier = db.couriers.find((c) => c.id === courierId);
      if (!courier) {
        res.status(404).json({ error: 'Courier not found.' });
        return;
      }

      const body = (req.body || {}) as Partial<SteadfastCreateParcelInput>;
      const input: SteadfastCreateParcelInput = {
        orderId: typeof body.orderId === 'string' ? body.orderId.trim() : undefined,
        invoice: String(body.invoice ?? '').trim(),
        recipientName: String(body.recipientName ?? '').trim(),
        recipientPhone: String(body.recipientPhone ?? '').trim(),
        alternativePhone:
          typeof body.alternativePhone === 'string' ? body.alternativePhone.trim() : undefined,
        recipientEmail:
          typeof body.recipientEmail === 'string' ? body.recipientEmail.trim() : undefined,
        recipientAddress: String(body.recipientAddress ?? '').trim(),
        codAmountBdt: Number(body.codAmountBdt ?? 0),
        note: typeof body.note === 'string' ? body.note.trim() : '',
        itemDescription:
          typeof body.itemDescription === 'string' ? body.itemDescription.trim() : '',
        totalLot: body.totalLot !== undefined ? Number(body.totalLot) : 1,
        deliveryType: body.deliveryType === 1 ? 1 : 0,
      };

      const validation = validateSteadfastParcelInput(input);
      if (!validation.valid) {
        res.status(400).json({
          error: Object.values(validation.fieldErrors)[0] || 'Invalid parcel fields.',
          fieldErrors: validation.fieldErrors,
        });
        return;
      }

      const steadfastPayload = buildSteadfastCreateOrderPayload(input, courier.sendCustomerNotes);
      const auth = getEffectiveSteadfastAuth(courier);
      const nowIso = new Date().toISOString();

      let mode: 'live' | 'sandbox' = 'sandbox';
      let consignmentId = generateNumericConsignmentId();
      let trackingCode = `${courier.slug.slice(0, 3).toUpperCase()}-${consignmentId}`;
      let initialStatus = 'in_review';

      if (auth.canCallLive && courier.enabled && auth.baseUrl) {
        try {
          const upstream = await safeOutboundFetch(
            `${auth.baseUrl}/create_order`,
            {
              method: 'POST',
              headers: {
                'Api-Key': auth.apiKey,
                'Secret-Key': auth.secretKey,
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
              body: JSON.stringify(steadfastPayload),
            },
            { timeoutMs: 10000 }
          );
          const data = (await upstream.json().catch(() => ({}))) as {
            status?: number;
            message?: string;
            consignment?: {
              consignment_id?: number | string;
              tracking_code?: string;
              status?: string;
            };
          };

          if (upstream.ok && data.consignment) {
            mode = 'live';
            consignmentId = String(data.consignment.consignment_id ?? consignmentId);
            trackingCode = String(data.consignment.tracking_code ?? trackingCode);
            initialStatus = String(data.consignment.status ?? 'in_review');
          } else {
            res.status(400).json({
              error:
                data.message ||
                `SteadFast create_order returned HTTP ${upstream.status}. Check credentials or invoice uniqueness.`,
            });
            return;
          }
        } catch {
          res.status(502).json({
            error: 'Failed to reach SteadFast create_order API.',
          });
          return;
        }
      }

      const linkedOrder = input.orderId
        ? db.orders.find((o) => o.id === input.orderId || o.orderNumber === input.orderId)
        : db.orders.find((o) => o.orderNumber === input.invoice);
      const linkedSub = linkedOrder
        ? db.subOrders.find((s) => s.orderId === linkedOrder.id && s.fulfillmentType !== 'DIGITAL') ||
          db.subOrders.find((s) => s.orderId === linkedOrder.id)
        : undefined;

      const deliveryChargeBdt = estimateBdCourierDeliveryChargeBdt(
        input.recipientAddress,
        input.codAmountBdt,
        input.deliveryType ?? 0
      );

      const dispatchRecord: CourierDispatchRecord = {
        id: `dsp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        orderId: linkedOrder?.id || '',
        orderNumber: input.invoice,
        subOrderId: linkedSub?.id || '',
        subOrderNumber: linkedSub?.subOrderNumber || input.invoice,
        courierId: courier.id,
        courierSlug: courier.slug,
        courierName: courier.name,
        consignmentId,
        trackingCode,
        mode,
        recipientName: input.recipientName,
        recipientPhone: normalizeSteadfastPhone(input.recipientPhone),
        alternativePhone: input.alternativePhone
          ? normalizeSteadfastPhone(input.alternativePhone)
          : undefined,
        recipientEmail: input.recipientEmail || undefined,
        recipientAddress: input.recipientAddress,
        codAmountBdt: Math.max(0, Math.round(input.codAmountBdt)),
        deliveryChargeBdt,
        settlementStatus: 'pending',
        deliveryType: input.deliveryType === 1 ? 1 : 0,
        itemDescription: input.itemDescription || undefined,
        totalLot: input.totalLot || 1,
        note: courier.sendCustomerNotes ? input.note || '' : '',
        status: initialStatus,
        lastSyncedAt: mode === 'live' ? nowIso : null,
        statusHistory: [
          {
            status: initialStatus,
            note:
              mode === 'live'
                ? `Booked on ${courier.name} Live API (Consignment #${consignmentId})`
                : `Booked via ${courier.name} Sandbox Preview (Consignment #${consignmentId})`,
            at: nowIso,
          },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      store.mutate((draft) => {
        draft.courierDispatches.unshift(dispatchRecord);
        if (linkedSub) {
          const targetSub = draft.subOrders.find((s) => s.id === linkedSub.id);
          if (targetSub) {
            targetSub.courierName = courier.name;
            targetSub.trackingCode = trackingCode;
            if (['PENDING', 'CONFIRMED', 'PACKED'].includes(targetSub.status)) {
              targetSub.status = 'SHIPPED';
            }
            targetSub.updatedAt = nowIso;
          }
        }
        if (linkedOrder) {
          const targetOrder = draft.orders.find((o) => o.id === linkedOrder.id);
          if (targetOrder) {
            targetOrder.timeline.push({
              status: 'SHIPPED',
              note: `Booked parcel #${consignmentId} via ${courier.name} (${mode === 'live' ? 'Live API' : 'Sandbox'})`,
              at: nowIso,
            });
          }
        }
      });

      res.status(201).json({ dispatch: dispatchRecord, mode });
    }
  );

  // ---------------------------------------------------------------------------
  // 3. Bulk Order Creation (POST /create_order/bulk-order, up to 500 parcels)
  // ---------------------------------------------------------------------------
  router.post(
    '/admin/couriers/:id/parcels/bulk',
    requirePermission('logistics.manage'),
    async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const courierId = String(req.params.id || '').trim();
      const db = store.snapshot();
      const courier = db.couriers.find((c) => c.id === courierId);
      if (!courier) {
        res.status(404).json({ error: 'Courier not found.' });
        return;
      }

      const { items } = (req.body || {}) as { items?: SteadfastCreateParcelInput[] };
      if (!Array.isArray(items) || items.length === 0) {
        res.status(400).json({ error: 'Select at least one parcel to dispatch in bulk.' });
        return;
      }
      if (items.length > 500) {
        res.status(400).json({ error: 'SteadFast bulk API supports up to 500 parcels per batch.' });
        return;
      }

      const normalizedItems: SteadfastCreateParcelInput[] = [];
      for (let i = 0; i < items.length; i += 1) {
        const raw = items[i];
        const candidate: SteadfastCreateParcelInput = {
          orderId: typeof raw.orderId === 'string' ? raw.orderId.trim() : undefined,
          invoice: String(raw.invoice ?? '').trim(),
          recipientName: String(raw.recipientName ?? '').trim(),
          recipientPhone: String(raw.recipientPhone ?? '').trim(),
          alternativePhone: raw.alternativePhone?.trim() || undefined,
          recipientEmail: raw.recipientEmail?.trim() || undefined,
          recipientAddress: String(raw.recipientAddress ?? '').trim(),
          codAmountBdt: Number(raw.codAmountBdt ?? 0),
          note: raw.note?.trim() || '',
          itemDescription: raw.itemDescription?.trim() || '',
          totalLot: raw.totalLot ? Number(raw.totalLot) : 1,
          deliveryType: raw.deliveryType === 1 ? 1 : 0,
        };
        const check = validateSteadfastParcelInput(candidate);
        if (!check.valid) {
          res.status(400).json({
            error: `Row ${i + 1} (${candidate.invoice || 'unnamed'}): ${Object.values(check.fieldErrors)[0]}`,
          });
          return;
        }
        normalizedItems.push(candidate);
      }

      const auth = getEffectiveSteadfastAuth(courier);
      const nowIso = new Date().toISOString();
      let mode: 'live' | 'sandbox' = 'sandbox';
      const remoteByInvoice = new Map<
        string,
        { consignment_id?: string | number; tracking_code?: string; status?: string }
      >();

      if (auth.canCallLive && courier.enabled && auth.baseUrl) {
        try {
          const apiPayloads = normalizedItems.map((it) =>
            buildSteadfastCreateOrderPayload(it, courier.sendCustomerNotes)
          );
          const upstream = await safeOutboundFetch(
            `${auth.baseUrl}/create_order/bulk-order`,
            {
              method: 'POST',
              headers: {
                'Api-Key': auth.apiKey,
                'Secret-Key': auth.secretKey,
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
              body: JSON.stringify({ data: JSON.stringify(apiPayloads) }),
            },
            { timeoutMs: 15000 }
          );
          const data = (await upstream.json().catch(() => ({}))) as {
            status?: number;
            message?: string;
            data?: Array<{
              invoice?: string;
              consignment_id?: string | number;
              tracking_code?: string;
              status?: string;
            }>;
          };
          if (upstream.ok && Array.isArray(data.data)) {
            mode = 'live';
            for (const row of data.data) {
              if (row.invoice) remoteByInvoice.set(row.invoice, row);
            }
          } else {
            res.status(400).json({
              error:
                data.message ||
                `SteadFast bulk-order returned HTTP ${upstream.status}. Verify credentials.`,
            });
            return;
          }
        } catch {
          res.status(502).json({ error: 'Failed to reach SteadFast bulk-order API.' });
          return;
        }
      }

      const created: CourierDispatchRecord[] = [];
      store.mutate((draft) => {
        for (const it of normalizedItems) {
          const remote = remoteByInvoice.get(it.invoice);
          const consignmentId = String(remote?.consignment_id ?? generateNumericConsignmentId());
          const trackingCode = String(
            remote?.tracking_code ?? `${courier.slug.slice(0, 3).toUpperCase()}-${consignmentId}`
          );
          const status = String(remote?.status ?? 'in_review');

          const linkedOrder = it.orderId
            ? draft.orders.find((o) => o.id === it.orderId || o.orderNumber === it.orderId)
            : draft.orders.find((o) => o.orderNumber === it.invoice);
          const linkedSub = linkedOrder
            ? draft.subOrders.find(
                (s) => s.orderId === linkedOrder.id && s.fulfillmentType !== 'DIGITAL'
              ) || draft.subOrders.find((s) => s.orderId === linkedOrder.id)
            : undefined;

          const record: CourierDispatchRecord = {
            id: `dsp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            orderId: linkedOrder?.id || '',
            orderNumber: it.invoice,
            subOrderId: linkedSub?.id || '',
            subOrderNumber: linkedSub?.subOrderNumber || it.invoice,
            courierId: courier.id,
            courierSlug: courier.slug,
            courierName: courier.name,
            consignmentId,
            trackingCode,
            mode,
            recipientName: it.recipientName,
            recipientPhone: normalizeSteadfastPhone(it.recipientPhone),
            alternativePhone: it.alternativePhone
              ? normalizeSteadfastPhone(it.alternativePhone)
              : undefined,
            recipientEmail: it.recipientEmail || undefined,
            recipientAddress: it.recipientAddress,
            codAmountBdt: Math.max(0, Math.round(it.codAmountBdt)),
            deliveryChargeBdt: estimateBdCourierDeliveryChargeBdt(
              it.recipientAddress,
              it.codAmountBdt,
              it.deliveryType ?? 0
            ),
            settlementStatus: 'pending',
            deliveryType: it.deliveryType === 1 ? 1 : 0,
            itemDescription: it.itemDescription || undefined,
            totalLot: it.totalLot || 1,
            note: courier.sendCustomerNotes ? it.note || '' : '',
            status,
            lastSyncedAt: mode === 'live' ? nowIso : null,
            statusHistory: [
              {
                status,
                note: `Bulk dispatched via ${courier.name} (${mode === 'live' ? 'Live API' : 'Sandbox'})`,
                at: nowIso,
              },
            ],
            createdAt: nowIso,
            updatedAt: nowIso,
          };

          draft.courierDispatches.unshift(record);
          created.push(record);

          if (linkedSub) {
            linkedSub.courierName = courier.name;
            linkedSub.trackingCode = trackingCode;
            if (['PENDING', 'CONFIRMED', 'PACKED'].includes(linkedSub.status)) {
              linkedSub.status = 'SHIPPED';
            }
            linkedSub.updatedAt = nowIso;
          }
          if (linkedOrder) {
            linkedOrder.timeline.push({
              status: 'SHIPPED',
              note: `Bulk dispatched via ${courier.name} · Consignment #${consignmentId}`,
              at: nowIso,
            });
          }
        }
      });

      res.status(201).json({ created, count: created.length, mode });
    }
  );

  // ---------------------------------------------------------------------------
  // 4. Live Status Lookup (status_by_cid / status_by_invoice / status_by_trackingcode)
  // ---------------------------------------------------------------------------
  router.post(
    '/admin/couriers/:id/status-check',
    requirePermission('logistics.manage'),
    async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const courierId = String(req.params.id || '').trim();
      const { by, value } = (req.body || {}) as {
        by?: 'cid' | 'invoice' | 'tracking_code';
        value?: string;
      };
      const cleanVal = String(value ?? '').trim();
      if (!cleanVal || cleanVal.length > 80) {
        res.status(400).json({ error: 'A valid Consignment ID, Invoice, or Tracking Code is required.' });
        return;
      }
      const lookupBy = by === 'invoice' || by === 'tracking_code' ? by : 'cid';

      const db = store.snapshot();
      const courier = db.couriers.find((c) => c.id === courierId);
      if (!courier) {
        res.status(404).json({ error: 'Courier not found.' });
        return;
      }

      const auth = getEffectiveSteadfastAuth(courier);
      const nowIso = new Date().toISOString();

      if (auth.canCallLive && auth.baseUrl) {
        const segment =
          lookupBy === 'cid'
            ? `status_by_cid/${encodeURIComponent(cleanVal)}`
            : lookupBy === 'invoice'
              ? `status_by_invoice/${encodeURIComponent(cleanVal)}`
              : `status_by_trackingcode/${encodeURIComponent(cleanVal)}`;

        try {
          const upstream = await safeOutboundFetch(
            `${auth.baseUrl}/${segment}`,
            {
              method: 'GET',
              headers: {
                'Api-Key': auth.apiKey,
                'Secret-Key': auth.secretKey,
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
            },
            { timeoutMs: 8000 }
          );
          const data = (await upstream.json().catch(() => ({}))) as {
            status?: number;
            delivery_status?: string;
            message?: string;
          };

          if (upstream.ok && data.delivery_status) {
            const deliveryStatus = String(data.delivery_status).trim();
            let updatedDispatch: CourierDispatchRecord | null = null;

            store.mutate((draft) => {
              const target = draft.courierDispatches.find(
                (d) =>
                  d.consignmentId === cleanVal ||
                  d.orderNumber === cleanVal ||
                  d.trackingCode === cleanVal
              );
              if (target) {
                target.status = deliveryStatus;
                target.lastSyncedAt = nowIso;
                target.updatedAt = nowIso;
                if (deliveryStatus === 'delivered' || deliveryStatus === 'partial_delivered') {
                  target.settlementStatus = 'cleared';
                }
                target.statusHistory = target.statusHistory || [];
                target.statusHistory.unshift({
                  status: deliveryStatus,
                  note: `Synced live from SteadFast (${lookupBy}: ${cleanVal})`,
                  at: nowIso,
                });
                updatedDispatch = target;

                const mapped = mapSteadfastWebhookStatusToFulfillment(deliveryStatus);
                if (mapped && target.subOrderId) {
                  const sub = draft.subOrders.find((s) => s.id === target.subOrderId);
                  if (sub) {
                    sub.status = mapped;
                    sub.updatedAt = nowIso;
                  }
                }
              }
            });

            res.json({
              ok: true,
              mode: 'live',
              deliveryStatus,
              checkedAt: nowIso,
              dispatch: updatedDispatch,
            });
            return;
          }

          res.status(400).json({
            ok: false,
            error: data.message || `SteadFast returned HTTP ${upstream.status} for ${cleanVal}.`,
          });
          return;
        } catch {
          res.status(502).json({ error: 'Failed to reach SteadFast status lookup API.' });
          return;
        }
      }

      // Local lookup fallback when live SteadFast credentials aren't configured yet
      const matched = db.courierDispatches.find(
        (d) =>
          d.consignmentId.toLowerCase() === cleanVal.toLowerCase() ||
          d.orderNumber.toLowerCase() === cleanVal.toLowerCase() ||
          d.trackingCode.toLowerCase() === cleanVal.toLowerCase()
      );
      if (!matched) {
        res.status(404).json({
          error: `No local parcel matched "${cleanVal}". Connect SteadFast API keys in Settings to query remote Packzy records.`,
        });
        return;
      }

      store.mutate((draft) => {
        const target = draft.courierDispatches.find((d) => d.id === matched.id);
        if (target) {
          target.lastSyncedAt = nowIso;
        }
      });

      res.json({
        ok: true,
        mode: 'local',
        deliveryStatus: matched.status,
        checkedAt: nowIso,
        dispatch: { ...matched, lastSyncedAt: nowIso },
      });
    }
  );

  // ---------------------------------------------------------------------------
  // 5. Update Consignment Status / Settlement (Local Management + Order Sync)
  // ---------------------------------------------------------------------------
  router.patch(
    '/admin/couriers/dispatches/:dispatchId',
    requirePermission('logistics.manage'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const dispatchId = String(req.params.dispatchId || '').trim();
      const { status, settlementStatus, note } = (req.body || {}) as {
        status?: string;
        settlementStatus?: 'pending' | 'cleared';
        note?: string;
      };

      const allowedStatuses = new Set([
        'pending',
        'in_review',
        'hold',
        'delivered_approval_pending',
        'partial_delivered_approval_pending',
        'cancelled_approval_pending',
        'delivered',
        'partial_delivered',
        'cancelled',
        'return_requested',
      ]);

      try {
        const updated = store.mutate((draft) => {
          const target = draft.courierDispatches.find((d) => d.id === dispatchId);
          if (!target) throw new Error('Consignment not found');
          const nowIso = new Date().toISOString();

          if (status && allowedStatuses.has(status)) {
            target.status = status;
            target.statusHistory = target.statusHistory || [];
            target.statusHistory.unshift({
              status,
              note: note?.trim() || `Status updated to ${status.replace(/_/g, ' ')}`,
              at: nowIso,
            });
            const mapped = mapSteadfastWebhookStatusToFulfillment(status);
            if (mapped && target.subOrderId) {
              const sub = draft.subOrders.find((s) => s.id === target.subOrderId);
              if (sub) {
                sub.status = mapped;
                sub.updatedAt = nowIso;
              }
            }
          }
          if (settlementStatus === 'pending' || settlementStatus === 'cleared') {
            target.settlementStatus = settlementStatus;
          }
          if (typeof note === 'string' && !status) {
            target.note = note.trim().slice(0, 240);
          }
          target.updatedAt = nowIso;
          return target;
        });

        res.json({ dispatch: updated });
      } catch (err) {
        res.status(404).json({ error: err instanceof Error ? err.message : 'Update failed' });
      }
    }
  );

  // ---------------------------------------------------------------------------
  // 6. SteadFast Return Requests API (POST /create_return_request & GET /get_return_requests)
  // ---------------------------------------------------------------------------
  router.post(
    '/admin/couriers/:id/return-requests',
    requirePermission('logistics.manage'),
    async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const courierId = String(req.params.id || '').trim();
      const db = store.snapshot();
      const courier = db.couriers.find((c) => c.id === courierId);
      if (!courier) {
        res.status(404).json({ error: 'Courier not found.' });
        return;
      }

      const { consignmentId, invoice, trackingCode, reason } = (req.body || {}) as {
        consignmentId?: string;
        invoice?: string;
        trackingCode?: string;
        reason?: string;
      };
      const cid = (consignmentId || '').trim();
      const inv = (invoice || '').trim();
      const trk = (trackingCode || '').trim();
      if (!cid && !inv && !trk) {
        res.status(400).json({
          error: 'Provide at least one identifier: Consignment ID, Invoice, or Tracking Code.',
        });
        return;
      }

      const auth = getEffectiveSteadfastAuth(courier);
      const nowIso = new Date().toISOString();
      let mode: 'live' | 'sandbox' = 'sandbox';
      let remoteId: string | undefined;

      if (auth.canCallLive && courier.enabled && auth.baseUrl) {
        try {
          const payload: Record<string, string> = {};
          if (cid) payload.consignment_id = cid;
          else if (inv) payload.invoice = inv;
          else payload.tracking_code = trk;
          if (reason?.trim()) payload.reason = reason.trim().slice(0, 240);

          const upstream = await safeOutboundFetch(
            `${auth.baseUrl}/create_return_request`,
            {
              method: 'POST',
              headers: {
                'Api-Key': auth.apiKey,
                'Secret-Key': auth.secretKey,
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
              body: JSON.stringify(payload),
            },
            { timeoutMs: 10000 }
          );
          const data = (await upstream.json().catch(() => ({}))) as {
            id?: number | string;
            message?: string;
          };
          if (upstream.ok) {
            mode = 'live';
            if (data.id !== undefined) remoteId = String(data.id);
          } else {
            res.status(400).json({
              error: data.message || `SteadFast return request API returned HTTP ${upstream.status}.`,
            });
            return;
          }
        } catch {
          res.status(502).json({ error: 'Failed to reach SteadFast return request API.' });
          return;
        }
      }

      const matchedDispatch = db.courierDispatches.find(
        (d) =>
          (cid && d.consignmentId === cid) ||
          (inv && d.orderNumber === inv) ||
          (trk && d.trackingCode === trk)
      );

      const record: CourierReturnRequestRecord = {
        id: `crr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        courierId: courier.id,
        courierName: courier.name,
        consignmentId: cid || matchedDispatch?.consignmentId || '',
        invoice: inv || matchedDispatch?.orderNumber || '',
        trackingCode: trk || matchedDispatch?.trackingCode || '',
        reason: (reason || '').trim().slice(0, 240) || 'Customer requested parcel return',
        status: 'pending',
        mode,
        remoteId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      store.mutate((draft) => {
        draft.courierReturnRequests.unshift(record);
        if (matchedDispatch) {
          const target = draft.courierDispatches.find((d) => d.id === matchedDispatch.id);
          if (target) {
            target.status = 'return_requested';
            target.updatedAt = nowIso;
            target.statusHistory = target.statusHistory || [];
            target.statusHistory.unshift({
              status: 'return_requested',
              note: `Return requested: ${record.reason}`,
              at: nowIso,
            });
          }
        }
      });

      res.status(201).json({ returnRequest: record, mode });
    }
  );

  router.post(
    '/admin/couriers/:id/return-requests/sync',
    requirePermission('logistics.manage'),
    async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const courierId = String(req.params.id || '').trim();
      const courier = store.snapshot().couriers.find((c) => c.id === courierId);
      if (!courier) {
        res.status(404).json({ error: 'Courier not found.' });
        return;
      }

      const auth = getEffectiveSteadfastAuth(courier);
      if (!auth.canCallLive || !auth.baseUrl) {
        res.json({
          mode: 'local',
          returnRequests: store.snapshot().courierReturnRequests,
          message: 'Connect SteadFast API keys in Settings to sync remote return requests.',
        });
        return;
      }

      try {
        const upstream = await safeOutboundFetch(
          `${auth.baseUrl}/get_return_requests`,
          {
            method: 'GET',
            headers: {
              'Api-Key': auth.apiKey,
              'Secret-Key': auth.secretKey,
              Accept: 'application/json',
            },
          },
          { timeoutMs: 10000 }
        );
        const data = (await upstream.json().catch(() => [])) as Array<{
          id?: string | number;
          consignment_id?: string | number;
          reason?: string;
          status?: string;
          created_at?: string;
          updated_at?: string;
        }>;
        if (!upstream.ok || !Array.isArray(data)) {
          res.status(400).json({ error: `SteadFast returned HTTP ${upstream.status}.` });
          return;
        }

        const nowIso = new Date().toISOString();
        const synced = store.mutate((draft) => {
          for (const item of data) {
            const remoteId = item.id !== undefined ? String(item.id) : '';
            const cid = item.consignment_id !== undefined ? String(item.consignment_id) : '';
            const existing = draft.courierReturnRequests.find(
              (r) => (remoteId && r.remoteId === remoteId) || (cid && r.consignmentId === cid)
            );
            const normalizedStatus = (
              ['pending', 'approved', 'processing', 'completed', 'cancelled'].includes(
                String(item.status || '').toLowerCase()
              )
                ? String(item.status).toLowerCase()
                : 'pending'
            ) as CourierReturnRequestRecord['status'];

            if (existing) {
              existing.status = normalizedStatus;
              existing.updatedAt = item.updated_at || nowIso;
            } else {
              draft.courierReturnRequests.unshift({
                id: `crr-live-${remoteId || Date.now().toString(36)}`,
                courierId: courier.id,
                courierName: courier.name,
                consignmentId: cid,
                invoice: '',
                trackingCode: '',
                reason: String(item.reason || 'Synced from SteadFast'),
                status: normalizedStatus,
                mode: 'live',
                remoteId,
                createdAt: item.created_at || nowIso,
                updatedAt: item.updated_at || nowIso,
              });
            }
          }
          return draft.courierReturnRequests;
        });

        res.json({
          mode: 'live',
          returnRequests: synced,
          message: `Synced ${data.length} return request(s) from SteadFast.`,
        });
      } catch {
        res.status(502).json({ error: 'Failed to reach SteadFast return requests API.' });
      }
    }
  );

  // ---------------------------------------------------------------------------
  // 7. SteadFast Payments / Payout Reconciliation (GET /payments)
  // ---------------------------------------------------------------------------
  router.post(
    '/admin/couriers/:id/payments/sync',
    requirePermission('logistics.manage'),
    async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const courierId = String(req.params.id || '').trim();
      const db = store.snapshot();
      const courier = db.couriers.find((c) => c.id === courierId);
      if (!courier) {
        res.status(404).json({ error: 'Courier not found.' });
        return;
      }

      const auth = getEffectiveSteadfastAuth(courier);
      if (!auth.canCallLive || !auth.baseUrl) {
        const localPayments = computeLocalPaymentReconciliation(db.courierDispatches);
        res.json({
          mode: 'local',
          payments: localPayments,
          message:
            'Showing local COD settlement summary. Add SteadFast API keys in Settings to pull live Packzy payout statements.',
        });
        return;
      }

      try {
        const upstream = await safeOutboundFetch(
          `${auth.baseUrl}/payments`,
          {
            method: 'GET',
            headers: {
              'Api-Key': auth.apiKey,
              'Secret-Key': auth.secretKey,
              Accept: 'application/json',
            },
          },
          { timeoutMs: 10000 }
        );
        const raw = (await upstream.json().catch(() => ({}))) as
          | Array<Record<string, unknown>>
          | { data?: Array<Record<string, unknown>> };
        const rows = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : null;
        if (!upstream.ok || !rows) {
          res.status(400).json({ error: `SteadFast payments API returned HTTP ${upstream.status}.` });
          return;
        }

        const nowIso = new Date().toISOString();
        const mapped: CourierPaymentRecord[] = rows.slice(0, 50).map((row, idx) => ({
          id: `pay-live-${String(row.payment_id ?? row.id ?? idx)}`,
          courierId: courier.id,
          courierName: courier.name,
          paymentRef: String(row.payment_id ?? row.invoice ?? `STF-PAY-${idx + 1}`),
          amountBdt: Number(row.amount ?? row.total_payable ?? 0),
          codCollectedTotalBdt: Number(row.cod_amount ?? row.amount ?? 0),
          deliveryChargeTotalBdt: Number(row.delivery_charge ?? 0),
          parcelCount: Number(row.total_consignments ?? row.parcel_count ?? 1),
          method: String(row.payment_method ?? 'Bank / Mobile Wallet'),
          status: String(row.status || '').toLowerCase() === 'paid' ? 'paid' : 'processing',
          paidAt: typeof row.paid_at === 'string' ? row.paid_at : null,
          createdAt: typeof row.created_at === 'string' ? row.created_at : nowIso,
        }));

        store.mutate((draft) => {
          draft.courierPayments = mapped;
        });

        res.json({
          mode: 'live',
          payments: mapped,
          message: `Synced ${mapped.length} payment statement(s) from SteadFast.`,
        });
      } catch {
        res.status(502).json({ error: 'Failed to reach SteadFast payments API.' });
      }
    }
  );

  // ---------------------------------------------------------------------------
  // 8. SteadFast Police Stations / Coverage Zones (GET /get_policestations)
  // ---------------------------------------------------------------------------
  router.get(
    '/admin/couriers/:id/police-stations',
    requirePermission('logistics.manage'),
    async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const courierId = String(req.params.id || '').trim();
      const courier = store.snapshot().couriers.find((c) => c.id === courierId);
      if (!courier) {
        res.status(404).json({ error: 'Courier not found.' });
        return;
      }

      const auth = getEffectiveSteadfastAuth(courier);
      if (auth.canCallLive && auth.baseUrl) {
        try {
          const upstream = await safeOutboundFetch(
            `${auth.baseUrl}/get_policestations`,
            {
              method: 'GET',
              headers: {
                'Api-Key': auth.apiKey,
                'Secret-Key': auth.secretKey,
                Accept: 'application/json',
              },
            },
            { timeoutMs: 10000 }
          );
          const raw = (await upstream.json().catch(() => [])) as
            | Array<Record<string, unknown>>
            | { data?: Array<Record<string, unknown>> };
          const list = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : null;
          if (upstream.ok && list && list.length > 0) {
            const stations: CourierPoliceStationRecord[] = list.map((item, idx) => ({
              id: `ps-live-${String(item.id ?? idx)}`,
              district: String(item.district_name ?? item.district ?? 'Bangladesh'),
              division: String(item.division_name ?? item.division ?? 'Nationwide'),
              thana: String(item.name ?? item.thana ?? item.police_station ?? `Zone ${idx + 1}`),
              hubCode: String(item.code ?? `STF-${String(item.id ?? idx + 1)}`),
              homeDelivery: true,
              codAvailable: true,
            }));
            res.json({ mode: 'live', stations });
            return;
          }
        } catch {
          // Graceful fallback to built-in BD directory
        }
      }

      res.json({
        mode: 'directory',
        stations: buildDefaultBangladeshPoliceStations(),
      });
    }
  );

  // ---------------------------------------------------------------------------
  // 9. Merchant Pickup Requests (Create & Status Update)
  // ---------------------------------------------------------------------------
  router.post(
    '/admin/couriers/:id/pickup-requests',
    requirePermission('logistics.manage'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const courierId = String(req.params.id || '').trim();
      const db = store.snapshot();
      const courier = db.couriers.find((c) => c.id === courierId);
      if (!courier) {
        res.status(404).json({ error: 'Courier not found.' });
        return;
      }

      const body = (req.body || {}) as {
        pickupAddress?: string;
        contactName?: string;
        contactPhone?: string;
        estimatedParcels?: number;
        preferredSlot?: string;
        note?: string;
      };

      const pickupAddress = (
        body.pickupAddress || db.courierInvoiceSettings.businessAddress || ''
      ).trim();
      const contactName = (
        body.contactName || db.courierInvoiceSettings.businessName || ''
      ).trim();
      const contactPhone = normalizeSteadfastPhone(
        body.contactPhone || db.courierInvoiceSettings.businessNumber || ''
      );
      const estimatedParcels = Math.max(1, Math.min(2000, Math.floor(Number(body.estimatedParcels || 1))));

      if (pickupAddress.length < 5) {
        res.status(400).json({ error: 'Pickup address is required.' });
        return;
      }
      if (!/^01[3-9]\d{8}$/.test(contactPhone)) {
        res.status(400).json({ error: 'Contact phone must be a valid 11-digit BD number.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const pickup: CourierPickupRequestRecord = {
        id: `pku-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        courierId: courier.id,
        courierName: courier.name,
        pickupAddress: pickupAddress.slice(0, 250),
        contactName: contactName.slice(0, 80) || 'Store Admin',
        contactPhone,
        estimatedParcels,
        preferredSlot: (body.preferredSlot || 'Today · 3:00 PM – 6:00 PM').trim().slice(0, 80),
        note: (body.note || '').trim().slice(0, 240),
        status: 'scheduled',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      store.mutate((draft) => {
        draft.courierPickupRequests.unshift(pickup);
      });

      res.status(201).json({ pickupRequest: pickup });
    }
  );

  router.patch(
    '/admin/couriers/pickup-requests/:pickupId',
    requirePermission('logistics.manage'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const pickupId = String(req.params.pickupId || '').trim();
      const { status } = (req.body || {}) as { status?: 'scheduled' | 'picked_up' | 'cancelled' };
      if (!status || !['scheduled', 'picked_up', 'cancelled'].includes(status)) {
        res.status(400).json({ error: 'Invalid pickup request status.' });
        return;
      }

      try {
        const updated = store.mutate((draft) => {
          const target = draft.courierPickupRequests.find((p) => p.id === pickupId);
          if (!target) throw new Error('Pickup request not found');
          target.status = status;
          target.updatedAt = new Date().toISOString();
          return target;
        });
        res.json({ pickupRequest: updated });
      } catch (err) {
        res.status(404).json({ error: err instanceof Error ? err.message : 'Update failed' });
      }
    }
  );
}
