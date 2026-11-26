import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ENROLLMENT_DRAFT_TTL_DAYS,
  ENROLLMENT_DRAFT_TTL_MS,
  createEmptyDocSlots,
  createEmptyEnrollmentDraftFormData,
  getEnrollmentDraftOwnerScope,
  buildEnrollmentDraftKey,
  sanitizeDocSlotsForDraftPersistence,
  restoreDocSlotsFromDraft,
  hasMeaningfulDraftData,
  loadEnrollmentDraft,
  saveEnrollmentDraft,
  deleteEnrollmentDraft,
  type WizardDocFileState,
} from './enrollmentDraftStorage.ts';
import {
  ENROLLMENT_DOCS_BUCKET,
  canActorAccessDocument,
} from './enrollmentStorage.ts';

/**
 * Implementação transacional fiel da API W3C IndexedDB respaldada por armazenamento
 * serializado em JSON (simulando persistência real em disco entre reloads, fechamento
 * do navegador e reinício do dispositivo).
 */
class PersistentDiskBacking {
  public databases = new Map<string, { version: number; stores: Map<string, Map<string, string>> }>();
}

function createPersistentIndexedDbFactory(disk: PersistentDiskBacking): IDBFactory {
  function makeRequest<T = any>(): any {
    const req: any = {
      result: undefined as T,
      error: null,
      onsuccess: null,
      onerror: null,
      onupgradeneeded: null,
      onblocked: null,
      readyState: 'pending',
    };
    return req;
  }

  return {
    open(name: string, version = 1) {
      const req = makeRequest<IDBDatabase>();

      queueMicrotask(() => {
        let entry = disk.databases.get(name);
        const needsUpgrade = !entry || entry.version < version;
        if (!entry) {
          entry = { version, stores: new Map() };
          disk.databases.set(name, entry);
        }

        const makeObjectStore = (storeName: string): any => {
          const storeMap = entry!.stores.get(storeName)!;
          return {
            name: storeName,
            createIndex() {
              return {};
            },
            get(key: string) {
              const gReq = makeRequest();
              queueMicrotask(() => {
                const raw = storeMap.get(String(key));
                gReq.result = raw !== undefined ? JSON.parse(raw) : undefined;
                gReq.readyState = 'done';
                gReq.onsuccess?.({ target: gReq });
              });
              return gReq;
            },
            put(value: any) {
              const pReq = makeRequest();
              queueMicrotask(() => {
                const cloned = JSON.parse(JSON.stringify(value));
                storeMap.set(String(cloned.draftKey), JSON.stringify(cloned));
                pReq.result = cloned.draftKey;
                pReq.readyState = 'done';
                pReq.onsuccess?.({ target: pReq });
              });
              return pReq;
            },
            delete(key: string) {
              const dReq = makeRequest();
              queueMicrotask(() => {
                storeMap.delete(String(key));
                dReq.result = undefined;
                dReq.readyState = 'done';
                dReq.onsuccess?.({ target: dReq });
              });
              return dReq;
            },
          };
        };

        const db: any = {
          name,
          version,
          objectStoreNames: {
            contains(storeName: string) {
              return entry!.stores.has(storeName);
            },
          },
          createObjectStore(storeName: string) {
            if (!entry!.stores.has(storeName)) {
              entry!.stores.set(storeName, new Map());
            }
            return makeObjectStore(storeName);
          },
          transaction(storeName: string) {
            const tx: any = {
              error: null,
              oncomplete: null,
              onerror: null,
              objectStore(requestedStore: string) {
                const os = makeObjectStore(requestedStore || storeName);
                const origPut = os.put.bind(os);
                const origDel = os.delete.bind(os);
                os.put = (v: any) => {
                  const r = origPut(v);
                  const prevSuccess = r.onsuccess;
                  r.onsuccess = (ev: any) => {
                    prevSuccess?.(ev);
                    queueMicrotask(() => tx.oncomplete?.({ target: tx }));
                  };
                  return r;
                };
                os.delete = (k: string) => {
                  const r = origDel(k);
                  const prevSuccess = r.onsuccess;
                  r.onsuccess = (ev: any) => {
                    prevSuccess?.(ev);
                    queueMicrotask(() => tx.oncomplete?.({ target: tx }));
                  };
                  return r;
                };
                return os;
              },
            };
            return tx;
          },
          close() {},
        };

        req.result = db;
        req.readyState = 'done';
        if (needsUpgrade) {
          entry.version = version;
          req.onupgradeneeded?.({ target: req });
        }
        req.onsuccess?.({ target: req });
      });

      return req;
    },
  } as unknown as IDBFactory;
}

