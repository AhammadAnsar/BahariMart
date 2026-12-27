import crypto from 'node:crypto';
import type { PaymentMethod } from '../../src/shared/commerce';
import { safeOutboundFetch } from '../security/ssrf';
import { timingSafeStringEqual } from '../security/crypto';

export type OnlinePaymentGateway = 'SSLCOMMERZ' | 'BKASH' | 'NAGAD';

export interface PaymentSessionInitInput {
  orderId: string;
  orderNumber: string;
  amountBdt: number;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  customerAddress: string;
  customerDivision: string;
  method: PaymentMethod;
  sandboxMode: boolean;
  appBaseUrl: string;
}

export interface PaymentSessionInitResult {
  gatewayRef: string;
  gatewayPaymentId?: string;
  status: 'PENDING_COD' | 'PAYMENT_PENDING';
  redirectUrl?: string;
  instruction: string;
}

export interface PaymentVerificationResult {
  verified: boolean;
  gateway: OnlinePaymentGateway;
  orderNumber: string;
  verifiedTrxId?: string;
  verifiedAmountBdt?: number;
  currency?: string;
  bankTranId?: string;
  rawResponse?: Record<string, unknown>;
  error?: string;
}

export interface PaymentRefundResult {
  ok: boolean;
  refundRefId?: string;
  error?: string;
}

// In-memory cached bKash ID token (valid 3600s, refreshed at 50 min per official bKash docs)
let bkashCachedToken: { token: string; expiresAtMs: number; sandbox: boolean } | null = null;

export function isPaymentGatewayConfigured(method: PaymentMethod): boolean {
  if (method === 'COD') return true;
  if (method === 'SSLCOMMERZ') {
    return Boolean(
      process.env.SSLCOMMERZ_STORE_ID?.trim() && process.env.SSLCOMMERZ_STORE_PASSWD?.trim()
    );
  }
  if (method === 'BKASH') {
    return Boolean(
      process.env.BKASH_APP_KEY?.trim() &&
        process.env.BKASH_APP_SECRET?.trim() &&
        process.env.BKASH_USERNAME?.trim() &&
        process.env.BKASH_PASSWORD?.trim()
    );
  }
  if (method === 'NAGAD') {
    return Boolean(
      process.env.NAGAD_MERCHANT_ID?.trim() &&
        process.env.NAGAD_MERCHANT_PRIVATE_KEY?.trim() &&
        process.env.NAGAD_PG_PUBLIC_KEY?.trim()
    );
  }
  return false;
}

// ===================== SSLCOMMERZ OFFICIAL API =====================
// Docs: https://developer.sslcommerz.com/doc/v4/

function getSslCommerzBaseUrl(sandboxMode: boolean): string {
  return sandboxMode ? 'https://sandbox.sslcommerz.com' : 'https://securepay.sslcommerz.com';
}

/**
 * Verifies SSLCommerz IPN MD5 `verify_sign` against `verify_key` fields + md5(store_passwd).
 */
export function verifySslCommerzIpnSignature(
  payload: Record<string, string>,
  storePasswd: string
): boolean {
  const verifySign = (payload.verify_sign || '').trim().toLowerCase();
  const verifyKeyRaw = (payload.verify_key || '').trim();
  if (!verifySign || !verifyKeyRaw) return false;

  const keys = verifyKeyRaw
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
  if (keys.length === 0) return false;

  const passwdHash = crypto.createHash('md5').update(storePasswd, 'utf8').digest('hex');
  const map: Record<string, string> = { store_passwd: passwdHash };
  for (const key of keys) {
    map[key] = payload[key] ?? '';
  }

  const sortedKeys = Object.keys(map).sort();
  const hashInput = sortedKeys.map((k) => `${k}=${map[k]}`).join('&');
  const expected = crypto.createHash('md5').update(hashInput, 'utf8').digest('hex');
  return timingSafeStringEqual(expected, verifySign);
}

