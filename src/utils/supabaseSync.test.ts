import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  buildCatalogSyncSignature,
  createRealtimeCoalescer,
  resolveEffectiveUserRole,
  shouldSyncCatalogToServer,
  type SyncTableKey,
} from './supabaseSync';
import type { CanteenProductDoc } from '../types/iest';
import { createApiApp, refreshAuthoritativeCatalogFromSupabase } from '../../serverApp.ts';

const sampleProduct = (overrides: Partial<CanteenProductDoc> = {}): CanteenProductDoc => ({
  productId: 'prod-suco-teste',
  name: 'Suco Natural',
  category: 'Bebida',
  description: 'Suco de laranja',
  price: 6.5,
  imageUrl: '/assets/suco.png',
  productionDate: '2027-02-01',
  shift: 'Manhã',
  producedQty: 20,
  reservedQty: 2,
  soldQty: 3,
  availableQty: 15,
  active: true,
  paused: false,
  orderStartTime: '06:30',
  orderEndTime: '10:30',
  updatedAt: '2027-02-01T10:00:00.000Z',
  ...overrides,
});

test('Item 2: resolveEffectiveUserRole resolve direcao para bootstrap e respeita perfis do banco', () => {
  assert.equal(resolveEffectiveUserRole({ email: BOOTSTRAP_ADMIN_EMAIL }), 'direcao');
  assert.equal(
    resolveEffectiveUserRole({
      email: '  PROJETOSESCOLARESNGAM@GMAIL.COM ',
      profileRole: 'responsavel',
    }),
    'direcao'
  );
  assert.equal(
    resolveEffectiveUserRole({ email: 'secretaria@iest.edu.br', profileRole: 'secretaria' }),
    'secretaria'
  );
  assert.equal(
    resolveEffectiveUserRole({ email: 'cozinha@iest.edu.br', profileRole: 'cozinheira' }),
    'cozinheira'
  );
  assert.equal(
    resolveEffectiveUserRole({ email: 'pai@exemplo.com', profileRole: 'perfil_desconhecido' }),
    'responsavel'
  );
  assert.equal(resolveEffectiveUserRole({ email: null, profileRole: null }), 'responsavel');
});

test('Item 1: createRealtimeCoalescer agrupa tabelas sujas com debounce de 300ms e evita cascata global', async () => {
  const flushes: SyncTableKey[][] = [];
  let hidden = false;

  const coalescer = createRealtimeCoalescer({
    debounceMs: 40,
    isHidden: () => hidden,
    onFlush: async (tables) => {
      flushes.push(tables);
    },
  });

  // Rajada de eventos em 2 tabelas diferentes dentro da janela de debounce
  coalescer.enqueue('orders');
  coalescer.enqueue('orders');
  coalescer.enqueue('products');
  coalescer.enqueue('orders');

  assert.equal(coalescer.getPendingCount(), 2);
  assert.equal(flushes.length, 0);

  await new Promise((r) => setTimeout(r, 70));

  assert.equal(flushes.length, 1);
  assert.deepEqual(flushes[0].slice().sort(), ['orders', 'products']);
  assert.equal(coalescer.getPendingCount(), 0);

  coalescer.dispose();
});

test('Item 1: createRealtimeCoalescer pausa consultas em aba oculta e sincroniza ao retornar', async () => {
  const flushes: SyncTableKey[][] = [];
  let hidden = true;

  const coalescer = createRealtimeCoalescer({
    debounceMs: 25,
    isHidden: () => hidden,
    onFlush: async (tables) => {
      flushes.push(tables);
    },
  });

  coalescer.enqueue('enrollments');
  coalescer.enqueue('students');

  await new Promise((r) => setTimeout(r, 60));

  // Aba continua oculta: nenhuma consulta disparada ainda, mas pendências ficam na fila
  assert.equal(flushes.length, 0);
  assert.equal(coalescer.getPendingCount(), 2);

  // Usuário retorna à aba
  hidden = false;
  await coalescer.flushIfVisible();

  assert.equal(flushes.length, 1);
  assert.deepEqual(flushes[0].slice().sort(), ['enrollments', 'students']);
  assert.equal(coalescer.getPendingCount(), 0);

  coalescer.dispose();
});

