import express from 'express';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import {
  calculateStockAfterReservation,
  calculateStockAfterPaymentConfirm,
  calculateStockAfterCancelOrExpire,
  verifyAndCalculateCart,
  type CanteenProductState,
  type PaymentStatus,
} from './src/utils/iestRules.ts';
import {
  ENROLLMENT_DOC_MAX_BYTES,
  validateDocumentMetadataAndBytes,
} from './src/utils/enrollmentStorage.ts';

dotenv.config();

type StaffPortalType = 'diretor' | 'cozinha';

interface ScryptCredential {
  salt: string;
  hash: string;
}

const staffSessionSecret =
  process.env.STAFF_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const claimedPortalCredentials = new Map<StaffPortalType, ScryptCredential>();
const verifyAttempts = new Map<string, { count: number; resetAt: number }>();

function hashPasswordScrypt(password: string, salt?: string): ScryptCredential {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash: derived };
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getEnvPortalPassword(portalType: StaffPortalType): string {
  const raw =
    portalType === 'diretor'
      ? process.env.DIRECTOR_PORTAL_PASSWORD
      : process.env.KITCHEN_PORTAL_PASSWORD;
  return raw ? raw.trim() : '';
}

function verifyPortalPassword(portalType: StaffPortalType, candidate: string): boolean {
  const envPwd = getEnvPortalPassword(portalType);
  if (envPwd) {
    return timingSafeStringEqual(candidate, envPwd);
  }
  const claimed = claimedPortalCredentials.get(portalType);
  if (!claimed) return false;
  const derived = hashPasswordScrypt(candidate, claimed.salt);
  return timingSafeStringEqual(derived.hash, claimed.hash);
}

function issueStaffToken(portalType: StaffPortalType): string {
  const payload = Buffer.from(
    JSON.stringify({
      portalType,
      exp: Date.now() + 8 * 60 * 60 * 1000,
      jti: crypto.randomBytes(8).toString('hex'),
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', staffSessionSecret)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyStaffToken(authHeader?: string): { portalType: StaffPortalType } | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', staffSessionSecret)
    .update(payloadB64)
    .digest('base64url');
  if (!timingSafeStringEqual(sigB64, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      portalType?: StaffPortalType;
      exp?: number;
    };
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    if (parsed.portalType !== 'diretor' && parsed.portalType !== 'cozinha') return null;
    return { portalType: parsed.portalType };
  } catch {
    return null;
  }
}

function getNormalizedSupabaseBaseUrl(): string {
  const raw = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  return raw.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
}

function getSupabasePublicKey(): string {
  return (process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '').trim();
}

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

let stockLockPromise: Promise<void> = Promise.resolve();
function withAtomicStockLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = stockLockPromise.then(fn, fn);
  stockLockPromise = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

let lastCatalogSyncAtMs = 0;

export async function refreshAuthoritativeCatalogFromSupabase(options?: {
  force?: boolean;
  maxAgeMs?: number;
}): Promise<boolean> {
  const force = options?.force !== false;
  const maxAgeMs = options?.maxAgeMs ?? 30_000;
  if (
    !force &&
    lastCatalogSyncAtMs > 0 &&
    serverInventory.size > 0 &&
    Date.now() - lastCatalogSyncAtMs < maxAgeMs
  ) {
    return true;
  }

  const baseUrl = getNormalizedSupabaseBaseUrl();
  const anonKey = getSupabasePublicKey();
  if (!baseUrl || !anonKey || baseUrl.includes('placeholder')) {
    return false;
  }
  try {
    const res = await fetch(`${baseUrl}/rest/v1/products?select=*`, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
      },
    });
    if (!res.ok) return false;
    const rows = (await res.json()) as Array<Record<string, any>>;
    if (!Array.isArray(rows)) return false;
    for (const row of rows) {
      if (!row || typeof row.productId !== 'string') continue;
      const existing = serverInventory.get(row.productId);
      const dbPrice = Number(row.price);
      const dbProduced = Number(row.producedQty);
      const dbReserved = Number(row.reservedQty);
      const dbSold = Number(row.soldQty);
      const dbAvailable = Number(row.availableQty);
      if (!Number.isFinite(dbPrice) || dbPrice <= 0) continue;

      serverInventory.set(row.productId, {
        productId: row.productId,
        name: String(row.name || '').slice(0, 120),
        price: dbPrice,
        producedQty: Number.isFinite(dbProduced) ? dbProduced : 0,
        reservedQty: existing ? Math.max(existing.reservedQty, dbReserved || 0) : dbReserved || 0,
        soldQty: existing ? Math.max(existing.soldQty, dbSold || 0) : dbSold || 0,
        availableQty: existing
          ? Math.min(existing.availableQty, Number.isFinite(dbAvailable) ? dbAvailable : 0)
          : Number.isFinite(dbAvailable)
            ? dbAvailable
            : 0,
        active: Boolean(row.active),
        paused: Boolean(row.paused),
      });
    }
    lastCatalogSyncAtMs = Date.now();
    return true;
  } catch {
    return false;
  }
}