async function initiateSslCommerzSession(
  input: PaymentSessionInitInput
): Promise<PaymentSessionInitResult> {
  const storeId = process.env.SSLCOMMERZ_STORE_ID?.trim() || '';
  const storePasswd = process.env.SSLCOMMERZ_STORE_PASSWD?.trim() || '';
  if (!storeId || !storePasswd) {
    throw new Error('SSLCommerz merchant credentials are not configured on the server.');
  }

  const baseUrl = getSslCommerzBaseUrl(input.sandboxMode);
  const apiBase = input.appBaseUrl.replace(/\/+$/, '');
  const form = new URLSearchParams({
    store_id: storeId,
    store_passwd: storePasswd,
    total_amount: input.amountBdt.toFixed(2),
    currency: 'BDT',
    tran_id: input.orderNumber,
    success_url: `${apiBase}/api/v1/payments/sslcommerz/success`,
    fail_url: `${apiBase}/api/v1/payments/sslcommerz/fail`,
    cancel_url: `${apiBase}/api/v1/payments/sslcommerz/cancel`,
    ipn_url: `${apiBase}/api/v1/payments/sslcommerz/ipn`,
    shipping_method: 'Courier',
    product_name: `BahariMart Order ${input.orderNumber}`,
    product_category: 'Marketplace',
    product_profile: 'general',
    cus_name: input.customerName,
    cus_email: input.customerEmail || 'orders@baharimart.com',
    cus_add1: input.customerAddress,
    cus_city: input.customerDivision,
    cus_country: 'Bangladesh',
    cus_phone: input.customerPhone,
    ship_name: input.customerName,
    ship_add1: input.customerAddress,
    ship_city: input.customerDivision,
    ship_postcode: '1000',
    ship_country: 'Bangladesh',
  });

  const resp = await safeOutboundFetch(
    `${baseUrl}/gwprocess/v4/api.php`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    },
    {
      allowedHosts: ['sandbox.sslcommerz.com', 'securepay.sslcommerz.com'],
      timeoutMs: 15000,
    }
  );

  const json = (await resp.json()) as {
    status?: string;
    GatewayPageURL?: string;
    sessionkey?: string;
    failedreason?: string;
  };
  if (!resp.ok || json.status !== 'SUCCESS' || !json.GatewayPageURL) {
    throw new Error(json.failedreason || 'SSLCommerz session initialization failed.');
  }

  return {
    gatewayRef: json.sessionkey || `SSLCZ-${input.orderNumber}`,
    gatewayPaymentId: json.sessionkey || input.orderNumber,
    status: 'PAYMENT_PENDING',
    redirectUrl: json.GatewayPageURL,
    instruction: 'Complete payment on the official SSLCommerz checkout page.',
  };
}

export async function verifySslCommerzTransaction(input: {
  valId: string;
  expectedOrderNumber: string;
  expectedAmountBdt: number;
  sandboxMode: boolean;
  ipnPayload?: Record<string, string>;
}): Promise<PaymentVerificationResult> {
  const storeId = process.env.SSLCOMMERZ_STORE_ID?.trim() || '';
  const storePasswd = process.env.SSLCOMMERZ_STORE_PASSWD?.trim() || '';
  if (!storeId || !storePasswd) {
    return {
      verified: false,
      gateway: 'SSLCOMMERZ',
      orderNumber: input.expectedOrderNumber,
      error: 'SSLCommerz credentials not configured.',
    };
  }

  // If IPN payload carries verify_sign, verify cryptographic signature first
  if (input.ipnPayload && input.ipnPayload.verify_sign) {
    if (!verifySslCommerzIpnSignature(input.ipnPayload, storePasswd)) {
      return {
        verified: false,
        gateway: 'SSLCOMMERZ',
        orderNumber: input.expectedOrderNumber,
        error: 'SSLCommerz IPN signature verification failed.',
      };
    }
  }

  const baseUrl = getSslCommerzBaseUrl(input.sandboxMode);
  const qs = new URLSearchParams({
    val_id: input.valId,
    store_id: storeId,
    store_passwd: storePasswd,
    v: '1',
    format: 'json',
  });

  const resp = await safeOutboundFetch(
    `${baseUrl}/validator/api/validationserverAPI.php?${qs.toString()}`,
    { method: 'GET' },
    {
      allowedHosts: ['sandbox.sslcommerz.com', 'securepay.sslcommerz.com'],
      timeoutMs: 15000,
    }
  );
  if (!resp.ok) {
    return {
      verified: false,
      gateway: 'SSLCOMMERZ',
      orderNumber: input.expectedOrderNumber,
      error: `SSLCommerz validator returned HTTP ${resp.status}.`,
    };
  }

  const data = (await resp.json()) as Record<string, unknown>;
  const status = String(data.status || '').toUpperCase();
  const tranId = String(data.tran_id || '');
  const currency = String(data.currency_type || data.currency || '').toUpperCase();
  const amount = Number(data.currency_amount ?? data.amount ?? NaN);
  const bankTranId = String(data.bank_tran_id || data.val_id || '');

  if (status !== 'VALID' && status !== 'VALIDATED') {
    return {
      verified: false,
      gateway: 'SSLCOMMERZ',
      orderNumber: input.expectedOrderNumber,
      rawResponse: data,
      error: `SSLCommerz transaction status is "${status}".`,
    };
  }
  if (tranId !== input.expectedOrderNumber) {
    return {
      verified: false,
      gateway: 'SSLCOMMERZ',
      orderNumber: input.expectedOrderNumber,
      rawResponse: data,
      error: 'Order number mismatch in SSLCommerz validation response.',
    };
  }
  if (currency !== 'BDT' || !Number.isFinite(amount) || Math.abs(amount - input.expectedAmountBdt) > 0.01) {
    return {
      verified: false,
      gateway: 'SSLCOMMERZ',
      orderNumber: input.expectedOrderNumber,
      rawResponse: data,
      error: 'Amount or currency mismatch in SSLCommerz validation response.',
    };
  }

  return {
    verified: true,
    gateway: 'SSLCOMMERZ',
    orderNumber: tranId,
    verifiedTrxId: bankTranId || input.valId,
    verifiedAmountBdt: amount,
    currency,
    bankTranId,
    rawResponse: data,
  };
}

