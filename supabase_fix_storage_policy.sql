-- ============================================================================
-- IEST Digital - Correção Definitiva da Política INSERT no Storage
-- Permite UUIDs de 32 a 36 caracteres no primeiro nível da pasta (<ownerUid>/<enrollmentId>/<uuid>.<ext>)
-- Execute este script no SQL Editor do Supabase.
-- ============================================================================

DROP POLICY IF EXISTS "iest_enrollment_docs_insert" ON storage.objects;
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
  AND lower(coalesce(metadata->>'mimetype', '')) IN (
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp'
  )
  AND coalesce((metadata->>'size')::bigint, 0) BETWEEN 1 AND 5242880
);