test('Teste 1: Digitar nome do estudante e atualizar a página (reload) recupera todos os dados', async () => {
  const disk = new PersistentDiskBacking();
  const idbSession1 = createPersistentIndexedDbFactory(disk);

  const form = createEmptyEnrollmentDraftFormData('grade-2c');
  form.studentName = 'Enzo Gabriel da Silva Braga';

  const saved = await saveEnrollmentDraft({
    authUid: 'uid-resp-1',
    wizardOpen: true,
    currentStep: 1,
    formData: form,
    options: { idbFactory: idbSession1, nowMs: 1_700_000_000_000 },
  });

  assert.equal(saved.ok, true);
  assert.equal(saved.record?.formData.studentName, 'Enzo Gabriel da Silva Braga');

  // Simula F5 / reload da página (novo factory lendo o mesmo disco)
  const idbAfterReload = createPersistentIndexedDbFactory(disk);
  const loaded = await loadEnrollmentDraft('uid-resp-1', {
    idbFactory: idbAfterReload,
    nowMs: 1_700_000_005_000,
  });

  assert.equal(loaded.ok, true);
  assert.ok(loaded.draft);
  assert.equal(loaded.draft.formData.studentName, 'Enzo Gabriel da Silva Braga');
  assert.equal(loaded.draft.currentStep, 1);
  assert.equal(loaded.draft.wizardOpen, true);
});

test('Teste 2 e 3: Fechar e reabrir navegador / reiniciar dispositivo preserva o rascunho por completo', async () => {
  const disk = new PersistentDiskBacking();
  const browserInstance1 = createPersistentIndexedDbFactory(disk);

  const form = createEmptyEnrollmentDraftFormData('grade-3a');
  form.studentName = 'Maria Clara Oliveira';
  form.studentBirthDate = '2018-05-14';
  form.guardianName = 'Ana Paula Oliveira';
  form.guardianCpf = '123.456.789-01';
  form.dueDay = 15;
  form.bookOption = 'vista';
  form.imageAuth = 'autorizado';

  await saveEnrollmentDraft({
    authUid: null, // visitante sem login
    wizardOpen: true,
    currentStep: 3,
    formData: form,
    options: { idbFactory: browserInstance1, nowMs: 1_700_000_000_000 },
  });

  // Simula fechamento completo + reinício do dispositivo (nova sessão após 2 horas)
  const browserAfterReboot = createPersistentIndexedDbFactory(disk);
  const loaded = await loadEnrollmentDraft(null, {
    idbFactory: browserAfterReboot,
    nowMs: 1_700_000_000_000 + 2 * 60 * 60 * 1000,
  });

  assert.equal(loaded.ok, true);
  assert.ok(loaded.draft);
  assert.equal(loaded.draft.currentStep, 3);
  assert.equal(loaded.draft.formData.studentName, 'Maria Clara Oliveira');
  assert.equal(loaded.draft.formData.selectedGradeId, 'grade-3a');
  assert.equal(loaded.draft.formData.dueDay, 15);
  assert.equal(loaded.draft.formData.bookOption, 'vista');
  assert.equal(loaded.draft.formData.imageAuth, 'autorizado');
});