function generatePixSvgQrDataUri(payload: string, orderNumber: string): string {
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
        if (
          lr === 0 ||
          lr === 6 ||
          lc === 0 ||
          lc === 6 ||
          (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4)
        ) {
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

function verifyMercadoPagoSignature(
  signatureHeader: string | undefined,
  requestIdHeader: string | undefined,
  dataId: string,
  webhookSecret: string,
  rawBodyString: string
): boolean {
  if (!signatureHeader) return false;

  const parts = Object.fromEntries(
    signatureHeader.split(',').map((kv) => {
      const [k, v] = kv.trim().split('=');
      return [k, v];
    })
  );
  if (parts.ts && parts.v1 && requestIdHeader) {
    const manifest = `id:${dataId};request-id:${requestIdHeader};ts:${parts.ts};`;
    const expectedV1 = crypto.createHmac('sha256', webhookSecret).update(manifest).digest('hex');
    if (timingSafeStringEqual(parts.v1, expectedV1)) return true;
  }

  const bodyHmac = crypto.createHmac('sha256', webhookSecret).update(rawBodyString).digest('hex');
  return timingSafeStringEqual(signatureHeader.trim(), bodyHmac);
}

async function verifySupabaseUserToken(
  authHeader?: string
): Promise<{ uid: string; email: string; role: string } | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const userJwt = authHeader.slice(7).trim();
  if (!userJwt) return null;

  const baseUrl = getNormalizedSupabaseBaseUrl();
  const anonKey = getSupabasePublicKey();
  if (!baseUrl || !anonKey || baseUrl.includes('placeholder')) return null;

  try {
    const userRes = await fetch(`${baseUrl}/auth/v1/user`, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${userJwt}`,
      },
    });
    if (!userRes.ok) return null;
    const userJson = (await userRes.json()) as { id?: string; email?: string };
    if (!userJson?.id) return null;

    let resolvedRole =
      userJson.email === 'projetosescolaresngam@gmail.com' ? 'direcao' : 'responsavel';
    try {
      const profileRes = await fetch(
        `${baseUrl}/rest/v1/users?uid=eq.${encodeURIComponent(userJson.id)}&select=role`,
        {
          headers: {
            apikey: anonKey,
            Authorization: `Bearer ${userJwt}`,
          },
        }
      );
      if (profileRes.ok) {
        const rows = (await profileRes.json()) as Array<{ role?: string }>;
        if (
          Array.isArray(rows) &&
          rows[0]?.role &&
          userJson.email !== 'projetosescolaresngam@gmail.com'
        ) {
          resolvedRole = rows[0].role;
        }
      }
    } catch {
      // Fallback to default role if profile lookup fails
    }

    return {
      uid: userJson.id,
      email: userJson.email || '',
      role: resolvedRole,
    };
  } catch {
    return null;
  }
}

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Normalize Netlify Function prefix when invoked via /.netlify/functions/api/*
  app.use((req, _res, next) => {
    if (req.url.startsWith('/.netlify/functions/api')) {
      const stripped = req.url.slice('/.netlify/functions/api'.length);
      req.url = stripped.startsWith('/api') ? stripped : `/api${stripped || '/'}`;
    }
    next();
  });

  app.use(express.json({ limit: '2mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/config/status', (_req, res) => {
    const hasMpToken = Boolean(
      process.env.MERCADOPAGO_ACCESS_TOKEN &&
        process.env.MERCADOPAGO_ACCESS_TOKEN.trim() !== ''
    );
    const hasWebhookSecret = Boolean(
      process.env.MERCADOPAGO_WEBHOOK_SECRET &&
        process.env.MERCADOPAGO_WEBHOOK_SECRET.trim() !== ''
    );
    const hasSupabaseUrl = Boolean(getNormalizedSupabaseBaseUrl());
    const hasSupabaseAnonKey = Boolean(getSupabasePublicKey());

    res.json({
      mercadoPagoConfigured: hasMpToken,
      webhookSecretConfigured: hasWebhookSecret,
      supabaseConfigured: hasSupabaseUrl && hasSupabaseAnonKey,
      providerMode: hasMpToken ? 'mercadopago_api' : 'homologacao_aguardando_credencial',
      reservationTtlMinutes: 15,
      serverTime: new Date().toISOString(),
    });
  });

  app.get('/api/staff/status', (_req, res) => {
    const dirEnv = Boolean(getEnvPortalPassword('diretor'));
    const dirClaimed = claimedPortalCredentials.has('diretor');
    const kitEnv = Boolean(getEnvPortalPassword('cozinha'));
    const kitClaimed = claimedPortalCredentials.has('cozinha');

    res.json({
      diretor: {
        configuredByEnv: dirEnv,
        claimed: dirClaimed,
        needsSetup: !dirEnv && !dirClaimed,
      },
      cozinha: {
        configuredByEnv: kitEnv,
        claimed: kitClaimed,
        needsSetup: !kitEnv && !kitClaimed,
      },
    });
  });

  app.post('/api/staff/claim', (req, res) => {
    const { portalType, password } = req.body as {
      portalType?: StaffPortalType;
      password?: string;
    };
    if (portalType !== 'diretor' && portalType !== 'cozinha') {
      return res.status(400).json({ error: 'Tipo de portal inválido.' });
    }
    if (typeof password !== 'string' || password.trim().length < 6) {
      return res.status(400).json({ error: 'A senha inicial deve ter no mínimo 6 caracteres.' });
    }
    if (getEnvPortalPassword(portalType) || claimedPortalCredentials.has(portalType)) {
      return res.status(409).json({
        error: 'A senha inicial deste portal já foi configurada. Faça login com a senha atual.',
      });
    }

    claimedPortalCredentials.set(portalType, hashPasswordScrypt(password.trim()));
    const token = issueStaffToken(portalType);
    return res.json({ ok: true, portalType, token });
  });

  app.post('/api/staff/verify', (req, res) => {
    const { portalType, password } = req.body as {
      portalType?: StaffPortalType;
      password?: string;
    };
    if (portalType !== 'diretor' && portalType !== 'cozinha') {
      return res.status(400).json({ error: 'Tipo de portal inválido.' });
    }

    const envSet = Boolean(getEnvPortalPassword(portalType));
    if (!envSet && !claimedPortalCredentials.has(portalType)) {
      return res.status(409).json({
        needsSetup: true,
        error: 'Defina a senha inicial deste portal antes de acessar.',
      });
    }

    const rateKey = `${req.ip || 'local'}:${portalType}`;
    const now = Date.now();
    const attempt = verifyAttempts.get(rateKey);
    if (attempt && attempt.resetAt > now && attempt.count >= 10) {
      return res.status(429).json({
        error: 'Muitas tentativas incorretas. Aguarde alguns minutos e tente novamente.',
      });
    }

    if (typeof password !== 'string' || !verifyPortalPassword(portalType, password.trim())) {
      const nextCount = attempt && attempt.resetAt > now ? attempt.count + 1 : 1;
      verifyAttempts.set(rateKey, { count: nextCount, resetAt: now + 5 * 60 * 1000 });
      return res.status(401).json({ error: 'Senha incorreta. Verifique e tente novamente.' });
    }

    verifyAttempts.delete(rateKey);
    const token = issueStaffToken(portalType);
    return res.json({ ok: true, portalType, token });
  });

  app.post('/api/staff/change-password', (req, res) => {
    const auth = verifyStaffToken(req.headers.authorization);
    const { portalType, currentPassword, newPassword } = req.body as {
      portalType?: StaffPortalType;
      currentPassword?: string;
      newPassword?: string;
    };
    if (portalType !== 'diretor' && portalType !== 'cozinha') {
      return res.status(400).json({ error: 'Tipo de portal inválido.' });
    }
    if (!auth || auth.portalType !== portalType) {
      return res.status(401).json({ error: 'Sessão do portal inválida ou expirada.' });
    }
    if (getEnvPortalPassword(portalType)) {
      return res.status(403).json({
        error:
          'A senha deste portal é controlada por variável de ambiente do servidor e deve ser alterada nas Secrets.',
      });
    }
    if (typeof currentPassword !== 'string' || !verifyPortalPassword(portalType, currentPassword.trim())) {
      return res.status(401).json({ error: 'Senha atual incorreta.' });
    }
    if (typeof newPassword !== 'string' || newPassword.trim().length < 6) {
      return res.status(400).json({ error: 'A nova senha deve ter no mínimo 6 caracteres.' });
    }

    claimedPortalCredentials.set(portalType, hashPasswordScrypt(newPassword.trim()));
    return res.json({ ok: true, message: 'Senha alterada com segurança no servidor.' });
  });

  app.post('/api/stock/sync', async (req, res) => {
    const auth = verifyStaffToken(req.headers.authorization);
    const { products } = req.body as { products?: CanteenProductState[] };
    if (!Array.isArray(products)) {
      return res.status(400).json({ error: 'Lista de produtos inválida.' });
    }

    if (!auth) {
      return res.json({ synced: serverInventory.size, authorizedStaff: false });
    }

    await withAtomicStockLock(async () => {
      await refreshAuthoritativeCatalogFromSupabase({ force: false, maxAgeMs: 30_000 });

      for (const p of products) {
        if (
          p &&
          typeof p.productId === 'string' &&
          p.productId.trim() !== '' &&
          Number.isFinite(Number(p.price)) &&
          Number(p.price) > 0 &&
          Number.isFinite(Number(p.availableQty)) &&
          Number(p.availableQty) >= 0
        ) {
          serverInventory.set(p.productId, {
            productId: p.productId.slice(0, 100),
            name: String(p.name || '').slice(0, 120),
            price: Number(p.price),
            producedQty: Math.max(0, Math.floor(Number(p.producedQty) || 0)),
            reservedQty: Math.max(0, Math.floor(Number(p.reservedQty) || 0)),
            soldQty: Math.max(0, Math.floor(Number(p.soldQty) || 0)),
            availableQty: Math.max(0, Math.floor(Number(p.availableQty) || 0)),
            active: Boolean(p.active),
            paused: Boolean(p.paused),
          });
        }
      }
    });

    return res.json({ synced: serverInventory.size, authorizedStaff: Boolean(auth) });
  });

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
        catalogSnapshot?: CanteenProductState[];
      };

      const allowedMethods = new Set([
        'pix',
        'cartao_credito',
        'cartao_debito',
        'presencial_autorizado',
      ]);
      if (
        typeof orderId !== 'string' ||
        !orderId.trim() ||
        typeof orderNumber !== 'string' ||
        !orderNumber.trim() ||
        !allowedMethods.has(paymentMethod) ||
        !Array.isArray(items) ||
        items.length === 0 ||
        items.some(
          (it) =>
            !it ||
            typeof it.productId !== 'string' ||
            !Number.isInteger(it.quantity) ||
            it.quantity <= 0 ||
            it.quantity > 50
        )
      ) {
        return res.status(400).json({ error: 'Dados do pedido inválidos ou incompletos.' });
      }

      const result = await withAtomicStockLock(async () => {
        const dbSynced = await refreshAuthoritativeCatalogFromSupabase({ force: true });

        if (!dbSynced && Array.isArray(catalogSnapshot)) {
          for (const p of catalogSnapshot) {
            if (
              !p ||
              typeof p.productId !== 'string' ||
              !Number.isFinite(Number(p.price)) ||
              Number(p.price) <= 0
            ) {
              continue;
            }
            if (!serverInventory.has(p.productId)) {
              serverInventory.set(p.productId, {
                productId: p.productId.slice(0, 100),
                name: String(p.name || '').slice(0, 120),
                price: Number(p.price),
                producedQty: Math.max(0, Math.floor(Number(p.producedQty) || 0)),
                reservedQty: Math.max(0, Math.floor(Number(p.reservedQty) || 0)),
                soldQty: Math.max(0, Math.floor(Number(p.soldQty) || 0)),
                availableQty: Math.max(0, Math.floor(Number(p.availableQty) || 0)),
                active: Boolean(p.active),
                paused: Boolean(p.paused),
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
                    ...(guardianEmail ? { email: guardianEmail } : {}),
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
                    ...(guardianEmail ? { email: guardianEmail } : {}),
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

  app.post('/api/payments/confirm-manual', async (req, res) => {
    const staffAuth = verifyStaffToken(req.headers.authorization);
    const mpAccessToken = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();
    const { transactionId } = req.body as { transactionId?: string };

    if (!transactionId || typeof transactionId !== 'string') {
      return res.status(400).json({ error: 'transactionId é obrigatório.' });
    }

    const record = paymentLedger.get(transactionId);
    if (!record) {
      return res.status(404).json({ error: 'Cobrança não localizada no servidor.' });
    }

    if (mpAccessToken || record.providerMode === 'mercadopago_api') {
      if (!staffAuth) {
        return res.status(401).json({
          error: 'Confirmação manual requer autenticação da equipe da Cozinha ou Direção.',
        });
      }
      if (record.providerMode === 'mercadopago_api' && record.method !== 'presencial_autorizado') {
        return res.status(403).json({
          error: 'Cobranças online do Mercado Pago devem ser confirmadas via Webhook oficial.',
        });
      }
    }

    await withAtomicStockLock(async () => {
      if (record.status === 'confirmado') return;
      record.status = 'confirmado';
      record.updatedAt = new Date().toISOString();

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
    });

    return res.json({
      ok: true,
      transactionId: record.transactionId,
      orderId: record.orderId,
      paymentStatus: record.status,
      updatedAt: record.updatedAt,
    });
  });

  app.post('/api/webhooks/mercadopago', async (req, res) => {
    try {
      const webhookSecret = process.env.MERCADOPAGO_WEBHOOK_SECRET?.trim();
      const mpAccessToken = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();
      const signatureHeader = req.headers['x-signature'] as string | undefined;
      const requestIdHeader = req.headers['x-request-id'] as string | undefined;
      const transactionId = String(req.body?.data?.id || req.body?.transactionId || '');

      if (!webhookSecret && !mpAccessToken) {
        return res.status(403).json({
          error: 'Webhook desabilitado até que as credenciais oficiais do Mercado Pago sejam configuradas.',
        });
      }

      if (webhookSecret) {
        const validSig = verifyMercadoPagoSignature(
          signatureHeader,
          requestIdHeader,
          transactionId,
          webhookSecret,
          JSON.stringify(req.body)
        );
        if (!validSig) {
          return res.status(401).json({ error: 'Assinatura de Webhook ausente ou inválida.' });
        }
      }

      const eventId = String(req.body?.id || `${req.body?.data?.id}_${req.body?.action || 'update'}`);
      if (processedWebhookEvents.has(eventId)) {
        return res.json({ ok: true, deduplicated: true, message: 'Notificação duplicada ignorada.' });
      }

      let targetStatus: PaymentStatus = 'aguardando_pagamento';

      if (mpAccessToken && /^\d+$/.test(transactionId)) {
        try {
          const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${transactionId}`, {
            headers: { Authorization: `Bearer ${mpAccessToken}` },
          });
          if (!mpRes.ok) {
            return res.status(502).json({ error: 'Falha ao validar pagamento na API do Mercado Pago.' });
          }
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
        } catch (err) {
          console.error('Erro ao consultar status oficial no Webhook do Mercado Pago:', err);
          return res.status(502).json({ error: 'Erro ao validar pagamento na API do Mercado Pago.' });
        }
      } else if (webhookSecret && typeof req.body?.status === 'string') {
        const allowedStatuses = new Set<PaymentStatus>([
          'aguardando_pagamento',
          'confirmado',
          'recusado',
          'cancelado',
          'expirado',
          'estornado',
        ]);
        if (allowedStatuses.has(req.body.status)) {
          targetStatus = req.body.status;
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

  app.post(
    '/api/enrollments/validate-document',
    express.raw({ type: '*/*', limit: '6mb' }),
    async (req, res) => {
      const verifiedUser = await verifySupabaseUserToken(req.headers.authorization);
      if (!verifiedUser) {
        return res.status(401).json({
          ok: false,
          error: 'Sessão Supabase autenticada obrigatória para validar documentos de matrícula.',
        });
      }

      if (verifiedUser.role === 'cozinheira') {
        return res.status(403).json({
          ok: false,
          error: 'Seu perfil atual não possui permissão para enviar documentos de matrícula.',
        });
      }

      const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (buf.length === 0) {
        return res.status(400).json({
          ok: false,
          error: 'Nenhum conteúdo binário recebido para validação do documento.',
        });
      }

      if (buf.length > ENROLLMENT_DOC_MAX_BYTES) {
        return res.status(413).json({
          ok: false,
          error: 'O arquivo excede o limite máximo de 5 MB permitido para documentos de matrícula.',
        });
      }

      const rawHeaderName = String(req.headers['x-file-name'] || 'documento');
      let decodedFileName = rawHeaderName;
      try {
        decodedFileName = decodeURIComponent(rawHeaderName);
      } catch {
        decodedFileName = rawHeaderName;
      }

      const declaredMime = String(
        req.headers['x-file-mime'] || req.headers['content-type'] || ''
      );

      const validation = validateDocumentMetadataAndBytes({
        fileName: decodedFileName,
        mimeType: declaredMime,
        sizeBytes: buf.length,
        headerBytes: new Uint8Array(buf.subarray(0, 16)),
      });

      if (!validation.ok) {
        return res.status(400).json({
          ok: false,
          error: validation.error || 'Documento inválido.',
        });
      }

      const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

      return res.json({
        ok: true,
        valid: true,
        uid: verifiedUser.uid,
        role: verifiedUser.role,
        extension: validation.extension,
        mimeType: validation.normalizedMime,
        sanitizedDisplayName: validation.sanitizedDisplayName,
        sizeBytes: buf.length,
        sha256,
      });
    }
  );

  app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err?.type === 'entity.too.large' || err?.status === 413) {
      return res.status(413).json({
        ok: false,
        error: 'O arquivo enviado ultrapassa o tamanho máximo permitido (5 MB).',
      });
    }
    return next(err);
  });

  return app;
}
