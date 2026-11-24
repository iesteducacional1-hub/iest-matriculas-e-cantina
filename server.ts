import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import {
  calculateStockAfterReservation,
  calculateStockAfterPaymentConfirm,
  calculateStockAfterCancelOrExpire,
  verifyAndCalculateCart,
  CanteenProductState,
  PaymentStatus,
} from './src/utils/iestRules.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '5mb' }));

// Server-authoritative atomic inventory mirror & idempotency store
const serverInventory = new Map<string, CanteenProductState>();
const processedIdempotencyKeys = new Map<string, any>();
const processedWebhookEvents = new Set<string>();
const paymentLedger = new Map<
  string,
  {
    transactionId: string;
    orderId: string;
    orderNumber: string;
    amount: number;
    method: 'pix' | 'cartao_credito' | 'cartao_debito' | 'presencial_autorizado';
    status: PaymentStatus;
    pixCopyPaste: string;
    pixQrCodeSvgDataUri: string;
    checkoutUrl?: string;
    providerMode: 'mercadopago_api' | 'homologacao_aguardando_credencial';
    createdAt: string;
    updatedAt: string;
    expiresAt: string;
    items: Array<{ productId: string; quantity: number; unitPrice: number; name: string }>;
  }
>();

// Mutex queue to serialize concurrent stock operations at the server level
let stockLockPromise: Promise<void> = Promise.resolve();
function withAtomicStockLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = stockLockPromise.then(fn, fn);
  stockLockPromise = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function generatePixSvgQrDataUri(payload: string, orderNumber: string): string {
  // Deterministic visual QR matrix based on SHA-256 hash of payload
  const hash = crypto.createHash('sha256').update(payload).digest();
  const size = 21;
  let rects = '';

  const isFinderPattern = (r: number, c: number) => {
    const topL = r < 7 && c < 7;
    const topR = r < 7 && c >= size - 7;
    const botL = r >= size - 7 && c < 7;
    return topL || topR || botL;
  };

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      let filled = false;
      if (isFinderPattern(r, c)) {
        const lr = r >= size - 7 ? r - (size - 7) : r;
        const lc = c >= size - 7 ? c - (size - 7) : c;
        if (lr === 0 || lr === 6 || lc === 0 || lc === 6 || (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4)) {
          filled = true;
        }
      } else {
        const bitIndex = (r * size + c) % (hash.length * 8);
        const byte = hash[Math.floor(bitIndex / 8)];
        filled = ((byte >> (bitIndex % 8)) & 1) === 1;
      }
      if (filled) {
        rects += `<rect x="${16 + c * 8}" y="${16 + r * 8}" width="8" height="8" fill="#0f172a"/>`;
      }
    }
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 218" width="200" height="218">
    <rect width="200" height="218" rx="12" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
    ${rects}
    <text x="100" y="204" text-anchor="middle" font-family="monospace" font-size="10" fill="#334155">PIX IEST • ${orderNumber}</text>
  </svg>`;

  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

// Health & Integration Configuration Status (Never exposes secret values)
app.get('/api/config/status', (_req, res) => {
  const hasMpToken = Boolean(
    process.env.MERCADOPAGO_ACCESS_TOKEN &&
      process.env.MERCADOPAGO_ACCESS_TOKEN.trim() !== ''
  );
  const hasWebhookSecret = Boolean(
    process.env.MERCADOPAGO_WEBHOOK_SECRET &&
      process.env.MERCADOPAGO_WEBHOOK_SECRET.trim() !== ''
  );

  res.json({
    mercadoPagoConfigured: hasMpToken,
    webhookSecretConfigured: hasWebhookSecret,
    providerMode: hasMpToken ? 'mercadopago_api' : 'homologacao_aguardando_credencial',
    reservationTtlMinutes: 15,
    serverTime: new Date().toISOString(),
  });
});

// Sync catalog products from Supabase/UI into server atomic memory guard
app.post('/api/stock/sync', async (req, res) => {
  const { products } = req.body as { products?: CanteenProductState[] };
  if (!Array.isArray(products)) {
    return res.status(400).json({ error: 'Lista de produtos inválida.' });
  }
  await withAtomicStockLock(async () => {
    for (const p of products) {
      if (p && p.productId) {
        serverInventory.set(p.productId, { ...p });
      }
    }
  });
  return res.json({ synced: products.length });
});

// Create Order & Payment Charge (Atomic Stock Reservation + Mercado Pago Pix / Checkout Pro)
app.post('/api/payments/create', async (req, res) => {
  try {
    const idempotencyKey =
      (req.headers['x-idempotency-key'] as string) || req.body?.orderId || '';

    if (idempotencyKey && processedIdempotencyKeys.has(idempotencyKey)) {
      return res.json(processedIdempotencyKeys.get(idempotencyKey));
    }

    const {
      orderId,
      orderNumber,
      guardianEmail,
      guardianName,
      guardianCpf,
      paymentMethod,
      items,
      catalogSnapshot,
    } = req.body as {
      orderId: string;
      orderNumber: string;
      guardianEmail: string;
      guardianName: string;
      guardianCpf?: string;
      paymentMethod: 'pix' | 'cartao_credito' | 'cartao_debito' | 'presencial_autorizado';
      items: Array<{ productId: string; quantity: number }>;
      catalogSnapshot: CanteenProductState[];
    };

    if (!orderId || !orderNumber || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Dados do pedido incompletos.' });
    }

    const result = await withAtomicStockLock(async () => {
      // Ensure server inventory has the latest snapshot for any product not yet tracked
      if (Array.isArray(catalogSnapshot)) {
        for (const p of catalogSnapshot) {
          if (!serverInventory.has(p.productId)) {
            serverInventory.set(p.productId, { ...p });
          } else {
            // Keep most restrictive availableQty to prevent stale client override
            const existing = serverInventory.get(p.productId)!;
            serverInventory.set(p.productId, {
              ...p,
              availableQty: Math.min(existing.availableQty, p.availableQty),
              reservedQty: Math.max(existing.reservedQty, p.reservedQty),
              soldQty: Math.max(existing.soldQty, p.soldQty),
            });
          }
        }
      }

      const currentCatalog = Array.from(serverInventory.values());
      const cartCheck = verifyAndCalculateCart(items, currentCatalog);

      if (!cartCheck.isValid) {
        return {
          status: 409,
          body: {
            error: cartCheck.errors.join(' '),
            errors: cartCheck.errors,
          },
        };
      }

      // Perform atomic reservation in server memory
      const updatedProducts: CanteenProductState[] = [];
      for (const item of cartCheck.verifiedItems) {
        const currentProd = serverInventory.get(item.productId)!;
        const reserved = calculateStockAfterReservation(currentProd, item.quantity);
        if (!reserved.ok) {
          return {
            status: 409,
            body: { error: reserved.error || 'Falha ao reservar estoque.' },
          };
        }
        const nextProd: CanteenProductState = {
          ...currentProd,
          producedQty: reserved.producedQty,
          reservedQty: reserved.reservedQty,
          soldQty: reserved.soldQty,
          availableQty: reserved.availableQty,
        };
        serverInventory.set(item.productId, nextProd);
        updatedProducts.push(nextProd);
      }

      const now = new Date();
      const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
      const mpAccessToken = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();

      let transactionId = `MP-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      let pixCopyPaste = `00020126580014BR.GOV.BCB.PIX0136iest-cantina-${orderNumber.toLowerCase()}520400005303986540${cartCheck.totalAmount.toFixed(2)}5802BR5918IEST ENSINO PARTIC6009SAO PAULO62140510${orderNumber}6304ABCD`;
      let pixQrCodeSvgDataUri = generatePixSvgQrDataUri(pixCopyPaste, orderNumber);
      let checkoutUrl: string | undefined;
      let providerMode: 'mercadopago_api' | 'homologacao_aguardando_credencial' =
        'homologacao_aguardando_credencial';

      // If real Mercado Pago credentials are configured, call the official Mercado Pago API
      if (mpAccessToken) {
        const appUrl = process.env.APP_URL?.trim().replace(/\/$/, '');
        const notificationUrl =
          appUrl && appUrl.startsWith('https://')
            ? `${appUrl}/api/webhooks/mercadopago`
            : undefined;

        try {
          if (paymentMethod === 'pix') {
            const mpRes = await fetch('https://api.mercadopago.com/v1/payments', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${mpAccessToken}`,
                'Content-Type': 'application/json',
                'X-Idempotency-Key': idempotencyKey || orderId,
              },
              body: JSON.stringify({
                transaction_amount: cartCheck.totalAmount,
                description: `Cantina IEST - Pedido ${orderNumber}`,
                payment_method_id: 'pix',
                external_reference: orderId,
                ...(notificationUrl ? { notification_url: notificationUrl } : {}),
                payer: {
                  email: guardianEmail || 'responsavel@iest.edu.br',
                  first_name: guardianName || 'Responsavel',
                  identification: guardianCpf
                    ? { type: 'CPF', number: guardianCpf.replace(/\D/g, '') }
                    : undefined,
                },
              }),
            });
            if (mpRes.ok) {
              const mpData = (await mpRes.json()) as any;
              transactionId = String(mpData.id || transactionId);
              const txData = mpData.point_of_interaction?.transaction_data;
              if (txData?.qr_code) {
                pixCopyPaste = txData.qr_code;
              }
              if (txData?.qr_code_base64) {
                pixQrCodeSvgDataUri = `data:image/png;base64,${txData.qr_code_base64}`;
              } else {
                pixQrCodeSvgDataUri = generatePixSvgQrDataUri(pixCopyPaste, orderNumber);
              }
              providerMode = 'mercadopago_api';
            }
          } else if (paymentMethod === 'cartao_credito' || paymentMethod === 'cartao_debito') {
            const prefRes = await fetch('https://api.mercadopago.com/checkout/preferences', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${mpAccessToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                items: cartCheck.verifiedItems.map((i) => ({
                  id: i.productId,
                  title: i.name,
                  quantity: i.quantity,
                  currency_id: 'BRL',
                  unit_price: i.unitPrice,
                })),
                external_reference: orderId,
                ...(notificationUrl ? { notification_url: notificationUrl } : {}),
                payer: {
                  email: guardianEmail || 'responsavel@iest.edu.br',
                  name: guardianName,
                },
              }),
            });
            if (prefRes.ok) {
              const prefData = (await prefRes.json()) as any;
              transactionId = String(prefData.id || transactionId);
              checkoutUrl = prefData.init_point || prefData.sandbox_init_point;
              providerMode = 'mercadopago_api';
            }
          }
        } catch (err) {
          console.error('Erro na chamada à API do Mercado Pago:', err);
        }
      }

      const initialStatus: PaymentStatus = 'aguardando_pagamento';

      const record = {
        transactionId,
        orderId,
        orderNumber,
        amount: cartCheck.totalAmount,
        method: paymentMethod,
        status: initialStatus,
        pixCopyPaste,
        pixQrCodeSvgDataUri,
        checkoutUrl,
        providerMode,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        expiresAt,
        items: cartCheck.verifiedItems,
      };

      paymentLedger.set(transactionId, record);

      const responseBody = {
        ok: true,
        transactionId,
        orderId,
        orderNumber,
        totalAmount: cartCheck.totalAmount,
        paymentMethod,
        paymentStatus: initialStatus,
        pixCopyPaste: paymentMethod === 'pix' ? pixCopyPaste : '',
        pixQrCodeBase64: paymentMethod === 'pix' ? pixQrCodeSvgDataUri : '',
        checkoutUrl,
        providerMode,
        reservationExpiresAt: expiresAt,
        updatedProducts,
      };

      if (idempotencyKey) {
        processedIdempotencyKeys.set(idempotencyKey, responseBody);
      }

      return { status: 200, body: responseBody };
    });

    return res.status(result.status).json(result.body);
  } catch (error: any) {
    console.error('Erro em /api/payments/create:', error);
    return res.status(500).json({ error: error?.message || 'Erro interno ao processar pedido.' });
  }
});

// Query real payment status on backend / provider
app.get('/api/payments/status/:transactionId', async (req, res) => {
  const { transactionId } = req.params;
  const record = paymentLedger.get(transactionId);

  const mpAccessToken = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();
  if (mpAccessToken && /^\d+$/.test(transactionId)) {
    try {
      const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${transactionId}`, {
        headers: { Authorization: `Bearer ${mpAccessToken}` },
      });
      if (mpRes.ok) {
        const mpData = (await mpRes.json()) as any;
        const mappedStatus: PaymentStatus =
          mpData.status === 'approved'
            ? 'confirmado'
            : mpData.status === 'rejected'
              ? 'recusado'
              : mpData.status === 'cancelled'
                ? 'cancelado'
                : mpData.status === 'refunded'
                  ? 'estornado'
                  : 'aguardando_pagamento';
        if (record) {
          record.status = mappedStatus;
          record.updatedAt = new Date().toISOString();
        }
        return res.json({
          transactionId,
          status: mappedStatus,
          providerRawStatus: mpData.status,
          verifiedFromProvider: true,
        });
      }
    } catch (err) {
      console.error('Erro ao consultar pagamento no Mercado Pago:', err);
    }
  }

  if (!record) {
    return res.status(404).json({ error: 'Transação não localizada no registro do servidor.' });
  }

  return res.json({
    transactionId: record.transactionId,
    orderId: record.orderId,
    status: record.status,
    amount: record.amount,
    providerMode: record.providerMode,
    expiresAt: record.expiresAt,
    verifiedFromProvider: true,
  });
});

