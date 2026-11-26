-- ============================================================================
-- IEST Digital - Correção Definitiva das Políticas RLS do Bucket enrollment-docs
-- Corrige:
--   1. Avaliação de metadata->>'mimetype'/'size' que pode estar vazia durante o INSERT do storage-api
--      (limite de 5 MB e MIME types continuam impostos nativamente pelo bucket em storage.buckets).
--   2. Avaliação de SELECT (INSERT ... RETURNING) usando owner_id / owner / pasta do próprio UID.
--   3. Normalização segura do papel em public.iest_current_user_role().
-- Execute este script no SQL Editor do Supabase.
-- ============================================================================

-- 1. Garantir configuração restrita no próprio bucket (5 MB e MIME permitidos)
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

-- 2. Função auxiliar segura para resolver o perfil do usuário autenticado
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
    WHEN lower(trim(coalesce((SELECT u.role FROM public.users u WHERE u.uid = auth.uid()::text LIMIT 1), ''))) IN ('direcao', 'secretaria', 'cozinheira', 'responsavel')
      THEN lower(trim((SELECT u.role FROM public.users u WHERE u.uid = auth.uid()::text LIMIT 1)))
    ELSE 'responsavel'
  END;
$$;

REVOKE ALL ON FUNCTION public.iest_current_user_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.iest_current_user_role() TO authenticated;

-- 3. Recriar políticas de storage.objects para "enrollment-docs"
DROP POLICY IF EXISTS "iest_enrollment_docs_select" ON storage.objects;
DROP POLICY IF EXISTS "iest_enrollment_docs_insert" ON storage.objects;
DROP POLICY IF EXISTS "iest_enrollment_docs_update" ON storage.objects;
DROP POLICY IF EXISTS "iest_enrollment_docs_delete" ON storage.objects;

-- 3.1 SELECT (visualização, download assinado e RETURNING pós-INSERT)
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

-- 3.2 INSERT (upload binário apenas na pasta do próprio usuário autenticado, sem PII no caminho)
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

-- 3.3 DELETE (Direção ou titular durante rollback/status mutável)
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
