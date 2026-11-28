import { UploadedDocumentItem } from '../types/iest';
import {
  ENROLLMENT_DOCS_BUCKET,
  assertStoragePathNoPii,
  normalizeEnrollmentStoragePath,
} from './enrollmentStorage';

export const ENROLLMENT_DRAFT_DB_NAME = 'iest_enrollment_drafts_db';
export const ENROLLMENT_DRAFT_DB_VERSION = 1;
export const ENROLLMENT_DRAFT_STORE_NAME = 'drafts';
export const ENROLLMENT_DRAFT_SCHEMA_VERSION = 1;
export const ENROLLMENT_DRAFT_TTL_DAYS = 365;
export const ENROLLMENT_DRAFT_TTL_MS = ENROLLMENT_DRAFT_TTL_DAYS * 24 * 60 * 60 * 1000;
export const DEFAULT_ENROLLMENT_DRAFT_SLOT_ID = 'enrollment-2027';

export const DEFAULT_REQUIRED_DOC_TYPES = [
  'Certidão de Nascimento ou RG do Aluno',
  'CPF e Documento com Foto do Responsável',
  'Comprovante de Residência e Carteira de Vacinação Atualizada',
] as const;

export interface EnrollmentDraftDocSlot {
  docType: string;
  previousFileName?: string;
  previousFileSizeKb?: number;
  uploadedToSupabase: boolean;
  uploadedItem?: UploadedDocumentItem;
}

export interface WizardDocFileState {
  docType: string;
  file?: File;
  fileName: string;
  fileSizeKb: number;
  uploadedItem?: UploadedDocumentItem;
  needsReselection?: boolean;
  previousFileName?: string;
  previousFileSizeKb?: number;
}

export type StudentEnrollmentOrigin = 'returning' | 'new';

export interface EnrollmentDraftFormData {
  // Etapa 1: Identificação do estudante
  studentName: string;
  studentBirthDate: string;
  studentCpf: string;
  selectedGradeId: string;
  studentOrigin: StudentEnrollmentOrigin | '';

  // Etapa 2: Dados do responsável legal e financeiro
  guardianName: string;
  guardianRelationship: 'Pai' | 'Mãe' | 'Tutor(a)' | 'Guardião(ã) legal' | 'Outro';
  guardianNationality: string;
  guardianCivilStatus: string;
  guardianProfession: string;
  guardianCpf: string;
  guardianRg: string;
  guardianEmail: string;
  guardianAddress: string;
  guardianNeighborhood: string;
  guardianCityState: string;
  guardianCep: string;
  guardianPhoneFather: string;
  guardianPhoneMother: string;
  altContact1Name: string;
  altContact1Phone: string;
  altContact2Name: string;
  altContact2Phone: string;

  // Etapa 3: Escolhas financeiras e contratuais
  dueDay: 10 | 15 | 20 | 25;
  bookOption: 'vista' | 'parcelado' | 'externo';
  bookInstallmentsCount: number;
  imageAuth: 'pendente' | 'autorizado' | 'nao_autorizado';
  medicalNotes: string;
  emergencyContact: string;

  // Etapa 4: Documentos obrigatórios (somente metadados seguros / vínculos já no Supabase)
  documents: EnrollmentDraftDocSlot[];

  // Etapas 5 e 6: Contrato oficial 2027 e formalização eletrônica
  contractReadConfirmed: boolean;
  formalizationDeclaration: boolean;
  lgpdConsent: boolean;
}

export interface EnrollmentDraftRecord {
  draftKey: string;
  draftId: string;
  ownerScope: string;
  ownerUid: string | null;
  isAuthenticatedOwner: boolean;
  schemaVersion: number;
  isLocalDraftOnly: true;
  submittedToSupabase: false;
  wizardOpen: boolean;
  currentStep: 1 | 2 | 3 | 4 | 5 | 6;
  completedSteps: Array<1 | 2 | 3 | 4 | 5 | 6>;
  formData: EnrollmentDraftFormData;
  createdAt: string;
  createdAtMs: number;
  updatedAt: string;
  updatedAtMs: number;
  expiresAt: string;
  expiresAtMs: number;
}

export interface EnrollmentDraftStorageOptions {
  idbFactory?: IDBFactory | null;
  nowMs?: number;
  slotId?: string;
}

