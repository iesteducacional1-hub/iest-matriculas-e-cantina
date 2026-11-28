import type { UserRole } from './iestRules';
import type { CanteenProductDoc } from '../types/iest';

export const BOOTSTRAP_ADMIN_EMAIL = 'projetosescolaresngam@gmail.com';
export const REALTIME_DEBOUNCE_MS = 300;

export type SyncTableKey =
  | 'grades'
  | 'products'
  | 'operational_config'
  | 'students'
  | 'enrollments'
  | 'orders'
  | 'stock_logs'
  | 'notifications'
  | 'users';

export function resolveEffectiveUserRole(params: {
  email?: string | null;
  profileRole?: string | null;
}): UserRole {
  const cleanEmail = (params.email || '').trim().toLowerCase();
  if (cleanEmail === BOOTSTRAP_ADMIN_EMAIL) {
    return 'direcao';
  }
  const role = (params.profileRole || '').trim();
  if (
    role === 'direcao' ||
    role === 'secretaria' ||
    role === 'cozinheira' ||
    role === 'responsavel'
  ) {
    return role;
  }
  return 'responsavel';
}

export function buildCatalogSyncSignature(
  staffToken: string | null | undefined,
  products: Array<
    Pick<
      CanteenProductDoc,
      'productId' | 'name' | 'price' | 'producedQty' | 'reservedQty' | 'soldQty' | 'availableQty' | 'active' | 'paused'
    >
  >
): string {
  if (!staffToken || products.length === 0) return '';
  const itemsSig = products
    .map(
      (p) =>
        `${p.productId}:${p.name}:${p.price}:${p.producedQty}:${p.reservedQty}:${p.soldQty}:${p.availableQty}:${p.active ? 1 : 0}:${p.paused ? 1 : 0}`
    )
    .sort()
    .join('|');
  return `${staffToken.slice(-12)}::${itemsSig}`;
}

export function shouldSyncCatalogToServer(params: {
  staffToken: string | null | undefined;
  products: CanteenProductDoc[];
  lastSyncedSignature: string;
}): { shouldSync: boolean; nextSignature: string } {
  const signature = buildCatalogSyncSignature(params.staffToken, params.products);
  if (!signature || signature === params.lastSyncedSignature) {
    return { shouldSync: false, nextSignature: params.lastSyncedSignature };
  }
  return { shouldSync: true, nextSignature: signature };
}

export interface RealtimeCoalescer {
  enqueue: (table: SyncTableKey) => void;
  flushIfVisible: () => Promise<void>;
  getPendingCount: () => number;
  dispose: () => void;
}

/**
 * Coalesce & debounce Supabase Realtime postgres_changes events per table.
 * - Accumulates only modified tables (instead of triggering 10 full-table SELECTs per event).
 * - Defers network refreshes while the browser tab is hidden and syncs queued tables upon return.
 */
export function createRealtimeCoalescer(options: {
  debounceMs?: number;
  isHidden: () => boolean;
  onFlush: (tables: SyncTableKey[]) => Promise<void> | void;
}): RealtimeCoalescer {
  const debounceMs = options.debounceMs ?? REALTIME_DEBOUNCE_MS;
  const dirtyTables = new Set<SyncTableKey>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let flushing = false;
  let disposed = false;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const runFlush = async () => {
    if (disposed || flushing || dirtyTables.size === 0 || options.isHidden()) {
      return;
    }
    flushing = true;
    const batch = Array.from(dirtyTables);
    dirtyTables.clear();
    try {
      await options.onFlush(batch);
    } finally {
      flushing = false;
      if (!disposed && dirtyTables.size > 0 && !options.isHidden() && timer === null) {
        timer = setTimeout(() => {
          timer = null;
          void runFlush();
        }, debounceMs);
      }
    }
  };

  const enqueue = (table: SyncTableKey) => {
    if (disposed) return;
    dirtyTables.add(table);
    if (options.isHidden()) {
      clearTimer();
      return;
    }
    clearTimer();
    timer = setTimeout(() => {
      timer = null;
      void runFlush();
    }, debounceMs);
  };

  const flushIfVisible = async () => {
    if (disposed || options.isHidden() || dirtyTables.size === 0) return;
    clearTimer();
    await runFlush();
  };

  const dispose = () => {
    disposed = true;
    clearTimer();
    dirtyTables.clear();
  };

  return {
    enqueue,
    flushIfVisible,
    getPendingCount: () => dirtyTables.size,
    dispose,
  };
}
