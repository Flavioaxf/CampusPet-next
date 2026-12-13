import {
  CARE_MODE_LABEL,
  HEALTH_EVENT_LABEL,
  HEALTH_LABEL,
  SPECIES_LABEL,
  formatDate,
} from '@/features/animals/labels';
import { OPERATION_LABEL, REQUEST_STATUS_LABEL } from '@/features/approvals/labels';
import { CATEGORY_KIND_LABEL, ENTRY_KIND_LABEL } from '@/features/finance/labels';

// B-03 (A-05): a auditoria guarda códigos técnicos (ação, entidade, campos e identificadores). Aqui eles
// viram texto para a gestora; identificadores internos não são exibidos (o animal tem link próprio).

export const ENTITY_LABEL: Record<string, string> = {
  profile: 'Equipe',
  animal: 'Animal',
  health_event: 'Evento de saúde',
  animal_photo: 'Foto',
  approval: 'Pendência',
  adoption: 'Adoção',
  adoption_request: 'Pedido de adoção',
  publication: 'Publicação',
  financial_entry: 'Lançamento',
  financial_category: 'Categoria financeira',
  financial_attachment: 'Comprovante',
  institution_settings: 'Configurações',
  portal_appearance: 'Aparência do portal',
  storage_cleanup: 'Limpeza de arquivos',
};

export const ACTION_LABEL: Record<string, string> = {
  'team.bootstrap_manager': 'Gestor inicial criado',
  'storage_cleanup.planned': 'Limpeza de arquivos simulada',
  'storage_cleanup.claimed': 'Limpeza de arquivos iniciada',
  'storage_cleanup.executed': 'Limpeza de arquivos executada',
  'team.member_registered': 'Membro convidado',
  'team.member_updated': 'Membro atualizado',
  'team.member_deactivated': 'Membro desativado',
  'team.member_reactivated': 'Membro reativado',
  'animal.created': 'Animal cadastrado',
  'animal.updated': 'Animal atualizado',
  'animal.archived': 'Animal arquivado',
  'animal.restored': 'Animal restaurado',
  'animal.suspended': 'Exposição suspensa',
  'animal.suspension_lifted': 'Suspensão revista e retirada',
  'animal.death_confirmed': 'Óbito confirmado',
  'health_event.created': 'Evento de saúde registrado',
  'health_event.revised': 'Evento de saúde corrigido',
  'animal_photo.added': 'Foto adicionada',
  'animal_photo.retired': 'Foto retirada',
  'publication.updated': 'Publicação atualizada',
  'approval.submitted': 'Pendência enviada para aprovação',
  'approval.approved': 'Pendência aprovada',
  'approval.rejected': 'Pendência rejeitada',
  'approval.cancelled': 'Pendência cancelada',
  'adoption.confirmed': 'Adoção efetivada',
  'adoption_request.received': 'Pedido de adoção recebido',
  'adoption_request.status_changed': 'Pedido de adoção atualizado',
  'portal.adoption_interest': 'Interesse recebido pelo portal',
  'financial_entry.confirmed': 'Lançamento registrado',
  'financial_entry.reversed': 'Lançamento estornado',
  'financial_category.created': 'Categoria criada',
  'financial_category.updated': 'Categoria atualizada',
  'financial_attachment.uploaded': 'Comprovante enviado',
  'institution_settings.updated': 'Configurações atualizadas',
  'institution_settings.logo_set': 'Logotipo enviado',
  'institution_settings.logo_removed': 'Logotipo removido',
  'portal_appearance.updated': 'Aparência do portal atualizada',
};

// Limpeza de arquivos (A-07): situação de cada item do plano.
const CLEANUP_STATUS_LABEL: Record<string, string> = {
  planned: 'planejados',
  skipped: 'mantidos',
  claimed: 'reservados',
  removed: 'removidos',
  failed: 'com falha',
};

const FIELD_LABEL: Record<string, string> = {
  active: 'Ativo',
  grace_hours: 'Carência (horas)',
  groups: 'Grupos de arquivos',
  counts: 'Arquivos',
  complete: 'Concluída',
  claimed: 'Reservados para remoção',
  skipped: 'Mantidos',
  preserved: 'Preservados (referência encontrada)',
  adoption_available: 'Disponível para adoção',
  amount: 'Valor',
  archived: 'Arquivado',
  attachments: 'Comprovantes',
  care_mode: 'Modalidade',
  cause: 'Motivo',
  cover_mode: 'Capa',
  effective_on: 'Data',
  estimated_value: 'Valor estimado',
  event_type: 'Tipo de evento',
  fields: 'Campos alterados',
  flags: 'Seções',
  from: 'De',
  to: 'Para',
  health_condition: 'Condição de saúde',
  kind: 'Tipo',
  mime_type: 'Formato',
  model: 'Modelo',
  name: 'Nome',
  operation_type: 'Operação',
  photos: 'Fotos',
  published: 'Publicado',
  removed_from_publication: 'Retirada da publicação',
  cover_cleared: 'Capa voltou à padrão',
  requests_closed: 'Pedidos encerrados',
  role: 'Perfil',
  role_from: 'Perfil anterior',
  role_to: 'Novo perfil',
  size_bytes: 'Tamanho',
  species: 'Espécie',
  timezone: 'Fuso horário',
  manager: 'Gestor',
  // Campos citados em "Campos alterados" e nas seções.
  description: 'descrição',
  primary_color: 'cor principal',
  secondary_color: 'cor secundária',
  general_contacts: 'contatos',
  whatsapp_number: 'WhatsApp de adoção',
  social_links: 'redes sociais',
  donation_info: 'formas de ajudar',
  portal_enabled: 'portal',
  institution_enabled: 'seção institucional',
  showcase_enabled: 'vitrine',
  form_enabled: 'formulário de interesse',
  whatsapp_enabled: 'WhatsApp',
  donations_enabled: 'doações',
  transparency_enabled: 'transparência',
  public_indicators_enabled: 'indicadores públicos',
  headline: 'frase de abertura',
  cover_publication_id: 'foto da capa',
  cover_focus_x: 'enquadramento',
  cover_focus_y: 'enquadramento',
  sex: 'sexo',
  birth_date: 'nascimento',
  notes: 'observações',
  display_name: 'nome',
};