export function createEmptyDocSlots(): WizardDocFileState[] {
  return DEFAULT_REQUIRED_DOC_TYPES.map((docType) => ({
    docType,
    file: undefined,
    fileName: '',
    fileSizeKb: 0,
    uploadedItem: undefined,
    needsReselection: false,
    previousFileName: undefined,
    previousFileSizeKb: undefined,
  }));
}

export function createEmptyEnrollmentDraftFormData(defaultGradeId = ''): EnrollmentDraftFormData {
  return {
    studentName: '',
    studentBirthDate: '',
    studentCpf: '',
    selectedGradeId: defaultGradeId,
    studentOrigin: '',
    guardianName: '',
    guardianRelationship: 'Mãe',
    guardianNationality: '',
    guardianCivilStatus: '',
    guardianProfession: '',
    guardianCpf: '',
    guardianRg: '',
    guardianEmail: '',
    guardianAddress: '',
    guardianNeighborhood: '',
    guardianCityState: '',
    guardianCep: '',
    guardianPhoneFather: '',
    guardianPhoneMother: '',
    altContact1Name: '',
    altContact1Phone: '',
    altContact2Name: '',
    altContact2Phone: '',
    dueDay: 10,
    bookOption: 'parcelado',
    bookInstallmentsCount: 12,
    imageAuth: 'pendente',
    medicalNotes: '',
    emergencyContact: '',
    documents: DEFAULT_REQUIRED_DOC_TYPES.map((docType) => ({
      docType,
      uploadedToSupabase: false,
    })),
    contractReadConfirmed: false,
    formalizationDeclaration: false,
    lgpdConsent: true,
  };
}

export function getEnrollmentDraftOwnerScope(authUid?: string | null): string {
  const clean = (authUid || '').trim();
  return clean ? `user:${clean}` : 'guest:local';
}

export function buildEnrollmentDraftKey(
  authUid?: string | null,
  slotId = DEFAULT_ENROLLMENT_DRAFT_SLOT_ID
): string {
  const cleanSlot = (slotId || DEFAULT_ENROLLMENT_DRAFT_SLOT_ID).trim();
  return `${getEnrollmentDraftOwnerScope(authUid)}::${cleanSlot}`;
}

function generateDraftUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const rand = Math.random().toString(16).slice(2, 14).padEnd(12, '0');
  const time = Date.now().toString(16).padStart(12, '0').slice(-12);
  return `${time.slice(0, 8)}-${time.slice(8, 12)}-4000-8000-${rand}`;
}

export function isValidUploadedDocumentLink(
  item: UploadedDocumentItem | undefined,
  authUid?: string | null
): item is UploadedDocumentItem {
  if (!item || !authUid || !item.storagePath) return false;
  const cleanUid = authUid.trim();
  const normalizedPath = normalizeEnrollmentStoragePath(item.storagePath);
  if (!normalizedPath.startsWith(`${cleanUid}/`)) return false;
  if (item.bucket && item.bucket !== ENROLLMENT_DOCS_BUCKET) return false;
  return assertStoragePathNoPii(normalizedPath);
}

/**
 * Nunca persiste File/Blob binário no IndexedDB local.
 * Preserva apenas metadados informativos de arquivos locais não enviados
 * ou o vínculo autorizado de documentos já enviados ao Supabase Storage.
 */
export function sanitizeDocSlotsForDraftPersistence(
  slots: WizardDocFileState[],
  authUid?: string | null
): EnrollmentDraftDocSlot[] {
  const sourceSlots =
    Array.isArray(slots) && slots.length > 0 ? slots : createEmptyDocSlots();

  return sourceSlots.map((slot) => {
    if (isValidUploadedDocumentLink(slot.uploadedItem, authUid)) {
      return {
        docType: slot.docType,
        previousFileName: slot.uploadedItem.fileName,
        previousFileSizeKb: slot.uploadedItem.fileSizeKb,
        uploadedToSupabase: true,
        uploadedItem: {
          ...slot.uploadedItem,
          bucket: ENROLLMENT_DOCS_BUCKET,
          storagePath: normalizeEnrollmentStoragePath(slot.uploadedItem.storagePath),
        },
      };
    }

    const rememberedName = (slot.file?.name || slot.fileName || slot.previousFileName || '').trim();
    const rememberedKb = slot.file
      ? Math.max(1, Math.round(slot.file.size / 1024))
      : slot.fileSizeKb || slot.previousFileSizeKb || 0;

    return {
      docType: slot.docType,
      previousFileName: rememberedName || undefined,
      previousFileSizeKb: rememberedKb > 0 ? rememberedKb : undefined,
      uploadedToSupabase: false,
      uploadedItem: undefined,
    };
  });
}

