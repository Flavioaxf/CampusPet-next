// Rótulos em português dos domínios financeiros da E4 (RF-09, 04 §4).

export type EntryKind = 'monetary_donation' | 'material_donation' | 'expense';
export type CategoryKind = 'donation' | 'expense';

export const ENTRY_KIND_LABEL: Record<EntryKind, string> = {
  monetary_donation: 'Doação em dinheiro',
  material_donation: 'Doação material',
  expense: 'Despesa',
};

export const CATEGORY_KIND_LABEL: Record<CategoryKind, string> = {
  donation: 'Doações',
  expense: 'Despesas',
};

export const METHOD_LABEL: Record<string, string> = {
  pix: 'Pix',
  cash: 'Dinheiro',
  bank_transfer: 'Transferência bancária',
  card: 'Cartão',
  other: 'Outro',
};

export function categoryKindOf(kind: EntryKind): CategoryKind {
  return kind === 'expense' ? 'expense' : 'donation';
}

export const MAX_ATTACHMENTS = 5;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_ACCEPT = 'image/jpeg,image/png,application/pdf';