// ===================== BKASH TOKENIZED CHECKOUT OFFICIAL API =====================
// Docs: v1.2.0-beta Grant Token -> Create Payment -> Execute Payment -> Query Payment

function getBkashBaseUrl(sandboxMode: boolean): string {
  return sandboxMode
    ? 'https://tokenized.sandbox.bka.sh/v1.2.0-beta'
    : 'https://tokenized.pay.bka.sh/v1.2.0-beta';
}

async function getBkashIdToken(sandboxMode: boolean): Promise<string> {
  if (
    bkashCachedToken &&
    bkashCachedToken.sandbox === sandboxMode &&
    bkashCachedToken.expiresAtMs > Date.now()
  ) {
    return bkashCachedToken.token;
  }

  const appKey = process.env.BKASH_APP_KEY?.trim() || '';
  const appSecret = process.env.BKASH_APP_SECRET?.trim() || '';
  const username = process.env.BKASH_USERNAME?.trim() || '';
  const password = process.env.BKASH_PASSWORD?.trim() || '';
  if (!appKey || !appSecret || !username || !password) {
    throw new Error('bKash Tokenized Checkout credentials are not configured on the server.');
  }

  const baseUrl = getBkashBaseUrl(sandboxMode);
  const resp = await safeOutboundFetch(
    `${baseUrl}/tokenized/checkout/token/grant`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        username,
        password,
      },
      body: JSON.stringify({ app_key: appKey, app_secret: appSecret }),
    },
    {
      allowedHosts: ['tokenized.sandbox.bka.sh', 'tokenized.pay.bka.sh'],
      timeoutMs: 30000,
    }
  );
  const data = (await resp.json()) as { id_token?: string; statusMessage?: string };
  if (!resp.ok || !data.id_token) {
    throw new Error(data.statusMessage || 'bKash token grant failed.');
  }
  bkashCachedToken = {
    token: data.id_token,
    expiresAtMs: Date.now() + 50 * 60 * 1000,
    sandbox: sandboxMode,
  };
  return data.id_token;
}

async function initiateBkashSession(
  input: PaymentSessionInitInput
): Promise<PaymentSessionInitResult> {
  const idToken = await getBkashIdToken(input.sandboxMode);
  const appKey = process.env.BKASH_APP_KEY!.trim();
  const baseUrl = getBkashBaseUrl(input.sandboxMode);
  const apiBase = input.appBaseUrl.replace(/\/+$/, '');

  const resp = await safeOutboundFetch(
    `${baseUrl}/tokenized/checkout/create`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        authorization: idToken,
        'x-app-key': appKey,
      },
      body: JSON.stringify({
        mode: '0011',
        payerReference: input.customerPhone,
        callbackURL: `${apiBase}/api/v1/payments/bkash/callback`,
        amount: input.amountBdt.toFixed(2),
        currency: 'BDT',
        intent: 'sale',
        merchantInvoiceNumber: input.orderNumber,
      }),
    },
    {
      allowedHosts: ['tokenized.sandbox.bka.sh', 'tokenized.pay.bka.sh'],
      timeoutMs: 30000,
    }
  );

  const data = (await resp.json()) as {
    paymentID?: string;
    bkashURL?: string;
    statusMessage?: string;
  };
  if (!resp.ok || !data.paymentID || !data.bkashURL) {
    throw new Error(data.statusMessage || 'bKash payment creation failed.');
  }

  return {
    gatewayRef: data.paymentID,
    gatewayPaymentId: data.paymentID,
    status: 'PAYMENT_PENDING',
    redirectUrl: data.bkashURL,
    instruction: 'Complete OTP and PIN verification on the official bKash checkout page.',
  };
}