/**
 * Restaura os slots da Etapa 4 com transparência total:
 * - Se já enviado ao Supabase e pertencente à conta ativa, mantém o vínculo autorizado.
 * - Se ainda não enviado, NÃO simula arquivo anexado; sinaliza explicitamente para re-seleção.
 */
export function restoreDocSlotsFromDraft(
  draftSlots: EnrollmentDraftDocSlot[] | undefined,
  activeAuthUid?: string | null
): WizardDocFileState[] {
  if (!Array.isArray(draftSlots) || draftSlots.length === 0) {
    return createEmptyDocSlots();
  }

  return DEFAULT_REQUIRED_DOC_TYPES.map((defaultType, idx) => {
    const matched =
      draftSlots.find((s) => s.docType === defaultType) || draftSlots[idx];
    if (!matched) {
      return {
        docType: defaultType,
        file: undefined,
        fileName: '',
        fileSizeKb: 0,
        uploadedItem: undefined,
        needsReselection: false,
      };
    }

    if (
      matched.uploadedToSupabase &&
      isValidUploadedDocumentLink(matched.uploadedItem, activeAuthUid)
    ) {
      return {
        docType: matched.docType || defaultType,
        file: undefined,
        fileName: matched.uploadedItem.fileName,
        fileSizeKb: matched.uploadedItem.fileSizeKb,
        uploadedItem: matched.uploadedItem,
        needsReselection: false,
        previousFileName: matched.uploadedItem.fileName,
        previousFileSizeKb: matched.uploadedItem.fileSizeKb,
      };
    }

    const prevName = (matched.previousFileName || '').trim();
    return {
      docType: matched.docType || defaultType,
      file: undefined,
      fileName: '',
      fileSizeKb: 0,
      uploadedItem: undefined,
      needsReselection: Boolean(prevName),
      previousFileName: prevName || undefined,
      previousFileSizeKb: matched.previousFileSizeKb,
    };
  });
}

export function validateStudentOriginSelection(
  origin: unknown
): origin is StudentEnrollmentOrigin {
  return origin === 'returning' || origin === 'new';
}

export function filterFilesForEnrollmentSubmission<
  T extends {
    docType: string;
    file?: File;
    fileName: string;
    fileSizeKb: number;
    uploadedItem?: UploadedDocumentItem;
  },
>(params: {
  studentOrigin?: StudentEnrollmentOrigin | '';
  files?: T[] | null;
  authUid?: string | null;
}): { ok: true; filesToProcess: T[] } | { ok: false; error: string; filesToProcess: [] } {
  const isReturning = params.studentOrigin === 'returning';
  const rawFiles = Array.isArray(params.files) ? params.files : [];

  const hasValidAttachedOrLinkedFile = (item: T): boolean => {
    const hasBrowserFile =
      typeof File !== 'undefined' ? item.file instanceof File : Boolean(item.file);
    return hasBrowserFile || isValidUploadedDocumentLink(item.uploadedItem, params.authUid);
  };

  if (isReturning) {
    // Aluno antigo ou atual: documentos opcionais; processa apenas o que foi voluntariamente anexado.
    return {
      ok: true,
      filesToProcess: rawFiles.filter(hasValidAttachedOrLinkedFile),
    };
  }

  // Aluno novo: exige todos os documentos obrigatórios anexados com arquivo real ou vínculo válido.
  if (rawFiles.length === 0 || rawFiles.some((f) => !hasValidAttachedOrLinkedFile(f))) {
    return {
      ok: false,
      error:
        'Todos os documentos obrigatórios devem ser anexados com arquivos reais (PDF, PNG, JPG ou WEBP até 5 MB) antes de concluir a matrícula.',
      filesToProcess: [],
    };
  }

  return { ok: true, filesToProcess: rawFiles };
}

