-- ============================================================================
-- IEST Digital - Supabase Storage Private Bucket, RLS & Document Audit Logs
-- Bucket privado: enrollment-docs
-- Execute este script no SQL Editor do projeto Supabase (erzmkldemwkctjnfrwwv).
-- Script idempotente (pode ser re-executado com segurança).
-- ============================================================================

-- 1. Garantir que o bucket "enrollment-docs" seja estritamente PRIVADO, com limite de 5 MB e MIME types permitidos
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'enrollment-docs',
  'enrollment-docs',
  false,
  5242880,
  ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];

-- 2. Função auxiliar segura para consultar o perfil (role) do usuário autenticado
CREATE OR REPLACE FUNCTION public.iest_current_user_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN lower(coalesce(auth.jwt() ->> 'email', '')) = 'projetosescolaresngam@gmail.com'
      THEN 'direcao'
    ELSE COALESCE(
      (SELECT u.role FROM public.users u WHERE u.uid = auth.uid()::text LIMIT 1),
      'responsavel'
    )
  END;
$$;

REVOKE ALL ON FUNCTION public.iest_current_user_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.iest_current_user_role() TO authenticated;

-- 3. Tabela de auditoria imutável para operações em documentos (upload, visualização/download assinado, exclusão, limpeza de órfãos, negação)
CREATE TABLE IF NOT EXISTS public.document_audit_logs (
  id text PRIMARY KEY,
  "enrollmentId" text NOT NULL,
  bucket text NOT NULL DEFAULT 'enrollment-docs',
  "storagePath" text NOT NULL,
  action text NOT NULL CHECK (
    action IN (
      'upload',
      'view_signed_url',
      'download_signed_url',
      'delete',
      'orphan_cleanup',
      'upload_failed',
      'access_denied'
    )
  ),
  status text NOT NULL CHECK (status IN ('success', 'failed', 'denied')),
  "actorUid" text NOT NULL,
  "actorRole" text NOT NULL,
  "mimeType" text,
  "sizeBytes" bigint,
  sha256 text,
  details text,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_doc_audit_enrollment
  ON public.document_audit_logs ("enrollmentId", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS idx_doc_audit_actor
  ON public.document_audit_logs ("actorUid", "createdAt" DESC);

ALTER TABLE public.document_audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.document_audit_logs FROM anon;
REVOKE ALL ON TABLE public.document_audit_logs FROM PUBLIC;
GRANT SELECT, INSERT ON TABLE public.document_audit_logs TO authenticated;

DROP POLICY IF EXISTS "iest_audit_logs_select" ON public.document_audit_logs;
CREATE POLICY "iest_audit_logs_select"
ON public.document_audit_logs
FOR SELECT
TO authenticated
USING (
  public.iest_current_user_role() IN ('secretaria', 'direcao')
  OR (
    public.iest_current_user_role() = 'responsavel'
    AND (
      "actorUid" = auth.uid()::text
      OR EXISTS (
        SELECT 1
        FROM public.enrollments e
        WHERE e."enrollmentId" = document_audit_logs."enrollmentId"
          AND e."guardianUid" = auth.uid()::text
      )
    )
  )
);

DROP POLICY IF EXISTS "iest_audit_logs_insert" ON public.document_audit_logs;
CREATE POLICY "iest_audit_logs_insert"
ON public.document_audit_logs
FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() IS NOT NULL
  AND "actorUid" = auth.uid()::text
  AND public.iest_current_user_role() IN ('responsavel', 'secretaria', 'direcao')
);

-- Sem políticas de UPDATE ou DELETE na tabela document_audit_logs (trilha append-only imutável).

-- 4. Políticas RLS rigorosas em storage.objects para o bucket privado "enrollment-docs"
-- Remover políticas antigas eventualmente permissivas que mirem o bucket enrollment-docs
DROP POLICY IF EXISTS "iest_enrollment_docs_select" ON storage.objects;
DROP POLICY IF EXISTS "iest_enrollment_docs_insert" ON storage.objects;
DROP POLICY IF EXISTS "iest_enrollment_docs_update" ON storage.objects;
DROP POLICY IF EXISTS "iest_enrollment_docs_delete" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated uploads" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated reads" ON storage.objects;
DROP POLICY IF EXISTS "Public Access" ON storage.objects;

-- 4.1 SELECT (listar objetos e emitir URLs assinadas temporárias):
-- - Secretaria e Direção podem ler/assinar todos os documentos do bucket.
-- - Família (responsavel) acessa SOMENTE os arquivos na sua pasta (folder[1] = auth.uid) vinculados à sua matrícula (ou recém-enviados pelo próprio dono).
-- - Cozinheira e anônimos são bloqueados (não conseguem listar nem gerar signed URL).
CREATE POLICY "iest_enrollment_docs_select"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'enrollment-docs'
  AND auth.uid() IS NOT NULL
  AND (
    public.iest_current_user_role() IN ('secretaria', 'direcao')
    OR (
      public.iest_current_user_role() = 'responsavel'
      AND (storage.foldername(name))[1] = auth.uid()::text
      AND (
        owner = auth.uid()
        OR owner_id = auth.uid()::text
        OR NOT EXISTS (
          SELECT 1
          FROM public.enrollments e
          WHERE e."enrollmentId" = (storage.foldername(name))[2]
        )
        OR EXISTS (
          SELECT 1
          FROM public.enrollments e
          WHERE e."enrollmentId" = (storage.foldername(name))[2]
            AND e."guardianUid" = auth.uid()::text
        )
      )
    )
  )
);

