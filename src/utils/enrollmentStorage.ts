import type { UserRole, EnrollmentStatus } from './iestRules';

export const ENROLLMENT_DOCS_BUCKET = 'enrollment-docs';
export const ENROLLMENT_DOC_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
export const ENROLLMENT_SIGNED_URL_TTL_SECONDS = 120; // 2 minutos

export const ALLOWED_ENROLLMENT_EXTENSIONS = ['pdf', 'png', 'jpg', 'jpeg', 'webp'] as const;
export const ALLOWED_ENROLLMENT_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export type AllowedEnrollmentExtension = (typeof ALLOWED_ENROLLMENT_EXTENSIONS)[number];
export type AllowedEnrollmentMime = (typeof ALLOWED_ENROLLMENT_MIME_TYPES)[number];

const EXTENSION_TO_MIME: Record<AllowedEnrollmentExtension, AllowedEnrollmentMime> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

export function getExtensionFromFilename(filename: string): string {
  const clean = (filename || '').trim().split('?')[0].split('#')[0];
  const lastDot = clean.lastIndexOf('.');
  if (lastDot < 0 || lastDot === clean.length - 1) return '';
  return clean.slice(lastDot + 1).toLowerCase();
}

export function sanitizeDocumentDisplayName(filename: string): string {
  const base = (filename || 'documento').split(/[/\\]/).pop() || 'documento';
  const cleaned = base
    .normalize('NFKC')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .trim();
  return (cleaned || 'documento').slice(0, 120);
}

export function normalizeMimeType(rawMime?: string): string {
  const lower = (rawMime || '').trim().toLowerCase().split(';')[0];
  if (lower === 'image/jpg' || lower === 'image/pjpeg') return 'image/jpeg';
  return lower;
}

export function detectMimeFromMagicBytes(
  bytes: Uint8Array
): AllowedEnrollmentMime | null {
  if (!bytes || bytes.length < 4) return null;

  // PDF: %PDF-
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return 'application/pdf';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // WEBP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

export interface DocumentValidationResult {
  ok: boolean;
  error?: string;
  extension?: AllowedEnrollmentExtension;
  normalizedMime?: AllowedEnrollmentMime;
  sanitizedDisplayName?: string;
}

export function validateDocumentMetadataAndBytes(params: {
  fileName: string;
  mimeType?: string;
  sizeBytes: number;
  headerBytes?: Uint8Array;
}): DocumentValidationResult {
  const sanitizedDisplayName = sanitizeDocumentDisplayName(params.fileName);
  const ext = getExtensionFromFilename(sanitizedDisplayName);

  if (!ALLOWED_ENROLLMENT_EXTENSIONS.includes(ext as AllowedEnrollmentExtension)) {
    return {
      ok: false,
      error: `Formato ".${ext || 'desconhecido'}" não permitido para "${sanitizedDisplayName}". Envie apenas arquivos PDF, PNG, JPG/JPEG ou WEBP.`,
    };
  }
  const allowedExt = ext as AllowedEnrollmentExtension;
  const expectedMimeForExt = EXTENSION_TO_MIME[allowedExt];

  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    return {
      ok: false,
      error: `O arquivo "${sanitizedDisplayName}" está vazio ou inválido.`,
    };
  }

  if (params.sizeBytes > ENROLLMENT_DOC_MAX_BYTES) {
    const maxMb = (ENROLLMENT_DOC_MAX_BYTES / (1024 * 1024)).toFixed(0);
    return {
      ok: false,
      error: `O arquivo "${sanitizedDisplayName}" excede o limite máximo de ${maxMb} MB.`,
    };
  }

  const normalizedMime = normalizeMimeType(params.mimeType);
  if (
    normalizedMime &&
    !ALLOWED_ENROLLMENT_MIME_TYPES.includes(normalizedMime as AllowedEnrollmentMime)
  ) {
    return {
      ok: false,
      error: `Tipo MIME "${normalizedMime}" não permitido para "${sanitizedDisplayName}".`,
    };
  }

  if (normalizedMime && normalizedMime !== expectedMimeForExt) {
    return {
      ok: false,
      error: `Inconsistência detectada em "${sanitizedDisplayName}": a extensão .${allowedExt} não corresponde ao tipo informado (${normalizedMime}).`,
    };
  }

  if (params.headerBytes && params.headerBytes.length > 0) {
    const detectedMime = detectMimeFromMagicBytes(params.headerBytes);
    if (!detectedMime) {
      return {
        ok: false,
        error: `O conteúdo binário de "${sanitizedDisplayName}" não corresponde a um PDF ou imagem válida (PNG, JPEG ou WEBP).`,
      };
    }
    if (detectedMime !== expectedMimeForExt) {
      return {
        ok: false,
        error: `O conteúdo real de "${sanitizedDisplayName}" (${detectedMime}) não confere com a extensão .${allowedExt}.`,
      };
    }
  }

  return {
    ok: true,
    extension: allowedExt,
    normalizedMime: expectedMimeForExt,
    sanitizedDisplayName,
  };
}