export async function executeAndVerifyBkashPayment(input: {
  paymentId: string;
  expectedOrderNumber: string;
  expectedAmountBdt: number;
  sandboxMode: boolean;
}): Promise<PaymentVerificationResult> {
  const appKey = process.env.BKASH_APP_KEY?.trim() || '';
  if (!appKey) {
    return {
      verified: false,
      gateway: 'BKASH',
      orderNumber: input.expectedOrderNumber,
      error: 'bKash credentials not configured.',
    };
  }

  const idToken = await getBkashIdToken(input.sandboxMode);
  const baseUrl = getBkashBaseUrl(input.sandboxMode);
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    authorization: idToken,
    'x-app-key': appKey,
  };

  let data: Record<string, unknown> = {};
  try {
    const execResp = await safeOutboundFetch(
      `${baseUrl}/tokenized/checkout/execute`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ paymentID: input.paymentId }),
      },
      {
        allowedHosts: ['tokenized.sandbox.bka.sh', 'tokenized.pay.bka.sh'],
        timeoutMs: 30000,
      }
    );
    data = (await execResp.json()) as Record<string, unknown>;
  } catch {
    // Per bKash spec, query payment status on execute timeout/network drop
    const queryResp = await safeOutboundFetch(
      `${baseUrl}/tokenized/checkout/payment/query`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ paymentID: input.paymentId }),
      },
      {
        allowedHosts: ['tokenized.sandbox.bka.sh', 'tokenized.pay.bka.sh'],
        timeoutMs: 30000,
      }
    );
    data = (await queryResp.json()) as Record<string, unknown>;
  }

  const txStatus = String(data.transactionStatus || '');
  const trxID = String(data.trxID || '');
  const invoice = String(data.merchantInvoiceNumber || '');
  const currency = String(data.currency || '').toUpperCase();
  const amount = Number(data.amount ?? NaN);

  if (txStatus !== 'Completed' || !trxID) {
    return {
      verified: false,
      gateway: 'BKASH',
      orderNumber: input.expectedOrderNumber,
      rawResponse: data,
      error: `bKash transaction not completed (status=${txStatus || 'unknown'}).`,
    };
  }
  if (invoice !== input.expectedOrderNumber) {
    return {
      verified: false,
      gateway: 'BKASH',
      orderNumber: input.expectedOrderNumber,
      rawResponse: data,
      error: 'bKash merchantInvoiceNumber mismatch.',
    };
  }
  if (currency !== 'BDT' || !Number.isFinite(amount) || Math.abs(amount - input.expectedAmountBdt) > 0.01) {
    return {
      verified: false,
      gateway: 'BKASH',
      orderNumber: input.expectedOrderNumber,
      rawResponse: data,
      error: 'bKash amount or currency mismatch.',
    };
  }

  return {
    verified: true,
    gateway: 'BKASH',
    orderNumber: invoice,
    verifiedTrxId: trxID,
    verifiedAmountBdt: amount,
    currency,
    rawResponse: data,
  };
}

// ===================== NAGAD MERCHANT CHECKOUT OFFICIAL API =====================

function getNagadBaseUrl(sandboxMode: boolean): string {
  return sandboxMode
    ? 'https://sandbox.mynagad.com:10080/remote-payment-gateway-1.0'
    : 'https://api.mynagad.com/remote-payment-gateway-1.0';
}

function nagadEncryptWithPublicKey(payload: Record<string, unknown>, pgPublicKeyPem: string): string {
  const buf = Buffer.from(JSON.stringify(payload), 'utf8');
  return crypto
    .publicEncrypt(
      { key: pgPublicKeyPem, padding: crypto.constants.RSA_PKCS1_PADDING },
      buf
    )
    .toString('base64');
}