export function parseEnrollmentStudentOrigin(enrollment?: {
  contractChoices?: string;
  evidenceSummary?: string;
  internalNotes?: string;
} | null): {
  origin: StudentEnrollmentOrigin | null;
  isReturningStudent: boolean | null;
  label: string;
} {
  if (!enrollment) {
    return { origin: null, isReturningStudent: null, label: 'Não informado' };
  }

  const tryExtract = (raw?: string): StudentEnrollmentOrigin | null => {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as {
        studentOrigin?: unknown;
        isReturningStudent?: unknown;
      };
      if (parsed.studentOrigin === 'returning' || parsed.isReturningStudent === true) {
        return 'returning';
      }
      if (parsed.studentOrigin === 'new' || parsed.isReturningStudent === false) {
        return 'new';
      }
    } catch {
      // ignore invalid JSON
    }
    return null;
  };

  const detected =
    tryExtract(enrollment.contractChoices) ||
    tryExtract(enrollment.evidenceSummary) ||
    (enrollment.internalNotes?.toLowerCase().includes('aluno antigo') ? 'returning' : null);

  if (detected === 'returning') {
    return {
      origin: 'returning',
      isReturningStudent: true,
      label: 'Aluno Antigo ou Atual (documentos opcionais)',
    };
  }
  if (detected === 'new') {
    return {
      origin: 'new',
      isReturningStudent: false,
      label: 'Aluno Novo (documentação obrigatória)',
    };
  }
  return {
    origin: null,
    isReturningStudent: null,
    label: 'Não especificado',
  };
}

export function computeCompletedSteps(
  formData: EnrollmentDraftFormData,
  currentStep: number
): Array<1 | 2 | 3 | 4 | 5 | 6> {
  const done: Array<1 | 2 | 3 | 4 | 5 | 6> = [];
  if (
    formData.studentName.trim().length >= 3 &&
    Boolean(formData.studentBirthDate) &&
    Boolean(formData.selectedGradeId) &&
    validateStudentOriginSelection(formData.studentOrigin)
  ) {
    done.push(1);
  }
  if (
    formData.guardianName.trim().length >= 3 &&
    formData.guardianCpf.trim().length >= 11 &&
    formData.guardianEmail.includes('@') &&
    formData.guardianAddress.trim().length > 0
  ) {
    done.push(2);
  }
  if (currentStep > 3 || formData.imageAuth !== 'pendente') {
    done.push(3);
  }
  if (
    formData.studentOrigin === 'returning'
      ? currentStep > 4 ||
        formData.contractReadConfirmed ||
        formData.documents.some((d) => d.uploadedToSupabase || Boolean(d.previousFileName))
      : formData.documents.length > 0 &&
        formData.documents.every((d) => d.uploadedToSupabase || Boolean(d.previousFileName))
  ) {
    done.push(4);
  }
  if (formData.contractReadConfirmed) {
    done.push(5);
  }
  if (formData.formalizationDeclaration) {
    done.push(6);
  }
  return done;
}

export function hasMeaningfulDraftData(
  formData: EnrollmentDraftFormData,
  currentStep: number,
  baselineProfile?: {
    name?: string;
    cpf?: string;
    phone?: string;
    email?: string;
    defaultGradeId?: string;
  }
): boolean {
  if (currentStep > 1) return true;
  if (formData.studentName.trim().length > 0) return true;
  if (formData.studentBirthDate.trim().length > 0) return true;
  if (formData.studentCpf.trim().length > 0) return true;
  if (validateStudentOriginSelection(formData.studentOrigin)) return true;
  if (
    baselineProfile?.defaultGradeId &&
    formData.selectedGradeId &&
    formData.selectedGradeId !== baselineProfile.defaultGradeId
  ) {
    return true;
  }

  const norm = (v?: string) => (v || '').trim();
  if (norm(formData.guardianName) !== norm(baselineProfile?.name) && norm(formData.guardianName).length > 0) {
    return true;
  }
  if (norm(formData.guardianCpf) !== norm(baselineProfile?.cpf) && norm(formData.guardianCpf).length > 0) {
    return true;
  }
  if (
    norm(formData.guardianPhoneFather) !== norm(baselineProfile?.phone) &&
    norm(formData.guardianPhoneFather).length > 0
  ) {
    return true;
  }
  if (norm(formData.guardianEmail) !== norm(baselineProfile?.email) && norm(formData.guardianEmail).length > 0) {
    return true;
  }

  if (
    formData.guardianNationality.trim() ||
    formData.guardianCivilStatus.trim() ||
    formData.guardianProfession.trim() ||
    formData.guardianRg.trim() ||
    formData.guardianAddress.trim() ||
    formData.guardianNeighborhood.trim() ||
    formData.guardianCityState.trim() ||
    formData.guardianCep.trim() ||
    formData.guardianPhoneMother.trim() ||
    formData.altContact1Name.trim() ||
    formData.altContact1Phone.trim() ||
    formData.altContact2Name.trim() ||
    formData.altContact2Phone.trim() ||
    formData.medicalNotes.trim() ||
    formData.emergencyContact.trim()
  ) {
    return true;
  }

  if (
    formData.dueDay !== 10 ||
    formData.bookOption !== 'parcelado' ||
    formData.imageAuth !== 'pendente' ||
    formData.contractReadConfirmed ||
    formData.formalizationDeclaration
  ) {
    return true;
  }

  if (
    formData.documents.some(
      (d) => d.uploadedToSupabase || Boolean(d.previousFileName)
    )
  ) {
    return true;
  }

  return false;
}