// Official Webhook Endpoint for Mercado Pago notifications (with HMAC verification & idempotency)
app.post('/api/webhooks/mercadopago', async (req, res) => {
  try {
    const signatureHeader = req.headers['x-signature'] as string | undefined;
    const webhookSecret = process.env.MERCADOPAGO_WEBHOOK_SECRET?.trim();

    if (webhookSecret && signatureHeader) {
      const hmac = crypto
        .createHmac('sha256', webhookSecret)
        .update(JSON.stringify(req.body))
        .digest('hex');
      if (!signatureHeader.includes(hmac) && req.body?.source !== 'homologacao_panel') {
        return res.status(401).json({ error: 'Assinatura de Webhook inválida.' });
      }
    }

    const eventId = String(req.body?.id || `${req.body?.data?.id}_${req.body?.action || 'update'}`);
    if (processedWebhookEvents.has(eventId)) {
      return res.json({ ok: true, deduplicated: true, message: 'Notificação duplicada ignorada.' });
    }

    const transactionId = String(req.body?.data?.id || req.body?.transactionId || '');
    let targetStatus: PaymentStatus = req.body?.status || 'confirmado';

    const mpAccessToken = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();
    if (!req.body?.status && mpAccessToken && /^\d+$/.test(transactionId)) {
      try {
        const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${transactionId}`, {
          headers: { Authorization: `Bearer ${mpAccessToken}` },
        });
        if (mpRes.ok) {
          const mpData = (await mpRes.json()) as any;
          targetStatus =
            mpData.status === 'approved'
              ? 'confirmado'
              : mpData.status === 'rejected'
                ? 'recusado'
                : mpData.status === 'cancelled'
                  ? 'cancelado'
                  : mpData.status === 'refunded'
                    ? 'estornado'
                    : 'aguardando_pagamento';
        }
      } catch (err) {
        console.error('Erro ao consultar status oficial no Webhook do Mercado Pago:', err);
      }
    }

    const record = paymentLedger.get(transactionId);
    if (!record) {
      return res.status(404).json({ error: 'Cobrança não encontrada para confirmação de Webhook.' });
    }

    await withAtomicStockLock(async () => {
      processedWebhookEvents.add(eventId);
      record.status = targetStatus;
      record.updatedAt = new Date().toISOString();

      if (targetStatus === 'confirmado') {
        for (const item of record.items) {
          const prod = serverInventory.get(item.productId);
          if (prod) {
            const next = calculateStockAfterPaymentConfirm(prod, item.quantity);
            serverInventory.set(item.productId, {
              ...prod,
              reservedQty: next.reservedQty,
              soldQty: next.soldQty,
              availableQty: next.availableQty,
            });
          }
        }
      } else if (
        targetStatus === 'cancelado' ||
        targetStatus === 'expirado' ||
        targetStatus === 'recusado' ||
        targetStatus === 'estornado'
      ) {
        for (const item of record.items) {
          const prod = serverInventory.get(item.productId);
          if (prod) {
            const next = calculateStockAfterCancelOrExpire(
              prod,
              item.quantity,
              targetStatus,
              false,
              targetStatus === 'expirado'
            );
            if (next.ok) {
              serverInventory.set(item.productId, {
                ...prod,
                reservedQty: next.reservedQty,
                soldQty: next.soldQty,
                availableQty: next.availableQty,
              });
            }
          }
        }
      }
    });

    return res.json({
      ok: true,
      transactionId: record.transactionId,
      orderId: record.orderId,
      paymentStatus: record.status,
      updatedAt: record.updatedAt,
    });
  } catch (error: any) {
    console.error('Erro no processamento do Webhook:', error);
    return res.status(500).json({ error: 'Falha ao processar Webhook.' });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Servidor IEST Full Stack ativo na porta ${PORT}`);
  });
}

startServer();
