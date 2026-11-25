import { createClient } from '@supabase/supabase-js';

declare const __FALLBACK_SUPABASE_URL__: string | undefined;
declare const __FALLBACK_SUPABASE_ANON_KEY__: string | undefined;

function normalizeSupabaseUrl(rawUrl?: string): string {
  if (!rawUrl) return '';
  return rawUrl
    .trim()
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
}

const rawSupabaseUrl =
  import.meta.env.VITE_SUPABASE_URL ||
  (typeof __FALLBACK_SUPABASE_URL__ !== 'undefined' ? __FALLBACK_SUPABASE_URL__ : '');
const rawSupabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  (typeof __FALLBACK_SUPABASE_ANON_KEY__ !== 'undefined' ? __FALLBACK_SUPABASE_ANON_KEY__ : '');

const supabaseUrl = normalizeSupabaseUrl(rawSupabaseUrl) || 'https://placeholder.supabase.co';
const supabaseAnonKey = (rawSupabaseAnonKey || '').trim() || 'placeholder-anon-key';

export const isSupabaseConfigured =
  !supabaseUrl.includes('placeholder.supabase.co') &&
  !supabaseAnonKey.includes('placeholder-anon-key');

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface SupabaseErrorInfo {
  error: string;
  operationType: OperationType;
  table: string;
}

export function handleSupabaseError(
  error: unknown,
  operationType: OperationType,
  table: string
): never {
  const errInfo: SupabaseErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    table,
  };
  console.error('Supabase Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