function clampStep(step: unknown): 1 | 2 | 3 | 4 | 5 | 6 {
  const num = Number(step);
  if (num >= 1 && num <= 6 && Number.isInteger(num)) {
    return num as 1 | 2 | 3 | 4 | 5 | 6;
  }
  return 1;
}

export function normalizeLoadedDraftRecord(
  raw: unknown,
  expectedOwnerScope: string,
  nowMs = Date.now()
): { status: 'valid'; record: EnrollmentDraftRecord } | { status: 'empty' | 'expired' | 'invalid' } {
  if (!raw || typeof raw !== 'object') {
    return { status: 'empty' };
  }

  const candidate = raw as Partial<EnrollmentDraftRecord>;
  if (candidate.ownerScope !== expectedOwnerScope) {
    return { status: 'invalid' };
  }

  if (candidate.submittedToSupabase !== false || candidate.isLocalDraftOnly !== true) {
    return { status: 'invalid' };
  }

  const expiresAtMs = Number(candidate.expiresAtMs || 0);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) {
    return { status: 'expired' };
  }

  const rawForm = candidate.formData as Partial<EnrollmentDraftFormData> | undefined;
  if (!rawForm || typeof rawForm !== 'object') {
    return { status: 'invalid' };
  }

  const base = createEmptyEnrollmentDraftFormData(rawForm.selectedGradeId || '');
  const allowedDueDays = new Set([10, 15, 20, 25]);
  const allowedBookOpts = new Set(['vista', 'parcelado', 'externo']);
  const allowedImageAuth = new Set(['pendente', 'autorizado', 'nao_autorizado']);
  const allowedRel = new Set(['Pai', 'Mãe', 'Tutor(a)', 'Guardião(ã) legal', 'Outro']);

  const normalizedForm: EnrollmentDraftFormData = {
    ...base,
    studentName: String(rawForm.studentName || ''),
    studentBirthDate: String(rawForm.studentBirthDate || ''),
    studentCpf: String(rawForm.studentCpf || ''),
    selectedGradeId: String(rawForm.selectedGradeId || ''),
    studentOrigin: validateStudentOriginSelection(rawForm.studentOrigin)
      ? rawForm.studentOrigin
      : '',
    guardianName: String(rawForm.guardianName || ''),
    guardianRelationship: allowedRel.has(String(rawForm.guardianRelationship))
      ? (rawForm.guardianRelationship as EnrollmentDraftFormData['guardianRelationship'])
      : 'Mãe',
    guardianNationality: String(rawForm.guardianNationality || ''),
    guardianCivilStatus: String(rawForm.guardianCivilStatus || ''),
    guardianProfession: String(rawForm.guardianProfession || ''),
    guardianCpf: String(rawForm.guardianCpf || ''),
    guardianRg: String(rawForm.guardianRg || ''),
    guardianEmail: String(rawForm.guardianEmail || ''),
    guardianAddress: String(rawForm.guardianAddress || ''),
    guardianNeighborhood: String(rawForm.guardianNeighborhood || ''),
    guardianCityState: String(rawForm.guardianCityState || ''),
    guardianCep: String(rawForm.guardianCep || ''),
    guardianPhoneFather: String(rawForm.guardianPhoneFather || ''),
    guardianPhoneMother: String(rawForm.guardianPhoneMother || ''),
    altContact1Name: String(rawForm.altContact1Name || ''),
    altContact1Phone: String(rawForm.altContact1Phone || ''),
    altContact2Name: String(rawForm.altContact2Name || ''),
    altContact2Phone: String(rawForm.altContact2Phone || ''),
    dueDay: allowedDueDays.has(Number(rawForm.dueDay))
      ? (Number(rawForm.dueDay) as 10 | 15 | 20 | 25)
      : 10,
    bookOption: allowedBookOpts.has(String(rawForm.bookOption))
      ? (rawForm.bookOption as 'vista' | 'parcelado' | 'externo')
      : 'parcelado',
    bookInstallmentsCount: Number(rawForm.bookInstallmentsCount) || 12,
    imageAuth: allowedImageAuth.has(String(rawForm.imageAuth))
      ? (rawForm.imageAuth as 'pendente' | 'autorizado' | 'nao_autorizado')
      : 'pendente',
    medicalNotes: String(rawForm.medicalNotes || ''),
    emergencyContact: String(rawForm.emergencyContact || ''),
    documents: Array.isArray(rawForm.documents)
      ? rawForm.documents.map((d) => ({
          docType: String(d?.docType || ''),
          previousFileName: d?.previousFileName ? String(d.previousFileName) : undefined,
          previousFileSizeKb:
            typeof d?.previousFileSizeKb === 'number' ? d.previousFileSizeKb : undefined,
          uploadedToSupabase: Boolean(d?.uploadedToSupabase),
          uploadedItem:
            d?.uploadedToSupabase && d?.uploadedItem
              ? d.uploadedItem
              : undefined,
        }))
      : base.documents,
    contractReadConfirmed: Boolean(rawForm.contractReadConfirmed),
    formalizationDeclaration: Boolean(rawForm.formalizationDeclaration),
    lgpdConsent: rawForm.lgpdConsent === undefined ? true : Boolean(rawForm.lgpdConsent),
  };

  const currentStep = clampStep(candidate.currentStep);
  const createdAtMs = Number(candidate.createdAtMs || nowMs);
  const updatedAtMs = Number(candidate.updatedAtMs || nowMs);

  return {
    status: 'valid',
    record: {
      draftKey: String(candidate.draftKey || `${expectedOwnerScope}::${DEFAULT_ENROLLMENT_DRAFT_SLOT_ID}`),
      draftId: String(candidate.draftId || generateDraftUuid()),
      ownerScope: expectedOwnerScope,
      ownerUid: candidate.ownerUid ? String(candidate.ownerUid) : null,
      isAuthenticatedOwner: Boolean(candidate.isAuthenticatedOwner),
      schemaVersion: Number(candidate.schemaVersion || ENROLLMENT_DRAFT_SCHEMA_VERSION),
      isLocalDraftOnly: true,
      submittedToSupabase: false,
      wizardOpen: candidate.wizardOpen !== false,
      currentStep,
      completedSteps: computeCompletedSteps(normalizedForm, currentStep),
      formData: normalizedForm,
      createdAt: String(candidate.createdAt || new Date(createdAtMs).toISOString()),
      createdAtMs,
      updatedAt: String(candidate.updatedAt || new Date(updatedAtMs).toISOString()),
      updatedAtMs,
      expiresAt: String(candidate.expiresAt || new Date(expiresAtMs).toISOString()),
      expiresAtMs,
    },
  };
}