test('Teste 4: Preencher todas as seis etapas e verificar recuperação integral de cada etapa', async () => {
  const disk = new PersistentDiskBacking();
  const idb = createPersistentIndexedDbFactory(disk);

  const form = createEmptyEnrollmentDraftFormData('grade-6a');
  // Etapa 1
  form.studentName = 'Lucas Pereira Santos';
  form.studentBirthDate = '2015-09-22';
  form.studentCpf = '111.222.333-44';
  // Etapa 2
  form.guardianName = 'Carlos Pereira Santos';
  form.guardianRelationship = 'Pai';
  form.guardianNationality = 'Brasileira';
  form.guardianCivilStatus = 'Casado';
  form.guardianProfession = 'Engenheiro';
  form.guardianCpf = '999.888.777-66';
  form.guardianRg = '12.345.678-9';
  form.guardianEmail = 'carlos@exemplo.com';
  form.guardianAddress = 'Rua das Flores, 120';
  form.guardianNeighborhood = 'Centro';
  form.guardianCityState = 'Rio de Janeiro/RJ';
  form.guardianCep = '20000-000';
  form.guardianPhoneFather = '(21) 99999-8888';
  form.guardianPhoneMother = '(21) 98888-7777';
  form.altContact1Name = 'Tia Márcia (21) 97777-6666';
  // Etapa 3
  form.dueDay = 20;
  form.bookOption = 'parcelado';
  form.bookInstallmentsCount = 12;
  form.imageAuth = 'nao_autorizado';
  // Etapa 4
  form.documents = [
    { docType: 'Certidão de Nascimento ou RG do Aluno', previousFileName: 'certidao.pdf', previousFileSizeKb: 420, uploadedToSupabase: false },
    { docType: 'CPF e Documento com Foto do Responsável', previousFileName: 'rg_pai.png', previousFileSizeKb: 310, uploadedToSupabase: false },
    { docType: 'Comprovante de Residência e Carteira de Vacinação Atualizada', previousFileName: 'comp_res.pdf', previousFileSizeKb: 512, uploadedToSupabase: false },
  ];
  // Etapa 5 e 6
  form.contractReadConfirmed = true;
  form.formalizationDeclaration = true;
  form.lgpdConsent = true;

  await saveEnrollmentDraft({
    authUid: 'uid-six-steps',
    wizardOpen: true,
    currentStep: 6,
    formData: form,
    options: { idbFactory: idb, nowMs: 1_700_000_000_000 },
  });

  const reloaded = await loadEnrollmentDraft('uid-six-steps', {
    idbFactory: createPersistentIndexedDbFactory(disk),
    nowMs: 1_700_000_010_000,
  });

  assert.equal(reloaded.ok, true);
  assert.ok(reloaded.draft);
  assert.equal(reloaded.draft.currentStep, 6);
  assert.deepEqual(reloaded.draft.completedSteps, [1, 2, 3, 4, 5, 6]);
  assert.equal(reloaded.draft.formData.guardianProfession, 'Engenheiro');
  assert.equal(reloaded.draft.formData.dueDay, 20);
  assert.equal(reloaded.draft.formData.imageAuth, 'nao_autorizado');
  assert.equal(reloaded.draft.formData.contractReadConfirmed, true);
  assert.equal(reloaded.draft.formData.formalizationDeclaration, true);
});

test('Teste 5: Recuperação após vários dias simulados e validade padrão de 365 dias', async () => {
  const disk = new PersistentDiskBacking();
  const t0 = 1_700_000_000_000;
  const dayMs = 24 * 60 * 60 * 1000;
  assert.equal(ENROLLMENT_DRAFT_TTL_DAYS, 365);

  const form = createEmptyEnrollmentDraftFormData('grade-1a');
  form.studentName = 'Helena Costa';

  await saveEnrollmentDraft({
    authUid: 'uid-ttl',
    wizardOpen: true,
    currentStep: 2,
    formData: form,
    options: { idbFactory: createPersistentIndexedDbFactory(disk), nowMs: t0 },
  });

  // 30 dias depois: ainda válido e não apagado
  const after30Days = await loadEnrollmentDraft('uid-ttl', {
    idbFactory: createPersistentIndexedDbFactory(disk),
    nowMs: t0 + 30 * dayMs,
  });
  assert.ok(after30Days.draft);
  assert.equal(after30Days.draft.formData.studentName, 'Helena Costa');

  // 364 dias depois: ainda válido (validade de 365 dias)
  const after364Days = await loadEnrollmentDraft('uid-ttl', {
    idbFactory: createPersistentIndexedDbFactory(disk),
    nowMs: t0 + 364 * dayMs,
  });
  assert.ok(after364Days.draft);

  // 366 dias depois: expirado após 365 dias
  const after366Days = await loadEnrollmentDraft('uid-ttl', {
    idbFactory: createPersistentIndexedDbFactory(disk),
    nowMs: t0 + ENROLLMENT_DRAFT_TTL_MS + dayMs,
  });
  assert.equal(after366Days.draft, null);
  assert.equal(after366Days.expired, true);
});