test('Item 3: shouldSyncCatalogToServer bloqueia /api/stock/sync para visitantes e evita envios duplicados', () => {
  const prods = [sampleProduct()];

  // Visitante / Família sem token de equipe não deve disparar POST /api/stock/sync
  const anonCheck = shouldSyncCatalogToServer({
    staffToken: null,
    products: prods,
    lastSyncedSignature: '',
  });
  assert.equal(anonCheck.shouldSync, false);

  // Equipe com catálogo vazio não sincroniza
  const emptyCheck = shouldSyncCatalogToServer({
    staffToken: 'tok.abcdef123456',
    products: [],
    lastSyncedSignature: '',
  });
  assert.equal(emptyCheck.shouldSync, false);

  // Primeira sincronização autenticada de equipe deve executar
  const firstStaffCheck = shouldSyncCatalogToServer({
    staffToken: 'tok.abcdef123456',
    products: prods,
    lastSyncedSignature: '',
  });
  assert.equal(firstStaffCheck.shouldSync, true);
  assert.ok(firstStaffCheck.nextSignature.length > 0);

  // Nova referência de array com valores idênticos (ex.: re-render / TOKEN_REFRESHED) não ressincroniza
  const clonedSameValues = [sampleProduct({ updatedAt: '2027-02-01T10:05:00.000Z' })];
  const dupCheck = shouldSyncCatalogToServer({
    staffToken: 'tok.abcdef123456',
    products: clonedSameValues,
    lastSyncedSignature: firstStaffCheck.nextSignature,
  });
  assert.equal(dupCheck.shouldSync, false);

  // Alteração real de estoque/preço dispara nova sincronização
  const changedStock = [sampleProduct({ availableQty: 14 })];
  const changedCheck = shouldSyncCatalogToServer({
    staffToken: 'tok.abcdef123456',
    products: changedStock,
    lastSyncedSignature: firstStaffCheck.nextSignature,
  });
  assert.equal(changedCheck.shouldSync, true);
  assert.notEqual(
    buildCatalogSyncSignature('tok.abcdef123456', changedStock),
    firstStaffCheck.nextSignature
  );
});

