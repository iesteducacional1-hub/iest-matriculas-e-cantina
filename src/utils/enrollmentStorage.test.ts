import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ENROLLMENT_DOC_MAX_BYTES,
  detectMimeFromMagicBytes,
  validateDocumentMetadataAndBytes,
  buildPiiFreeEnrollmentStoragePath,
  assertStoragePathNoPii,
  normalizeEnrollmentStoragePath,
  isLegacySimulatedStoragePath,
  canActorAccessDocument,
  maskStoragePathForDiagnostic,
  validateStoragePathMatchesRlsPolicy,
  formatStorageDiagnosticSummary,
} from './enrollmentStorage';

const PDF_MAGIC = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]); // %PDF-1.7
const PNG_MAGIC = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_MAGIC = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const WEBP_MAGIC = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);
const HTML_SCRIPT_BYTES = new TextEncoder().encode('<html><script>alert(1)</script></html>');
const EXE_MAGIC = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]); // MZ...

test('Storage Validação: detecta assinatura binária (magic bytes) real para PDF, PNG, JPEG e WEBP', () => {
  assert.equal(detectMimeFromMagicBytes(PDF_MAGIC), 'application/pdf');
  assert.equal(detectMimeFromMagicBytes(PNG_MAGIC), 'image/png');
  assert.equal(detectMimeFromMagicBytes(JPEG_MAGIC), 'image/jpeg');
  assert.equal(detectMimeFromMagicBytes(WEBP_MAGIC), 'image/webp');
  assert.equal(detectMimeFromMagicBytes(HTML_SCRIPT_BYTES), null);
  assert.equal(detectMimeFromMagicBytes(EXE_MAGIC), null);
});

test('Storage Validação: aceita PDF/PNG/JPEG/WEBP legítimos dentro de 5 MB', () => {
  const pdfOk = validateDocumentMetadataAndBytes({
    fileName: 'certidao_nascimento.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 245_000,
    headerBytes: PDF_MAGIC,
  });
  assert.equal(pdfOk.ok, true);
  assert.equal(pdfOk.extension, 'pdf');
  assert.equal(pdfOk.normalizedMime, 'application/pdf');

  const jpgOk = validateDocumentMetadataAndBytes({
    fileName: 'comprovante.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 120_000,
    headerBytes: JPEG_MAGIC,
  });
  assert.equal(jpgOk.ok, true);
  assert.equal(jpgOk.extension, 'jpg');
  assert.equal(jpgOk.normalizedMime, 'image/jpeg');
});

test('Storage Validação: rejeita extensões proibidas, arquivos vazios, arquivos > 5 MB e spoofing de bytes', () => {
  const svgRejected = validateDocumentMetadataAndBytes({
    fileName: 'vetor.svg',
    mimeType: 'image/svg+xml',
    sizeBytes: 1024,
  });
  assert.equal(svgRejected.ok, false);

  const emptyRejected = validateDocumentMetadataAndBytes({
    fileName: 'rg.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 0,
    headerBytes: PDF_MAGIC,
  });
  assert.equal(emptyRejected.ok, false);

  const oversizedRejected = validateDocumentMetadataAndBytes({
    fileName: 'historico_pesado.pdf',
    mimeType: 'application/pdf',
    sizeBytes: ENROLLMENT_DOC_MAX_BYTES + 1,
    headerBytes: PDF_MAGIC,
  });
  assert.equal(oversizedRejected.ok, false);

  // Arquivo renomeado para .pdf mas com conteúdo HTML/EXE malicioso
  const spoofedPdf = validateDocumentMetadataAndBytes({
    fileName: 'falso.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 512,
    headerBytes: HTML_SCRIPT_BYTES,
  });
  assert.equal(spoofedPdf.ok, false);

  // PNG declarado como .jpg
  const mismatchExt = validateDocumentMetadataAndBytes({
    fileName: 'foto.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 512,
    headerBytes: PNG_MAGIC,
  });
  assert.equal(mismatchExt.ok, false);
});

test('Storage Privacidade (LGPD): gera caminhos livres de PII e rejeita vazamento de CPF/nomes', () => {
  const ownerUid = '9b7d6f0a-1c2e-4f5a-9e8d-7c6b5a4f3e2d';
  const enrollmentId = 'enr-845123';
  const safePath = buildPiiFreeEnrollmentStoragePath({
    ownerUid,
    enrollmentId,
    extension: 'pdf',
    docUuid: '11111111-2222-4333-8444-555555555555',
  });

  assert.equal(
    safePath,
    '9b7d6f0a-1c2e-4f5a-9e8d-7c6b5a4f3e2d/enr-845123/11111111-2222-4333-8444-555555555555.pdf'
  );
  assert.equal(
    assertStoragePathNoPii(safePath, ['123.456.789-01', 'Maria Clara Oliveira', 'Lucas']),
    true
  );

  // Caminhos legados / simulados ou com traversal devem ser identificados como inválidos
  assert.equal(isLegacySimulatedStoragePath(safePath), false);
  assert.equal(
    isLegacySimulatedStoragePath('enrollment-docs/enr-2026-0041/rg_cpf_responsavel.pdf'),
    true
  );
  assert.equal(assertStoragePathNoPii('uid-12345678/enr-0001/../etc/passwd.pdf'), false);
  assert.equal(
    normalizeEnrollmentStoragePath('/enrollment-docs/' + safePath),
    safePath
  );
});