export async function validateEnrollmentFileInBrowser(
  file: File
): Promise<DocumentValidationResult & { headerBytes?: Uint8Array; sha256?: string }> {
  if (!(file instanceof File)) {
    return { ok: false, error: 'Selecione um arquivo real válido para envio.' };
  }

  const headerSlice = await file.slice(0, 16).arrayBuffer();
  const headerBytes = new Uint8Array(headerSlice);
  const metaCheck = validateDocumentMetadataAndBytes({
    fileName: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
    headerBytes,
  });

  if (!metaCheck.ok) {
    return metaCheck;
  }

  let sha256: string | undefined;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const fullBuffer = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', fullBuffer);
    sha256 = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  return {
    ...metaCheck,
    headerBytes,
    sha256,
  };
}

function generateUuidV4Fallback(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const SAFE_UID_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const SAFE_ENROLLMENT_ID_RE = /^enr-[a-zA-Z0-9_-]{4,64}$/;
const PII_FREE_STORAGE_PATH_RE =
  /^[a-zA-Z0-9_-]{8,64}\/enr-[a-zA-Z0-9_-]{4,64}\/[0-9a-f-]{36}\.(pdf|png|jpg|jpeg|webp)$/;

/**
 * Gera caminho de armazenamento livre de PII (sem CPF, nome completo, e-mail ou nome original do arquivo).
 * Padrão: <ownerUid>/<enrollmentId>/<uuid>.<ext>
 */
export function buildPiiFreeEnrollmentStoragePath(params: {
  ownerUid: string;
  enrollmentId: string;
  extension: string;
  docUuid?: string;
}): string {
  const cleanUid = (params.ownerUid || '').trim();
  const cleanEnrollmentId = (params.enrollmentId || '').trim();
  const cleanExt = (params.extension || '').trim().toLowerCase().replace(/^\./, '');
  const cleanUuid = (params.docUuid || generateUuidV4Fallback()).trim().toLowerCase();

  if (!SAFE_UID_RE.test(cleanUid)) {
    throw new Error('Identificador do titular inválido para geração de caminho no Storage.');
  }
  if (!SAFE_ENROLLMENT_ID_RE.test(cleanEnrollmentId)) {
    throw new Error('Identificador de matrícula inválido para geração de caminho no Storage.');
  }
  if (!ALLOWED_ENROLLMENT_EXTENSIONS.includes(cleanExt as AllowedEnrollmentExtension)) {
    throw new Error('Extensão inválida para caminho no Storage.');
  }

  const candidate = `${cleanUid}/${cleanEnrollmentId}/${cleanUuid}.${cleanExt}`;
  if (!PII_FREE_STORAGE_PATH_RE.test(candidate)) {
    throw new Error('Caminho gerado não atende ao padrão seguro livre de PII.');
  }
  return candidate;
}

export function assertStoragePathNoPii(
  storagePath: string,
  sensitiveValues: string[] = []
): boolean {
  if (!PII_FREE_STORAGE_PATH_RE.test(storagePath)) {
    return false;
  }
  if (storagePath.includes('..')) {
    return false;
  }
  const lowerPath = storagePath.toLowerCase();
  for (const val of sensitiveValues) {
    const clean = (val || '').trim();
    if (!clean) continue;
    const digits = clean.replace(/\D/g, '');
    if (digits.length >= 6 && lowerPath.includes(digits)) {
      return false;
    }
    const tokens = clean
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    for (const token of tokens) {
      if (lowerPath.includes(token)) {
        return false;
      }
    }
  }
  return true;
}

export const STORAGE_POLICY_PATH_REGEX =
  /^[a-zA-Z0-9_-]{8,64}\/enr-[0-9A-Za-z_-]{4,64}\/[0-9a-fA-F-]{32,36}\.(pdf|png|jpg|jpeg|webp)$/;

export interface StoragePathDiagnosticResult {
  valid: boolean;
  firstFolder: string;
  enrollmentFolder: string;
  fileSegment: string;
  matchesAuthUid: boolean;
  matchesPolicyRegex: boolean;
  maskedPath: string;
  reason?: string;
}

export interface StorageUploadDiagnostic {
  bucket: string;
  authenticatedUserId: string;
  firstFolder: string;
  maskedPath: string;
  pathValidation: StoragePathDiagnosticResult;
  sessionValidation: {
    hasSession: boolean;
    sessionUserId: string | null;
    getUserMatchesSession: boolean;
    serverJwtMatchesSession: boolean;
    tokenRefreshed: boolean;
  };
  errorDetails?: {
    message?: string;
    status?: number;
    statusCode?: string;
    error?: string;
  };
}

export function maskStoragePathForDiagnostic(storagePath: string): string {
  const normalized = normalizeEnrollmentStoragePath(storagePath);
  const parts = normalized.split('/');
  if (parts.length !== 3) {
    return normalized.length > 16
      ? `${normalized.slice(0, 6)}***${normalized.slice(-4)}`
      : '***';
  }
  const [uidPart, enrPart, filePart] = parts;
  const maskedUid =
    uidPart.length > 10 ? `${uidPart.slice(0, 6)}***${uidPart.slice(-4)}` : `${uidPart.slice(0, 3)}***`;
  const dotIdx = filePart.lastIndexOf('.');
  const base = dotIdx >= 0 ? filePart.slice(0, dotIdx) : filePart;
  const ext = dotIdx >= 0 ? filePart.slice(dotIdx) : '';
  const maskedFile = base.length > 8 ? `${base.slice(0, 8)}***${ext}` : `***${ext}`;
  return `${maskedUid}/${enrPart}/${maskedFile}`;
}

export function validateStoragePathMatchesRlsPolicy(
  storageKey: string,
  expectedAuthUid: string
): StoragePathDiagnosticResult {
  const normalized = normalizeEnrollmentStoragePath(storageKey);
  const parts = normalized.split('/');
  const firstFolder = parts[0] || '';
  const enrollmentFolder = parts[1] || '';
  const fileSegment = parts[2] || '';
  const cleanExpectedUid = (expectedAuthUid || '').trim();
  const matchesAuthUid = Boolean(cleanExpectedUid) && firstFolder === cleanExpectedUid;
  const matchesPolicyRegex = STORAGE_POLICY_PATH_REGEX.test(normalized);
  const maskedPath = maskStoragePathForDiagnostic(normalized);

  let reason: string | undefined;
  if (!matchesAuthUid) {
    reason = 'A primeira pasta do storageKey não corresponde ao UID autenticado (auth.uid()).';
  } else if (!matchesPolicyRegex) {
    reason = 'O caminho completo não atende à expressão regular exigida pela política RLS.';
  }

  return {
    valid: matchesAuthUid && matchesPolicyRegex,
    firstFolder,
    enrollmentFolder,
    fileSegment,
    matchesAuthUid,
    matchesPolicyRegex,
    maskedPath,
    reason,
  };
}

export function formatStorageDiagnosticSummary(diag: StorageUploadDiagnostic): string {
  const errParts = [
    diag.errorDetails?.message ? `msg="${diag.errorDetails.message}"` : null,
    typeof diag.errorDetails?.status === 'number' ? `status=${diag.errorDetails.status}` : null,
    diag.errorDetails?.statusCode ? `statusCode=${diag.errorDetails.statusCode}` : null,
    diag.errorDetails?.error ? `error=${diag.errorDetails.error}` : null,
  ]
    .filter(Boolean)
    .join(' | ');

  return [
    `bucket=${diag.bucket}`,
    `authUid=${diag.authenticatedUserId}`,
    `firstFolder=${diag.firstFolder || '(vazio)'}`,
    `maskedPath=${diag.maskedPath}`,
    `pathValid=${diag.pathValidation.valid} (uidMatch=${diag.pathValidation.matchesAuthUid}, regexMatch=${diag.pathValidation.matchesPolicyRegex})`,
    `sessionValid=${diag.sessionValidation.hasSession && diag.sessionValidation.getUserMatchesSession && diag.sessionValidation.serverJwtMatchesSession} (getUserMatch=${diag.sessionValidation.getUserMatchesSession}, serverJwtMatch=${diag.sessionValidation.serverJwtMatchesSession}, refreshed=${diag.sessionValidation.tokenRefreshed})`,
    errParts ? `storageErr=[${errParts}]` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function normalizeEnrollmentStoragePath(storagePath: string): string {
  return (storagePath || '')
    .trim()
    .replace(/^\/+/, '')
    .replace(/^enrollment-docs\//, '');
}

export function isLegacySimulatedStoragePath(storagePath: string): boolean {
  const normalized = normalizeEnrollmentStoragePath(storagePath);
  return !PII_FREE_STORAGE_PATH_RE.test(normalized);
}

export function canActorAccessDocument(params: {
  actorUid?: string | null;
  actorRole: UserRole;
  enrollmentGuardianUid: string;
  action: 'view' | 'download' | 'upload' | 'delete';
  enrollmentStatus?: EnrollmentStatus | string;
}): { allowed: boolean; reason?: string } {
  if (!params.actorUid) {
    return {
      allowed: false,
      reason: 'Autenticação obrigatória para acessar documentos de matrícula.',
    };
  }

  if (params.actorRole === 'cozinheira') {
    return {
      allowed: false,
      reason: 'O perfil da cozinha não possui permissão para acessar documentos de matrícula.',
    };
  }

  if (params.actorRole === 'direcao') {
    return { allowed: true };
  }

  if (params.actorRole === 'secretaria') {
    if (params.action === 'delete') {
      return {
        allowed: false,
        reason: 'Exclusão definitiva de documentos exige autorização da Direção ou do titular antes da aprovação.',
      };
    }
    return { allowed: true };
  }

  // responsavel
  if (params.actorUid !== params.enrollmentGuardianUid) {
    return {
      allowed: false,
      reason: 'Acesso negado: cada família pode acessar apenas documentos das suas próprias matrículas.',
    };
  }

  if (params.action === 'delete') {
    const mutableStatuses = new Set(['Recebida', 'Em análise', 'Correção necessária']);
    if (params.enrollmentStatus && !mutableStatuses.has(params.enrollmentStatus)) {
      return {
        allowed: false,
        reason: 'Documentos de matrícula já aprovada, concluída ou reprovada não podem ser excluídos pelo responsável.',
      };
    }
  }

  return { allowed: true };
}
