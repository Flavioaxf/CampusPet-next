import type { SupabaseClient } from '@supabase/supabase-js';

export type SeedVolume = {
  animals: number;
  eventsPerAnimal: number;
  heavyEvents: number;
  heavyHistory: number;
  entries: number;
  reversals: number;
  years: number; // pode ser fracionário (0.25 = cerca de 3 meses)
};
export type SeedResult = {
  animals: number;
  heavyAnimalId: string;
  heavyEvents: number;
  heavyHistory: number;
  entries: number;
  reversals: number;
};

export const DEFAULT_VOLUME: Readonly<SeedVolume>;
export function institutionToday(now?: Date): string;
export function stableUuid(text: string): string;
export function animalName(tag: string, n: number): string;
export function heavyName(tag: string): string;
export function seedMarker(tag: string, n: number): string;
export function eventLabel(k: number): string;
export function acquireRunLock(dir: string, tag: string): () => void;
export function reversalIndexes(entries: number, reversals: number): number[];
export function seedVolume(
  client: SupabaseClient,
  options?: {
    tag?: string;
    volume?: Partial<SeedVolume>;
    concurrency?: number;
    log?: (message: string) => void;
    today?: string;
  },
): Promise<SeedResult>;