test('Teste 6: Funciona em perda temporária de conexão (offline) usando apenas IndexedDB local', async () => {
  const disk = new PersistentDiskBacking();
  const idb = createPersistentIndexedDbFactory(disk);

  // Simula ausência de rede global garantindo que nenhum fetch seja acionado
  const originalFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('Sem conexão com a internet');
  }) as typeof fetch;

  try {
    const form = createEmptyEnrollmentDraftFormData('grade-4b');
    form.studentName = 'Pedro Offline';
    form.dueDay = 25;

    const saved = await saveEnrollmentDraft({
      authUid: 'uid-offline',
      wizardOpen: true,
      currentStep: 3,
      formData: form,
      options: { idbFactory: idb, nowMs: 1_700_000_000_000 },
    });
    assert.equal(saved.ok, true);

    const loaded = await loadEnrollmentDraft('uid-offline', {
      idbFactory: createPersistentIndexedDbFactory(disk),
      nowMs: 1_700_000_001_000,
    });
    assert.ok(loaded.draft);
    assert.equal(loaded.draft.formData.studentName, 'Pedro Offline');
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Teste 7: Proteção contra sobrescrita vazia e exclusão voluntária do rascunho', async () => {
  const disk = new PersistentDiskBacking();
  const idb = createPersistentIndexedDbFactory(disk);

  const populated = createEmptyEnrollmentDraftFormData('grade-1');
  populated.studentName = 'Sophia Alves';
  await saveEnrollmentDraft({
    authUid: 'uid-del',
    wizardOpen: true,
    currentStep: 2,
    formData: populated,
    options: { idbFactory: idb, nowMs: 1_700_000_000_000 },
  });

  // Tentativa de salvar formulário vazio NÃO deve sobrescrever o rascunho existente
  const emptyForm = createEmptyEnrollmentDraftFormData('grade-1');
  assert.equal(
    hasMeaningfulDraftData(emptyForm, 1, { defaultGradeId: 'grade-1' }),
    false
  );
  const emptyAttempt = await saveEnrollmentDraft({
    authUid: 'uid-del',
    wizardOpen: false,
    currentStep: 1,
    formData: emptyForm,
    baselineProfile: { defaultGradeId: 'grade-1' },
    options: { idbFactory: idb, nowMs: 1_700_000_001_000 },
  });
  assert.equal(emptyAttempt.skippedEmpty, true);

  const stillIntact = await loadEnrollmentDraft('uid-del', {
    idbFactory: idb,
    nowMs: 1_700_000_002_000,
  });
  assert.equal(stillIntact.draft?.formData.studentName, 'Sophia Alves');

  // Exclusão voluntária remove com segurança
  const deleted = await deleteEnrollmentDraft('uid-del', { idbFactory: idb });
  assert.equal(deleted.ok, true);

  const afterDelete = await loadEnrollmentDraft('uid-del', {
    idbFactory: idb,
    nowMs: 1_700_000_003_000,
  });
  assert.equal(afterDelete.draft, null);
});

test('Teste 8: Separação estrita de rascunhos entre contas diferentes e visitante sem login', async () => {
  const disk = new PersistentDiskBacking();
  const idb = createPersistentIndexedDbFactory(disk);

  assert.equal(getEnrollmentDraftOwnerScope('conta-A'), 'user:conta-A');
  assert.equal(getEnrollmentDraftOwnerScope('conta-B'), 'user:conta-B');
  assert.equal(getEnrollmentDraftOwnerScope(null), 'guest:local');
  assert.notEqual(buildEnrollmentDraftKey('conta-A'), buildEnrollmentDraftKey('conta-B'));

  const formA = createEmptyEnrollmentDraftFormData('grade-a');
  formA.studentName = 'Aluno da Conta A';
  formA.guardianCpf = '111.111.111-11';
  await saveEnrollmentDraft({
    authUid: 'conta-A',
    wizardOpen: true,
    currentStep: 2,
    formData: formA,
    options: { idbFactory: idb },
  });

  const formB = createEmptyEnrollmentDraftFormData('grade-b');
  formB.studentName = 'Aluno da Conta B';
  await saveEnrollmentDraft({
    authUid: 'conta-B',
    wizardOpen: true,
    currentStep: 3,
    formData: formB,
    options: { idbFactory: idb },
  });

  const loadedA = await loadEnrollmentDraft('conta-A', { idbFactory: idb });
  const loadedB = await loadEnrollmentDraft('conta-B', { idbFactory: idb });
  const loadedGuest = await loadEnrollmentDraft(null, { idbFactory: idb });

  assert.equal(loadedA.draft?.formData.studentName, 'Aluno da Conta A');
  assert.equal(loadedB.draft?.formData.studentName, 'Aluno da Conta B');
  assert.equal(loadedGuest.draft, null);
});