function resolveIdbFactory(override?: IDBFactory | null): IDBFactory | null {
  if (override !== undefined) return override;
  if (typeof globalThis !== 'undefined' && 'indexedDB' in globalThis && globalThis.indexedDB) {
    return globalThis.indexedDB;
  }
  return null;
}

function openEnrollmentDraftDatabase(idbFactory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    try {
      const request = idbFactory.open(ENROLLMENT_DRAFT_DB_NAME, ENROLLMENT_DRAFT_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(ENROLLMENT_DRAFT_STORE_NAME)) {
          const store = db.createObjectStore(ENROLLMENT_DRAFT_STORE_NAME, {
            keyPath: 'draftKey',
          });
          store.createIndex('ownerScope', 'ownerScope', { unique: false });
          store.createIndex('updatedAtMs', 'updatedAtMs', { unique: false });
          store.createIndex('expiresAtMs', 'expiresAtMs', { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () =>
        reject(request.error || new Error('Não foi possível abrir o IndexedDB local.'));
      request.onblocked = () =>
        reject(new Error('Acesso ao banco local IndexedDB temporariamente bloqueado.'));
    } catch (err) {
      reject(err);
    }
  });
}

function idbGetRecord(db: IDBDatabase, key: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ENROLLMENT_DRAFT_STORE_NAME, 'readonly');
    const store = tx.objectStore(ENROLLMENT_DRAFT_STORE_NAME);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error || new Error('Falha ao ler rascunho no IndexedDB.'));
  });
}