-- 4.2 INSERT (upload de novos arquivos binários):
-- - Exige usuário autenticado (não cozinheira) salvando dentro da própria pasta <auth.uid()>/<enrollmentId>/<uuid>.<ext>.
-- - Exige caminho livre de PII (somente UID, enrollmentId e UUID + extensão permitida).
-- - Limite de 5 MB e MIME types também impostos nativamente pelo bucket em storage.buckets.
CREATE POLICY "iest_enrollment_docs_insert"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'enrollment-docs'
  AND auth.uid() IS NOT NULL
  AND public.iest_current_user_role() IN ('responsavel', 'secretaria', 'direcao')
  AND (storage.foldername(name))[1] = auth.uid()::text
  AND name ~ '^[a-zA-Z0-9_-]{8,64}/enr-[0-9A-Za-z_-]{4,64}/[0-9a-fA-F-]{32,36}\.(pdf|png|jpg|jpeg|webp)$'
  AND (
    metadata IS NULL
    OR metadata->>'mimetype' IS NULL
    OR lower(metadata->>'mimetype') IN (
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/webp'
    )
  )
  AND (
    metadata IS NULL
    OR metadata->>'size' IS NULL
    OR (metadata->>'size')::bigint BETWEEN 1 AND 5242880
  )
);

-- 4.3 UPDATE:
-- Nenhuma política de UPDATE é criada para "enrollment-docs".
-- Substituição direta (upsert/overwrite) é negada por padrão; alterações exigem novo UUID + exclusão auditada do antigo.

-- 4.4 DELETE (exclusão autorizada + rollback de órfãos):
-- - Direção pode excluir documentos conforme auditoria administrativa.
-- - Família titular pode excluir SOMENTE seus próprios arquivos em duas situações:
--   (a) Rollback automático de arquivo órfão quando a matrícula ainda não foi gravada no banco; ou
--   (b) Remoção de documento enquanto a matrícula ainda está em Recebida, Em análise ou Correção necessária.
CREATE POLICY "iest_enrollment_docs_delete"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'enrollment-docs'
  AND auth.uid() IS NOT NULL
  AND (
    public.iest_current_user_role() = 'direcao'
    OR (
      public.iest_current_user_role() = 'responsavel'
      AND (storage.foldername(name))[1] = auth.uid()::text
      AND (owner = auth.uid() OR owner_id = auth.uid()::text)
      AND (
        NOT EXISTS (
          SELECT 1
          FROM public.enrollments e
          WHERE e."enrollmentId" = (storage.foldername(name))[2]
        )
        OR EXISTS (
          SELECT 1
          FROM public.enrollments e
          WHERE e."enrollmentId" = (storage.foldername(name))[2]
            AND e."guardianUid" = auth.uid()::text
            AND e.status IN ('Recebida', 'Em análise', 'Correção necessária')
        )
      )
    )
  )
);