test('Teste 9: Rascunhos locais nunca são tratados ou confirmados como matrículas concluídas', async () => {
  const disk = new PersistentDiskBacking();
  const idb = createPersistentIndexedDbFactory(disk);

  const form = createEmptyEnrollmentDraftFormData('grade-1');
  form.studentName = 'Estudante Rascunho';

  const saved = await saveEnrollmentDraft({
    authUid: 'uid-check',
    wizardOpen: true,
    currentStep: 5,
    formData: form,
    options: { idbFactory: idb, nowMs: 1_700_000_000_000 },
  });

  assert.equal(saved.record?.isLocalDraftOnly, true);
  assert.equal(saved.record?.submittedToSupabase, false);
});

test('Teste 10: Documentos anexados na Etapa 4 não forjam recuperação local e preservam vínculos autorizados no Supabase', () => {
  const ownerUid = '17b4e9b5-d399-4882-980c-e7694eb836c0';
  const uploadedPath = `${ownerUid}/enr-1732640000000-a1b2/11111111-2222-4333-8444-555555555555.pdf`;

  const stateBeforeReload: WizardDocFileState[] = [
    {
      docType: 'Certidão de Nascimento ou RG do Aluno',
      file: { name: 'certidao_local.pdf', size: 204800 } as unknown as File,
      fileName: 'certidao_local.pdf',
      fileSizeKb: 200,
    },
    {
      docType: 'CPF e Documento com Foto do Responsável',
      fileName: 'doc_resp_supabase.pdf',
      fileSizeKb: 350,
      uploadedItem: {
        docId: 'doc-1',
        docType: 'CPF e Documento com Foto do Responsável',
        fileName: 'doc_resp_supabase.pdf',
        fileSizeKb: 350,
        bucket: ENROLLMENT_DOCS_BUCKET,
        storagePath: uploadedPath,
        uploadedAt: '2026-11-26T12:00:00.000Z',
        verified: true,
      },
    },
    ...createEmptyDocSlots().slice(2),
  ];

  // Ao persistir rascunho: nenhum binário File local é armazenado
  const sanitized = sanitizeDocSlotsForDraftPersistence(stateBeforeReload, ownerUid);
  assert.equal(sanitized[0].uploadedToSupabase, false);
  assert.equal(sanitized[0].previousFileName, 'certidao_local.pdf');
  assert.equal(sanitized[0].uploadedItem, undefined);
  assert.equal(sanitized[1].uploadedToSupabase, true);
  assert.equal(sanitized[1].uploadedItem?.storagePath, uploadedPath);

  // Na recuperação pelo próprio titular:
  const restoredForOwner = restoreDocSlotsFromDraft(sanitized, ownerUid);
  // Documento local NÃO enviado -> exige nova seleção e NÃO finge estar anexado
  assert.equal(restoredForOwner[0].file, undefined);
  assert.equal(restoredForOwner[0].fileName, '');
  assert.equal(restoredForOwner[0].needsReselection, true);
  assert.equal(restoredForOwner[0].previousFileName, 'certidao_local.pdf');

  // Documento JÁ enviado ao Supabase -> vínculo preservado e acesso autorizado
  assert.equal(restoredForOwner[1].uploadedItem?.storagePath, uploadedPath);
  assert.equal(restoredForOwner[1].needsReselection, false);
  assert.equal(
    canActorAccessDocument({
      actorUid: ownerUid,
      actorRole: 'responsavel',
      enrollmentGuardianUid: ownerUid,
      action: 'view',
    }).allowed,
    true
  );

  // Outra conta tentando restaurar: vínculo ao Supabase do titular original é bloqueado!
  const restoredForOtherUser = restoreDocSlotsFromDraft(sanitized, 'outro-uid-99999999');
  assert.equal(restoredForOtherUser[1].uploadedItem, undefined);
  assert.equal(
    canActorAccessDocument({
      actorUid: 'outro-uid-99999999',
      actorRole: 'responsavel',
      enrollmentGuardianUid: ownerUid,
      action: 'view',
    }).allowed,
    false
  );
});