function idbPutRecord(db: IDBDatabase, record: EnrollmentDraftRecord): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ENROLLMENT_DRAFT_STORE_NAME, 'readwrite');
    const store = tx.objectStore(ENROLLMENT_DRAFT_STORE_NAME);
    const req = store.put(record);
    let settled = false;
    tx.oncomplete = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    tx.onerror = () => {
      if (!settled) {
        settled = true;
        reject(tx.error || req.error || new Error('Falha ao gravar rascunho no IndexedDB.'));
      }
    };
    req.onerror = () => {
      if (!settled) {
        settled = true;
        reject(req.error || new Error('Falha ao gravar rascunho no IndexedDB.'));
      }
    };
  });
}

function idbDeleteRecord(db: IDBDatabase, key: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ENROLLMENT_DRAFT_STORE_NAME, 'readwrite');
    const store = tx.objectStore(ENROLLMENT_DRAFT_STORE_NAME);
    const req = store.delete(key);
    let settled = false;
    tx.oncomplete = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    tx.onerror = () => {
      if (!settled) {
        settled = true;
        reject(tx.error || req.error || new Error('Falha ao excluir rascunho do IndexedDB.'));
      }
    };
    req.onerror = () => {
      if (!settled) {
        settled = true;
        reject(req.error || new Error('Falha ao excluir rascunho do IndexedDB.'));
      }
    };
  });
}

export async function loadEnrollmentDraft(
  authUid?: string | null,
  options?: EnrollmentDraftStorageOptions
): Promise<{
  ok: boolean;
  draft: EnrollmentDraftRecord | null;
  expired?: boolean;
  error?: string;
}> {
  const idb = resolveIdbFactory(options?.idbFactory);
  if (!idb) {
    return {
      ok: false,
      draft: null,
      error: 'Armazenamento local IndexedDB indisponível neste navegador.',
    };
  }

  const nowMs = options?.nowMs ?? Date.now();
  const ownerScope = getEnrollmentDraftOwnerScope(authUid);
  const draftKey = buildEnrollmentDraftKey(authUid, options?.slotId);

  let db: IDBDatabase | null = null;
  try {
    db = await openEnrollmentDraftDatabase(idb);
    const raw = await idbGetRecord(db, draftKey);
    const normalized = normalizeLoadedDraftRecord(raw, ownerScope, nowMs);

    if (normalized.status === 'valid') {
      return { ok: true, draft: normalized.record };
    }
    if (normalized.status === 'expired') {
      await idbDeleteRecord(db, draftKey).catch(() => undefined);
      return { ok: true, draft: null, expired: true };
    }
    if (normalized.status === 'invalid') {
      await idbDeleteRecord(db, draftKey).catch(() => undefined);
    }
    return { ok: true, draft: null };
  } catch {
    return {
      ok: false,
      draft: null,
      error: 'Não foi possível ler o rascunho salvo localmente.',
    };
  } finally {
    try {
      db?.close();
    } catch {
      // ignore close error
    }
  }
}

