-- ============================================================================
-- IEST Digital - Correção de Permissões (GRANTs) e Políticas RLS: users & orders
-- Execute este script no SQL Editor do projeto Supabase (erzmkldemwkctjnfrwwv).
-- Script idempotente (complementar — não apaga tabelas nem dados existentes).
-- ============================================================================

-- 1. Garantir uso do schema public pelo papel authenticated
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO anon;

-- 2. Função auxiliar SECURITY DEFINER para resolver o papel sem recursão em public.users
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

-- 3. Tabela public.users — corrigir GRANTs e RLS sem recursão (fim do erro 42501)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.users FROM PUBLIC;
REVOKE ALL ON TABLE public.users FROM anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.users TO authenticated;

DROP POLICY IF EXISTS "iest_users_select" ON public.users;
DROP POLICY IF EXISTS "users_select_policy" ON public.users;
DROP POLICY IF EXISTS "Allow users read own profile" ON public.users;
CREATE POLICY "iest_users_select"
ON public.users
FOR SELECT
TO authenticated
USING (
  uid = auth.uid()::text
  OR public.iest_current_user_role() IN ('direcao', 'secretaria')
);

DROP POLICY IF EXISTS "iest_users_insert" ON public.users;
DROP POLICY IF EXISTS "users_insert_policy" ON public.users;
DROP POLICY IF EXISTS "Allow users insert own profile" ON public.users;
CREATE POLICY "iest_users_insert"
ON public.users
FOR INSERT
TO authenticated
WITH CHECK (
  uid = auth.uid()::text
  AND (
    role = 'responsavel'
    OR (
      role = 'direcao'
      AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'projetosescolaresngam@gmail.com'
    )
  )
);

DROP POLICY IF EXISTS "iest_users_update" ON public.users;
DROP POLICY IF EXISTS "users_update_policy" ON public.users;
DROP POLICY IF EXISTS "Allow users update own profile" ON public.users;
CREATE POLICY "iest_users_update"
ON public.users
FOR UPDATE
TO authenticated
USING (
  uid = auth.uid()::text
  OR public.iest_current_user_role() = 'direcao'
)
WITH CHECK (
  public.iest_current_user_role() = 'direcao'
  OR (
    uid = auth.uid()::text
    AND role = public.iest_current_user_role()
  )
);

-- 4. Tabela public.orders — corrigir GRANTs e RLS por titular / cozinha / direção
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.orders FROM PUBLIC;
REVOKE ALL ON TABLE public.orders FROM anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.orders TO authenticated;

DROP POLICY IF EXISTS "iest_orders_select" ON public.orders;
DROP POLICY IF EXISTS "orders_select_policy" ON public.orders;
DROP POLICY IF EXISTS "Allow users read own orders" ON public.orders;
CREATE POLICY "iest_orders_select"
ON public.orders
FOR SELECT
TO authenticated
USING (
  "guardianUid" = auth.uid()::text
  OR public.iest_current_user_role() IN ('direcao', 'cozinheira')
);

DROP POLICY IF EXISTS "iest_orders_insert" ON public.orders;
DROP POLICY IF EXISTS "orders_insert_policy" ON public.orders;
DROP POLICY IF EXISTS "Allow users insert own orders" ON public.orders;
CREATE POLICY "iest_orders_insert"
ON public.orders
FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() IS NOT NULL
  AND "guardianUid" = auth.uid()::text
);

DROP POLICY IF EXISTS "iest_orders_update" ON public.orders;
DROP POLICY IF EXISTS "orders_update_policy" ON public.orders;
DROP POLICY IF EXISTS "Allow staff or owner update orders" ON public.orders;
CREATE POLICY "iest_orders_update"
ON public.orders
FOR UPDATE
TO authenticated
USING (
  "guardianUid" = auth.uid()::text
  OR public.iest_current_user_role() IN ('direcao', 'cozinheira')
)
WITH CHECK (
  "guardianUid" = auth.uid()::text
  OR public.iest_current_user_role() IN ('direcao', 'cozinheira')
);

-- 5. Garantir GRANTs consistentes para authenticated nas demais tabelas do portal
-- (PII e operações privadas seguem bloqueadas para anon; somente catálogo público libera anon SELECT)
REVOKE ALL ON TABLE public.students FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.students TO authenticated;

REVOKE ALL ON TABLE public.enrollments FROM anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.enrollments TO authenticated;

REVOKE ALL ON TABLE public.stock_logs FROM anon;
GRANT SELECT, INSERT ON TABLE public.stock_logs TO authenticated;

REVOKE ALL ON TABLE public.notifications FROM anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.notifications TO authenticated;

GRANT SELECT ON TABLE public.grades TO anon, authenticated;
GRANT INSERT, UPDATE ON TABLE public.grades TO authenticated;

GRANT SELECT ON TABLE public.products TO anon, authenticated;
GRANT INSERT, UPDATE ON TABLE public.products TO authenticated;

GRANT SELECT ON TABLE public.operational_config TO anon, authenticated;
GRANT INSERT, UPDATE ON TABLE public.operational_config TO authenticated;