test('Storage RBAC: aplica controle de acesso por papel e propriedade da matrícula', () => {
  const guardianA = 'uid-familia-aaaaaaaa';
  const guardianB = 'uid-familia-bbbbbbbb';

  // Anônimo bloqueado
  assert.equal(
    canActorAccessDocument({
      actorUid: null,
      actorRole: 'responsavel',
      enrollmentGuardianUid: guardianA,
      action: 'view',
    }).allowed,
    false
  );

  // Família A acessa e exclui próprio doc enquanto pendente
  assert.equal(
    canActorAccessDocument({
      actorUid: guardianA,
      actorRole: 'responsavel',
      enrollmentGuardianUid: guardianA,
      action: 'view',
      enrollmentStatus: 'Recebida',
    }).allowed,
    true
  );
  assert.equal(
    canActorAccessDocument({
      actorUid: guardianA,
      actorRole: 'responsavel',
      enrollmentGuardianUid: guardianA,
      action: 'delete',
      enrollmentStatus: 'Recebida',
    }).allowed,
    true
  );

  // Família A não pode excluir após Aprovada
  assert.equal(
    canActorAccessDocument({
      actorUid: guardianA,
      actorRole: 'responsavel',
      enrollmentGuardianUid: guardianA,
      action: 'delete',
      enrollmentStatus: 'Aprovada',
    }).allowed,
    false
  );

  // Família B bloqueada dos docs da Família A
  assert.equal(
    canActorAccessDocument({
      actorUid: guardianB,
      actorRole: 'responsavel',
      enrollmentGuardianUid: guardianA,
      action: 'download',
      enrollmentStatus: 'Recebida',
    }).allowed,
    false
  );

  // Secretaria pode visualizar/baixar, mas não excluir definitivamente
  assert.equal(
    canActorAccessDocument({
      actorUid: 'uid-secretaria-1111',
      actorRole: 'secretaria',
      enrollmentGuardianUid: guardianA,
      action: 'download',
    }).allowed,
    true
  );
  assert.equal(
    canActorAccessDocument({
      actorUid: 'uid-secretaria-1111',
      actorRole: 'secretaria',
      enrollmentGuardianUid: guardianA,
      action: 'delete',
    }).allowed,
    false
  );

  // Direção tem acesso total inclusive exclusão auditada
  assert.equal(
    canActorAccessDocument({
      actorUid: 'uid-direcao-1111',
      actorRole: 'direcao',
      enrollmentGuardianUid: guardianA,
      action: 'delete',
      enrollmentStatus: 'Aprovada',
    }).allowed,
    true
  );

  // Cozinheira nunca acessa documentos de matrícula
  assert.equal(
    canActorAccessDocument({
      actorUid: 'uid-cozinha-1111',
      actorRole: 'cozinheira',
      enrollmentGuardianUid: guardianA,
      action: 'view',
    }).allowed,
    false
  );
});

test('Storage Diagnóstico RLS: valida storageKey contra auth.uid(), regex da política e mascara caminho sem vazar PII', () => {
  const authUid = '17b4e9b5-d399-4882-980c-e7694eb836c0';
  const enrollmentId = 'enr-1764180000000-a1b2';
  const validPath = buildPiiFreeEnrollmentStoragePath({
    ownerUid: authUid,
    enrollmentId,
    extension: 'pdf',
    docUuid: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
  });

  const okRes = validateStoragePathMatchesRlsPolicy(validPath, authUid);
  assert.equal(okRes.valid, true);
  assert.equal(okRes.matchesAuthUid, true);
  assert.equal(okRes.matchesPolicyRegex, true);
  assert.equal(okRes.firstFolder, authUid);
  assert.equal(okRes.enrollmentFolder, enrollmentId);

  const masked = maskStoragePathForDiagnostic(validPath);
  assert.equal(masked, '17b4e9***36c0/enr-1764180000000-a1b2/aaaaaaaa***.pdf');
  assert.equal(masked.includes(authUid), false);

  // Divergência de primeira pasta vs auth.uid()
  const mismatchUidRes = validateStoragePathMatchesRlsPolicy(
    validPath,
    '99999999-9999-4999-8999-999999999999'
  );
  assert.equal(mismatchUidRes.valid, false);
  assert.equal(mismatchUidRes.matchesAuthUid, false);
  assert.equal(mismatchUidRes.matchesPolicyRegex, true);

  // Matrícula sem prefixo enr- viola regex da política
  const badEnrRes = validateStoragePathMatchesRlsPolicy(
    `${authUid}/mat-2027-01/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.pdf`,
    authUid
  );
  assert.equal(badEnrRes.valid, false);
  assert.equal(badEnrRes.matchesAuthUid, true);
  assert.equal(badEnrRes.matchesPolicyRegex, false);

  const summary = formatStorageDiagnosticSummary({
    bucket: 'enrollment-docs',
    authenticatedUserId: authUid,
    firstFolder: okRes.firstFolder,
    maskedPath: okRes.maskedPath,
    pathValidation: okRes,
    sessionValidation: {
      hasSession: true,
      sessionUserId: authUid,
      getUserMatchesSession: true,
      serverJwtMatchesSession: true,
      tokenRefreshed: false,
    },
    errorDetails: {
      message: 'new row violates row-level security policy',
      status: 400,
      statusCode: '403',
      error: 'Unauthorized',
    },
  });
  assert.equal(summary.includes('bucket=enrollment-docs'), true);
  assert.equal(summary.includes('statusCode=403'), true);
  assert.equal(summary.includes('pathValid=true'), true);
  assert.equal(summary.includes('sessionValid=true'), true);
});

