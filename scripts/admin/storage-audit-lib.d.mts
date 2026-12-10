import type { SupabaseClient } from '@supabase/supabase-js';

export type AuditRow = { bucket: string; path: string; size: number; result: string };
export type AuditResult = {
  rows: AuditRow[];
  summary: Record<string, Record<string, number>>;
  opaquePaths: number;
};

export const AUDIT_BUCKETS: string[];
export function reportPath(bucket: string, path: string): string;
export function confirmAdminAccess(admin: SupabaseClient, buckets?: string[]): Promise<void>;
export function listBucket(
  admin: SupabaseClient,
  bucket: string,
  options?: { pageSize?: number },
): Promise<{ path: string; size: number }[]>;
export function evaluateObject(bucket: string, path: string, bytes: Uint8Array): Promise<string>;
export function auditStorage(
  admin: SupabaseClient,
  options?: { buckets?: string[]; pageSize?: number },
): Promise<AuditResult>;
