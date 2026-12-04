// Rótulos em português para os domínios fechados do banco (04 §4; 06 §2).

export const SPECIES = ['dog', 'cat', 'other', 'unknown'] as const;
export const SEX = ['male', 'female', 'unknown'] as const;
export const CARE_MODE = ['community', 'shelter', 'foster', 'other', 'unknown'] as const;
export const HEALTH = ['unknown', 'stable', 'treatment', 'critical'] as const;
export const CARE_STATUS = ['in_care', 'adopted', 'deceased'] as const;
export const AGE_PRECISION = ['exact', 'estimated'] as const;
export const HEALTH_EVENT_TYPES = [
  'vaccination',
  'deworming',
  'weight',
  'neutering',
  'consultation',
  'treatment',
] as const;

export type Species = (typeof SPECIES)[number];
export type Sex = (typeof SEX)[number];
export type CareMode = (typeof CARE_MODE)[number];
export type HealthCondition = (typeof HEALTH)[number];
export type CareStatus = (typeof CARE_STATUS)[number];
export type AgePrecision = (typeof AGE_PRECISION)[number];
export type HealthEventType = (typeof HEALTH_EVENT_TYPES)[number];

export const SPECIES_LABEL: Record<Species, string> = {
  dog: 'Cão',
  cat: 'Gato',
  other: 'Outra',
  unknown: 'Não informada',
};
export const SEX_LABEL: Record<Sex, string> = { male: 'Macho', female: 'Fêmea', unknown: 'Não informado' };
export const CARE_MODE_LABEL: Record<CareMode, string> = {
  community: 'Comunitário',
  shelter: 'Abrigo',
  foster: 'Lar temporário',
  other: 'Outro',
  unknown: 'Não informado',
};
export const HEALTH_LABEL: Record<HealthCondition, string> = {
  unknown: 'Não informada',
  stable: 'Estável',
  treatment: 'Em tratamento',
  critical: 'Condição grave',
};
export const CARE_STATUS_LABEL: Record<CareStatus, string> = {
  in_care: 'Em acompanhamento',
  adopted: 'Adotado',
  deceased: 'Falecido',
};
export const AGE_PRECISION_LABEL: Record<AgePrecision, string> = { exact: 'Exata', estimated: 'Estimada' };
export const HEALTH_EVENT_LABEL: Record<HealthEventType, string> = {
  vaccination: 'Vacinação',
  deworming: 'Vermifugação',
  weight: 'Pesagem',
  neutering: 'Castração',
  consultation: 'Consulta',
  treatment: 'Tratamento',
};
export const HISTORY_EVENT_LABEL: Record<string, string> = {
  created: 'Cadastro',
  care_mode_changed: 'Modalidade de acolhimento alterada',
  health_condition_changed: 'Condição de saúde alterada',
  archived: 'Arquivado',
  restored: 'Restaurado',
  suspended: 'Exposição suspensa preventivamente',
  suspension_lifted: 'Suspensão preventiva removida',
  deceased: 'Óbito registrado',
  adopted: 'Adoção efetivada',
  availability_changed: 'Disponibilidade alterada',
  published: 'Publicado',
  unpublished: 'Despublicado',
};

/** Data de domínio (YYYY-MM-DD) exibida sem conversão de fuso. */
export function formatDate(value: string | null | undefined) {
  if (!value) return '—';
  const [y, m, d] = value.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export function formatDateTime(value: string) {
  return new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/** Data de hoje no fuso institucional provisório (o backend valida de novo). */
export function institutionToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}