export async function saveEnrollmentDraft(params: {
  authUid?: string | null;
  wizardOpen: boolean;
  currentStep: 1 | 2 | 3 | 4 | 5 | 6;
  formData: EnrollmentDraftFormData;
  existingDraftId?: string;
  existingCreatedAtMs?: number;
  baselineProfile?: {
    name?: string;
    cpf?: string;
    phone?: string;
    email?: string;
    defaultGradeId?: string;
  };
  forceAllowIfExisting?: boolean;
  options?: EnrollmentDraftStorageOptions;
}): Promise<{
  ok: boolean;
  record?: EnrollmentDraftRecord;
  skippedEmpty?: boolean;
  error?: string;
}> {
  const idb = resolveIdbFactory(params.options?.idbFactory);
  if (!idb) {
    return {
      ok: false,
      error: 'Erro ao salvar. Armazenamento IndexedDB indisponível.',
    };
  }

  const nowMs = params.options?.nowMs ?? Date.now();
  const cleanUid = params.authUid?.trim() || null;
  const ownerScope = getEnrollmentDraftOwnerScope(cleanUid);
  const draftKey = buildEnrollmentDraftKey(cleanUid, params.options?.slotId);

  const meaningful = hasMeaningfulDraftData(
    params.formData,
    params.currentStep,
    params.baselineProfile
  );

  let db: IDBDatabase | null = null;
  try {
    db = await openEnrollmentDraftDatabase(idb);
    const existingRaw = await idbGetRecord(db, draftKey);
    const existingNormalized = normalizeLoadedDraftRecord(existingRaw, ownerScope, nowMs);

    // Proteção explícita: nunca sobrescrever um rascunho existente com formulário vazio
    if (!meaningful) {
      if (existingNormalized.status === 'valid' || !params.forceAllowIfExisting) {
        return { ok: true, skippedEmpty: true };
      }
    }

    const createdAtMs =
      params.existingCreatedAtMs ||
      (existingNormalized.status === 'valid' ? existingNormalized.record.createdAtMs : nowMs);
    const expiresAtMs = nowMs + ENROLLMENT_DRAFT_TTL_MS;
    const draftId =
      params.existingDraftId ||
      (existingNormalized.status === 'valid'
        ? existingNormalized.record.draftId
        : generateDraftUuid());

    const record: EnrollmentDraftRecord = {
      draftKey,
      draftId,
      ownerScope,
      ownerUid: cleanUid,
      isAuthenticatedOwner: Boolean(cleanUid),
      schemaVersion: ENROLLMENT_DRAFT_SCHEMA_VERSION,
      isLocalDraftOnly: true,
      submittedToSupabase: false,
      wizardOpen: params.wizardOpen,
      currentStep: clampStep(params.currentStep),
      completedSteps: computeCompletedSteps(params.formData, params.currentStep),
      formData: {
        ...params.formData,
        documents: params.formData.documents.map((d) => ({
          docType: d.docType,
          previousFileName: d.previousFileName,
          previousFileSizeKb: d.previousFileSizeKb,
          uploadedToSupabase:
            d.uploadedToSupabase && isValidUploadedDocumentLink(d.uploadedItem, cleanUid),
          uploadedItem:
            d.uploadedToSupabase && isValidUploadedDocumentLink(d.uploadedItem, cleanUid)
              ? d.uploadedItem
              : undefined,
        })),
      },
      createdAt: new Date(createdAtMs).toISOString(),
      createdAtMs,
      updatedAt: new Date(nowMs).toISOString(),
      updatedAtMs: nowMs,
      expiresAt: new Date(expiresAtMs).toISOString(),
      expiresAtMs,
    };

    await idbPutRecord(db, record);
    return { ok: true, record };
  } catch {
    return {
      ok: false,
      error: 'Erro ao salvar. Tente novamente.',
    };
  } finally {
    try {
      db?.close();
    } catch {
      // ignore close error
    }
  }
}

export async function deleteEnrollmentDraft(
  authUid?: string | null,
  options?: EnrollmentDraftStorageOptions
): Promise<{ ok: boolean; error?: string }> {
  const idb = resolveIdbFactory(options?.idbFactory);
  if (!idb) {
    return {
      ok: false,
      error: 'Armazenamento local IndexedDB indisponível.',
    };
  }

  const draftKey = buildEnrollmentDraftKey(authUid, options?.slotId);
  let db: IDBDatabase | null = null;
  try {
    db = await openEnrollmentDraftDatabase(idb);
    await idbDeleteRecord(db, draftKey);
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Não foi possível excluir o rascunho local.',
    };
  } finally {
    try {
      db?.close();
    } catch {
      // ignore close error
    }
  }
}