function nagadSignWithPrivateKey(payload: Record<string, unknown>, privateKeyPem: string): string {
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(JSON.stringify(payload), 'utf8');
  return signer.sign(privateKeyPem, 'base64');
}

async function initiateNagadSession(
  input: PaymentSessionInitInput
): Promise<PaymentSessionInitResult> {
  const merchantId = process.env.NAGAD_MERCHANT_ID?.trim() || '';
  const privateKey = (process.env.NAGAD_MERCHANT_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();
  const pgPublicKey = (process.env.NAGAD_PG_PUBLIC_KEY || '').replace(/\\n/g, '\n').trim();
  if (!merchantId || !privateKey || !pgPublicKey) {
    throw new Error('Nagad merchant cryptographic keys are not configured on the server.');
  }

  const baseUrl = getNagadBaseUrl(input.sandboxMode);
  const now = new Date();
  const dateTime = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(
    now.getUTCDate()
  ).padStart(2, '0')}${String(now.getUTCHours()).padStart(2, '0')}${String(
    now.getUTCMinutes()
  ).padStart(2, '0')}${String(now.getUTCSeconds()).padStart(2, '0')}`;
  const challenge = crypto.randomBytes(20).toString('hex');
  const sensitiveDataObj = {
    merchantId,
    datetime: dateTime,
    orderId: input.orderNumber.replace(/[^A-Za-z0-9]/g, '').slice(0, 20),
    challenge,
  };

  const initResp = await safeOutboundFetch(
    `${baseUrl}/api/dfs/check-out/initialize/${encodeURIComponent(merchantId)}/${encodeURIComponent(
      sensitiveDataObj.orderId
    )}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-KM-Api-Version': 'v-0.2.0',
        'X-KM-IP-V4': process.env.SERVER_PUBLIC_IP || '127.0.0.1',
        'X-KM-Client-Type': 'PC_WEB',
      },
      body: JSON.stringify({
        dateTime,
        sensitiveData: nagadEncryptWithPublicKey(sensitiveDataObj, pgPublicKey),
        signature: nagadSignWithPrivateKey(sensitiveDataObj, privateKey),
      }),
    },
    {
      allowedHosts: ['sandbox.mynagad.com', 'api.mynagad.com'],
      timeoutMs: 15000,
    }
  );

  const initJson = (await initResp.json()) as {
    sensitiveData?: string;
    paymentReferenceId?: string;
    callBackUrl?: string;
    message?: string;
  };
  if (!initResp.ok || (!initJson.sensitiveData && !initJson.paymentReferenceId)) {
    throw new Error(initJson.message || 'Nagad checkout initialization failed.');
  }

  let paymentRefId = initJson.paymentReferenceId || '';
  let returnedChallenge = challenge;
  if (initJson.sensitiveData) {
    const decrypted = JSON.parse(
      crypto
        .privateDecrypt(
          { key: privateKey, padding: crypto.constants.RSA_PKCS1_PADDING },
          Buffer.from(initJson.sensitiveData, 'base64')
        )
        .toString('utf8')
    ) as { paymentReferenceId?: string; challenge?: string };
    paymentRefId = decrypted.paymentReferenceId || paymentRefId;
    returnedChallenge = decrypted.challenge || returnedChallenge;
  }

  const completeSensitive = {
    merchantId,
    orderId: sensitiveDataObj.orderId,
    currencyCode: '050',
    amount: input.amountBdt.toFixed(2),
    challenge: returnedChallenge,
  };
  const apiBase = input.appBaseUrl.replace(/\/+$/, '');
  const completeResp = await safeOutboundFetch(
    `${baseUrl}/api/dfs/check-out/complete/${encodeURIComponent(paymentRefId)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-KM-Api-Version': 'v-0.2.0',
        'X-KM-IP-V4': process.env.SERVER_PUBLIC_IP || '127.0.0.1',
        'X-KM-Client-Type': 'PC_WEB',
      },
      body: JSON.stringify({
        sensitiveData: nagadEncryptWithPublicKey(completeSensitive, pgPublicKey),
        signature: nagadSignWithPrivateKey(completeSensitive, privateKey),
        merchantCallbackURL: `${apiBase}/api/v1/payments/nagad/callback`,
      }),
    },
    {
      allowedHosts: ['sandbox.mynagad.com', 'api.mynagad.com'],
      timeoutMs: 15000,
    }
  );

  const completeJson = (await completeResp.json()) as {
    callBackUrl?: string;
    status?: string;
    message?: string;
  };
  if (!completeResp.ok || !completeJson.callBackUrl) {
    throw new Error(completeJson.message || 'Nagad checkout completion step failed.');
  }

  return {
    gatewayRef: paymentRefId,
    gatewayPaymentId: paymentRefId,
    status: 'PAYMENT_PENDING',
    redirectUrl: completeJson.callBackUrl,
    instruction: 'Complete payment authorization on the official Nagad checkout page.',
  };
}

export async function verifyNagadPayment(input: {
  paymentRefId: string;
  expectedOrderNumber: string;
  expectedAmountBdt: number;
  sandboxMode: boolean;
}): Promise<PaymentVerificationResult> {
  const baseUrl = getNagadBaseUrl(input.sandboxMode);
  const resp = await safeOutboundFetch(
    `${baseUrl}/api/dfs/verify/payment/${encodeURIComponent(input.paymentRefId)}`,
    {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-KM-IP-V4': process.env.SERVER_PUBLIC_IP || '127.0.0.1',
        'X-KM-Client-Type': 'PC_WEB',
      },
    },
    {
      allowedHosts: ['sandbox.mynagad.com', 'api.mynagad.com'],
      timeoutMs: 15000,
    }
  );
  if (!resp.ok) {
    return {
      verified: false,
      gateway: 'NAGAD',
      orderNumber: input.expectedOrderNumber,
      error: `Nagad verify returned HTTP ${resp.status}.`,
    };
  }
  const data = (await resp.json()) as Record<string, unknown>;
  const status = String(data.status || '');
  const statusCode = String(data.statusCode || '');
  const amount = Number(data.amount ?? NaN);
  const issuerRef = String(data.issuerPaymentRefNo || data.paymentRefId || '');
  const returnedOrderId = String(data.orderId || '');
  const normalizedExpected = input.expectedOrderNumber.replace(/[^A-Za-z0-9]/g, '').slice(0, 20);

  if (status !== 'Success' || (statusCode !== '000' && statusCode !== '00_0000_000')) {
    return {
      verified: false,
      gateway: 'NAGAD',
      orderNumber: input.expectedOrderNumber,
      rawResponse: data,
      error: `Nagad verification returned status=${status} code=${statusCode}.`,
    };
  }
  if (returnedOrderId !== input.expectedOrderNumber && returnedOrderId !== normalizedExpected) {
    return {
      verified: false,
      gateway: 'NAGAD',
      orderNumber: input.expectedOrderNumber,
      rawResponse: data,
      error: 'Nagad orderId mismatch.',
    };
  }
  if (!Number.isFinite(amount) || Math.abs(amount - input.expectedAmountBdt) > 0.01) {
    return {
      verified: false,
      gateway: 'NAGAD',
      orderNumber: input.expectedOrderNumber,
      rawResponse: data,
      error: 'Nagad amount mismatch.',
    };
  }

  return {
    verified: true,
    gateway: 'NAGAD',
    orderNumber: input.expectedOrderNumber,
    verifiedTrxId: issuerRef || input.paymentRefId,
    verifiedAmountBdt: amount,
    currency: 'BDT',
    rawResponse: data,
  };
}

/**
 * Initiates a real payment flow. Never auto-approves online payments.
 * Unconfigured online gateways fail closed immediately.
 */
export async function initiateVerifiedPaymentSession(
  input: PaymentSessionInitInput
): Promise<PaymentSessionInitResult> {
  if (input.method === 'COD') {
    return {
      gatewayRef: `COD-${input.orderNumber}`,
      status: 'PENDING_COD',
      instruction: `Pay ৳${input.amountBdt.toLocaleString()} in cash upon parcel inspection.`,
    };
  }

  if (!isPaymentGatewayConfigured(input.method)) {
    throw new Error(
      `Online payment gateway "${input.method}" is disabled because merchant credentials are not configured on the server.`
    );
  }

  if (input.method === 'SSLCOMMERZ') {
    return initiateSslCommerzSession(input);
  }
  if (input.method === 'BKASH') {
    return initiateBkashSession(input);
  }
  if (input.method === 'NAGAD') {
    return initiateNagadSession(input);
  }

  throw new Error(`Unsupported payment gateway: ${input.method}`);
}