test('Item 3 (Backend): /api/stock/sync ignora leitura no Supabase sem staffToken e /api/payments/create sempre força leitura autoritativa', async () => {
  const originalFetch = globalThis.fetch;
  let supabaseProductQueries = 0;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('/rest/v1/products')) {
      supabaseProductQueries += 1;
      return new Response(
        JSON.stringify([
          {
            productId: 'prod-autorizado-1',
            name: 'Salgado Assado',
            price: 8.5,
            producedQty: 10,
            reservedQty: 0,
            soldQty: 0,
            availableQty: 10,
            active: true,
            paused: false,
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return originalFetch(input, init);
  }) as typeof fetch;

  const app = createApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. /api/config/status disponível
    const statusRes = await originalFetch(`${baseUrl}/api/config/status`);
    assert.equal(statusRes.status, 200);

    // 2. POST /api/stock/sync sem token NÃO deve consultar Supabase REST
    const queriesBeforeAnon = supabaseProductQueries;
    const anonSyncRes = await originalFetch(`${baseUrl}/api/stock/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ products: [sampleProduct()] }),
    });
    assert.equal(anonSyncRes.status, 200);
    const anonSyncBody = (await anonSyncRes.json()) as { authorizedStaff: boolean };
    assert.equal(anonSyncBody.authorizedStaff, false);
    assert.equal(supabaseProductQueries, queriesBeforeAnon);

    // 3. /api/enrollments/validate-document continua exigindo Bearer JWT
    const docNoAuthRes = await originalFetch(`${baseUrl}/api/enrollments/validate-document`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/pdf', 'X-File-Name': 'doc.pdf' },
      body: Buffer.from('%PDF-1.4\n'),
    });
    assert.equal(docNoAuthRes.status, 401);

    // 4. POST /api/payments/create sempre força refresh autoritativo (force: true), mesmo após sync recente
    const firstForceOk = await refreshAuthoritativeCatalogFromSupabase({ force: true });
    assert.equal(firstForceOk, true);
    const queriesAfterWarm = supabaseProductQueries;

    // Chamada com force: false dentro de 30s reaproveita cache
    const cachedSyncOk = await refreshAuthoritativeCatalogFromSupabase({
      force: false,
      maxAgeMs: 30_000,
    });
    assert.equal(cachedSyncOk, true);
    assert.equal(supabaseProductQueries, queriesAfterWarm);

    // Checkout em /api/payments/create tem que forçar consulta live (queries + 1) e validar preço/estoque no servidor
    const payRes = await originalFetch(`${baseUrl}/api/payments/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Idempotency-Key': 'idem-test-opt-1',
      },
      body: JSON.stringify({
        orderId: 'ord-test-opt-1',
        orderNumber: 'PED-OPT1',
        guardianEmail: 'resp@iest.edu.br',
        guardianName: 'Responsável Teste',
        paymentMethod: 'pix',
        items: [{ productId: 'prod-autorizado-1', quantity: 2 }],
      }),
    });
    assert.equal(payRes.status, 200);
    const payBody = (await payRes.json()) as {
      ok: boolean;
      totalAmount: number;
      updatedProducts: Array<{ productId: string; availableQty: number; reservedQty: number }>;
    };
    assert.equal(payBody.ok, true);
    assert.equal(payBody.totalAmount, 17); // 2 * 8.50 (preço autoritativo do servidor)
    assert.equal(payBody.updatedProducts[0].availableQty, 8);
    assert.equal(payBody.updatedProducts[0].reservedQty, 2);
    assert.equal(supabaseProductQueries, queriesAfterWarm + 1);

    // Compra acima do estoque restante deve falhar com 409 (proteção de estoque mantida)
    const oversellRes = await originalFetch(`${baseUrl}/api/payments/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Idempotency-Key': 'idem-test-opt-oversell',
      },
      body: JSON.stringify({
        orderId: 'ord-test-opt-oversell',
        orderNumber: 'PED-OPT2',
        guardianEmail: 'resp@iest.edu.br',
        guardianName: 'Responsável Teste',
        paymentMethod: 'pix',
        items: [{ productId: 'prod-autorizado-1', quantity: 9 }],
      }),
    });
    assert.equal(oversellRes.status, 409);

    // 5. Cache de 30s em /api/stock/sync não bloqueia atualização administrativa do catálogo pela equipe
    const statusResStaff = await originalFetch(`${baseUrl}/api/staff/status`);
    const statusJson = (await statusResStaff.json()) as {
      cozinha: { configuredByEnv: boolean; claimed: boolean; needsSetup: boolean };
    };
    if (statusJson.cozinha.needsSetup) {
      const claimRes = await originalFetch(`${baseUrl}/api/staff/claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ portalType: 'cozinha', password: 'senha-teste-cozinha-123' }),
      });
      const claimBody = (await claimRes.json()) as { ok: boolean; token?: string };
      if (claimBody.ok && claimBody.token) {
        const queriesBeforeAdminSync = supabaseProductQueries;
        const adminSyncRes = await originalFetch(`${baseUrl}/api/stock/sync`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${claimBody.token}`,
          },
          body: JSON.stringify({
            products: [
              sampleProduct({
                productId: 'prod-admin-novo',
                name: 'Vitamina de Frutas',
                price: 9.0,
                availableQty: 12,
              }),
            ],
          }),
        });
        assert.equal(adminSyncRes.status, 200);
        const adminSyncJson = (await adminSyncRes.json()) as { authorizedStaff: boolean };
        assert.equal(adminSyncJson.authorizedStaff, true);
        // Dentro da janela de 30s, não disparou novo SELECT em products no /api/stock/sync
        assert.equal(supabaseProductQueries, queriesBeforeAdminSync);
      }
    }
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
