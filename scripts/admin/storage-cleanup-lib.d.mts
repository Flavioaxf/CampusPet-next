import type { SupabaseClient } from '@supabase/supabase-js';

export type CleanupGroup = { bucket_id: string; reason: string; items: number; bytes: number };
export type CleanupPlan = {
  run_id: string;
  cutoff: string;
  grace_hours: number;
  groups: CleanupGroup[];
  total_items: number;
};
export type CleanupItem = {
  bucket_id: string;
  object_path: string;
  reason: string;
  size_bytes: number | null;
  object_created_at: string;
  status: 'planned' | 'skipped' | 'claimed' | 'removed' | 'failed';
  attempts: number;
};
export type CleanupResult = {
  removed: number;
  failed: number;
  expired: boolean;
  summary: { run_id: string; counts: Record<string, number>; complete: boolean };
};

export function planCleanup(admin: SupabaseClient, graceHours: number): Promise<CleanupPlan>;
export function listCleanupItems(admin: SupabaseClient, runId: string): Promise<CleanupItem[]>;
export function executeCleanup(
  admin: SupabaseClient,
  runId: string,
  options?: { batchSize?: number },
): Promise<CleanupResult>;