// Igual a ROLE_LABEL (auth/profile), sem importar o cliente do Supabase junto.
const ROLE_LABEL: Record<string, string> = { manager: 'Gestor', volunteer: 'Voluntário' };
const CAUSE_LABEL: Record<string, string> = { pending_death: 'óbito em análise' };
const MODEL_LABEL: Record<string, string> = { classic: 'Clássico', photo: 'Foto em destaque', compact: 'Compacto' };
const COVER_LABEL: Record<string, string> = { default: 'padrão', none: 'sem foto', photo: 'foto escolhida' };
const MIME_LABEL: Record<string, string> = { 'image/jpeg': 'JPEG', 'image/png': 'PNG', 'application/pdf': 'PDF' };

/** Chaves que só guardam identificadores internos (UUID): não ajudam a gestora e não são exibidas. */
function hidden(key: string) {
  return key.endsWith('_id') || key.endsWith('_ids') || key === 'submitted_by';
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

function fieldName(key: string) {
  return FIELD_LABEL[key] ?? key.replaceAll('_', ' ');
}

function valueText(key: string, value: unknown, action: string): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'boolean') return value ? 'sim' : 'não';
  if (Array.isArray(value)) {
    if (key === 'fields') return [...new Set(value.map((v) => fieldName(String(v))))].join(', ');
    return value.length ? String(value.length) : null;
  }
  if (key === 'counts' && typeof value === 'object') {
    const parts = Object.entries(value as Record<string, unknown>)
      .filter(([, n]) => typeof n === 'number')
      .map(([k, n]) => `${n} ${CLEANUP_STATUS_LABEL[k] ?? k}`);
    return parts.length ? parts.join(', ') : null;
  }
  if (typeof value === 'object') {
    const parts = Object.entries(value as Record<string, unknown>)
      .map(([k, v]) => (typeof v === 'boolean' ? `${fieldName(k)} ${v ? 'ligado' : 'desligado'}` : null))
      .filter(Boolean);
    return parts.length ? parts.join(', ') : null;
  }
  const text = String(value);
  switch (key) {
    case 'amount':
    case 'estimated_value':
      return Number.isFinite(Number(text)) ? brl.format(Number(text)) : text;
    case 'effective_on':
      return formatDate(text);
    case 'kind':
      return (
        (ENTRY_KIND_LABEL as Record<string, string>)[text] ??
        (CATEGORY_KIND_LABEL as Record<string, string>)[text] ??
        text
      );
    case 'species':
      return (SPECIES_LABEL as Record<string, string>)[text] ?? text;
    case 'care_mode':
      return (CARE_MODE_LABEL as Record<string, string>)[text] ?? text;
    case 'health_condition':
      return (HEALTH_LABEL as Record<string, string>)[text] ?? text;
    case 'event_type':
      return (HEALTH_EVENT_LABEL as Record<string, string>)[text] ?? text;
    case 'role':
    case 'role_from':
    case 'role_to':
      return ROLE_LABEL[text] ?? text;
    case 'operation_type':
      return OPERATION_LABEL[text] ?? text;
    case 'from':
    case 'to':
      return action.startsWith('adoption_request.') ? (REQUEST_STATUS_LABEL[text] ?? text) : text;
    case 'cause':
      return CAUSE_LABEL[text] ?? text;
    case 'model':
      return MODEL_LABEL[text] ?? text;
    case 'cover_mode':
      return COVER_LABEL[text] ?? text;
    case 'mime_type':
      return MIME_LABEL[text] ?? text;
    case 'size_bytes':
      return `${Math.max(1, Math.round(Number(text) / 1024))} KB`;
    default:
      return text;
  }
}

/** Itens legíveis de `changes`, na ordem gravada, sem identificadores e sem valores vazios (B-42). */
export function describeChangeItems(action: string, changes: unknown): Array<{ label: string; value: string }> {
  if (!changes || typeof changes !== 'object') return [];
  return Object.entries(changes as Record<string, unknown>)
    .filter(([key]) => !hidden(key))
    .flatMap(([key, value]) => {
      const text = valueText(key, value, action);
      return text === null ? [] : [{ label: fieldName(key), value: text }];
    });
}

/** Resumo legível de `changes` em uma linha. */
export function describeChanges(action: string, changes: unknown): string {
  return describeChangeItems(action, changes)
    .map(({ label, value }) => `${label}: ${value}`)
    .join(' · ');
}
