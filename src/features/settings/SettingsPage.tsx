import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Globe, Plus, Trash2 } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Alert, Card, Spinner } from '@/components/ui/feedback';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { PhoneInput } from '@/components/ui/phone-input';
import { toAppError } from '@/lib/errors';
import { ImagePrepError, prepareImage } from '@/lib/image-resize';
import { parsePhone, phoneError, toInternational } from '@/lib/phone';
import { cn } from '@/lib/utils';
import { AppearanceCard } from './AppearanceCard';
import { SAVE_BAR_SCROLL_MARGIN, SaveBar, type Feedback } from './SaveBar';
import { contrastWithWhite, isValidHexColor, MIN_CONTRAST, TIMEZONE_OPTIONS } from '@/lib/institution';
import {
  useRemoveLogo,
  useSettings,
  useLogoUrl,
  useUpdateSettings,
  useUploadLogo,
  type SettingsInput,
  type SettingsRow,
} from './api';

type Flag = keyof Pick<
  SettingsInput,
  | 'portal_enabled'
  | 'institution_enabled'
  | 'donations_enabled'
  | 'showcase_enabled'
  | 'form_enabled'
  | 'whatsapp_enabled'
  | 'transparency_enabled'
  | 'public_indicators_enabled'
>;

type FlagInfo = {
  key: Flag;
  label: string;
  hint: string;
  requires?: Flag[];
  /** Sujeito da mensagem de confirmação ("A seção Como ajudar foi ocultada do portal."). */
  noun: string;
  feminine: boolean;
};

const PORTAL_FLAG: FlagInfo = {
  key: 'portal_enabled',
  label: 'Portal público',
  hint: 'Sem o portal, nenhuma seção pública nem o logotipo ficam acessíveis a visitantes. O painel da equipe continua funcionando.',
  noun: 'O portal público',
  feminine: false,
};

// Dependências de RN-17: o efeito público exige portal (e vitrine, para formulário e WhatsApp).
const SECTION_FLAGS: FlagInfo[] = [
  {
    key: 'institution_enabled',
    label: 'Sobre a instituição',
    hint: 'Descrição, contatos gerais e redes sociais.',
    requires: ['portal_enabled'],
    noun: 'A seção Sobre a instituição',
    feminine: true,
  },
  {
    key: 'donations_enabled',
    label: 'Como ajudar',
    hint: 'Informações para doações (exige o texto preenchido).',
    requires: ['portal_enabled'],
    noun: 'A seção Como ajudar',
    feminine: true,
  },
  {
    key: 'showcase_enabled',
    label: 'Vitrine de adoção',
    hint: 'Galeria e perfis dos animais publicados e elegíveis. Desligar impede novos interesses.',
    requires: ['portal_enabled'],
    noun: 'A vitrine de adoção',
    feminine: true,
  },
  {
    key: 'form_enabled',
    label: 'Formulário de interesse',
    hint: 'Visitantes enviam interesse sem criar conta. Independe do WhatsApp.',
    requires: ['portal_enabled', 'showcase_enabled'],
    noun: 'O formulário de interesse',
    feminine: false,
  },
  {
    key: 'whatsapp_enabled',
    label: 'WhatsApp de adoção',
    hint: 'Botão com o número específico de adoção (exige o número). Independe do formulário.',
    requires: ['portal_enabled', 'showcase_enabled'],
    noun: 'O botão de WhatsApp de adoção',
    feminine: false,
  },
  {
    key: 'transparency_enabled',
    label: 'Transparência financeira',
    hint: 'Somente totais agregados do período (receitas, despesas, resultado e saldo das movimentações registradas).',
    requires: ['portal_enabled'],
    noun: 'A seção Transparência financeira',
    feminine: true,
  },
  {
    key: 'public_indicators_enabled',
    label: 'Indicadores institucionais',
    hint: 'Animais em acompanhamento, animais na vitrine e adoções no período.',
    requires: ['portal_enabled'],
    noun: 'A seção Indicadores institucionais',
    feminine: true,
  },
];

const FLAGS = [PORTAL_FLAG, ...SECTION_FLAGS];

function toInput(row: SettingsRow): SettingsInput {
  const contacts = (row.general_contacts ?? {}) as SettingsInput['general_contacts'];
  const links = (Array.isArray(row.social_links) ? row.social_links : []) as SettingsInput['social_links'];
  return {
    name: row.name,
    description: row.description,
    primary_color: row.primary_color,
    secondary_color: row.secondary_color,
    general_contacts: { email: contacts.email ?? '', phone: contacts.phone ?? '', address: contacts.address ?? '' },
    // Guardado só com dígitos e sempre com DDI; o formulário usa "+".
    whatsapp_number: row.whatsapp_number ? `+${row.whatsapp_number}` : null,
    social_links: links,
    donation_info: row.donation_info,
    timezone: row.timezone,
    portal_enabled: row.portal_enabled,
    institution_enabled: row.institution_enabled,
    donations_enabled: row.donations_enabled,
    showcase_enabled: row.showcase_enabled,
    form_enabled: row.form_enabled,
    whatsapp_enabled: row.whatsapp_enabled,
    transparency_enabled: row.transparency_enabled,
    public_indicators_enabled: row.public_indicators_enabled,
  };
}

const blankToNull = (v: string | null | undefined) => (v && v.trim() !== '' ? v.trim() : null);

/** "+DDI número". Um telefone antigo sem DDI e fora do formato brasileiro segue como está. */
function canonicalPhone(value: string | null | undefined) {
  const text = blankToNull(value);
  if (!text) return null;
  const phone = parsePhone(text);
  return phone.country === 'other' && !text.startsWith('+') ? text : toInternational(phone) || null;
}

/** O que de fato é enviado; também serve para comparar o formulário com o que está salvo. */
function normalize(form: SettingsInput): SettingsInput {
  return {
    ...form,
    name: form.name.trim(),
    description: blankToNull(form.description),
    primary_color: form.primary_color.toLowerCase(),
    secondary_color: form.secondary_color.toLowerCase(),
    general_contacts: Object.fromEntries(
      (['email', 'phone', 'address'] as const)
        .map(
          (k) =>
            [
              k,
              k === 'phone' ? canonicalPhone(form.general_contacts.phone) : blankToNull(form.general_contacts[k]),
            ] as const,
        )
        .filter(([, v]) => v !== null),
    ),
    whatsapp_number: canonicalPhone(form.whatsapp_number),
    donation_info: blankToNull(form.donation_info),
    social_links: form.social_links.map((l) => ({ label: l.label.trim(), url: l.url.trim() })),
  };
}

const FIELDS: Array<{ label: string; get: (s: SettingsInput) => unknown }> = [
  { label: 'nome da instituição', get: (s) => s.name },
  { label: 'descrição', get: (s) => s.description },
  { label: 'cor principal', get: (s) => s.primary_color },
  { label: 'cor secundária', get: (s) => s.secondary_color },
  { label: 'e-mail geral', get: (s) => s.general_contacts.email ?? null },
  { label: 'telefone geral', get: (s) => s.general_contacts.phone ?? null },
  { label: 'endereço ou região', get: (s) => s.general_contacts.address ?? null },
  { label: 'número do WhatsApp de adoção', get: (s) => s.whatsapp_number },
  { label: 'informações para doações', get: (s) => s.donation_info },
  { label: 'redes sociais', get: (s) => JSON.stringify(s.social_links) },
  { label: 'fuso horário', get: (s) => s.timezone },
];

/** Mensagem de confirmação: específica quando há uma só alteração (ex.: uma seção ocultada). */
function describeGeneral(before: SettingsInput, after: SettingsInput): string {
  const fields = FIELDS.filter((f) => f.get(before) !== f.get(after)).map((f) => f.label);
  const flags = FLAGS.filter((f) => before[f.key] !== after[f.key]);
  const total = fields.length + flags.length;
  if (total === 0) return 'Configurações gerais salvas.';
  if (total > 1) {
    const labels = [...fields, ...flags.map((f) => f.label)];
    return `Configurações gerais salvas: ${total} alterações (${labels.join(', ')}).`;
  }
  const [field] = fields;
  if (field) return `Alteração salva: ${field}.`;
  const flag = flags[0]!;
  const on = after[flag.key];
  if (flag.key === 'portal_enabled') {
    return on
      ? 'O portal público foi ligado. Visitantes já podem acessá-lo.'
      : 'O portal público foi desligado. Visitantes perderam o acesso; a equipe continua usando o painel.';
  }
  // Com um pré-requisito desligado (RN-17) a opção não aparece nem antes nem depois: confirma só a
  // preferência, sem dizer que algo foi exibido ou ocultado.
  const missing = (flag.requires ?? []).filter((r) => !after[r]);
  if (missing.length > 0) {
    const labels = missing.map((m) => FLAGS.find((f) => f.key === m)?.label).join(' e ');
    return on
      ? `A opção ${flag.label} foi ativada e salva, mas ainda não aparece para visitantes. Para exibi-la, ative também: ${labels}.`
      : `A opção ${flag.label} foi desativada e salva. Ela já não aparecia para visitantes, porque ${missing.length > 1 ? `${labels} estão desligados` : `${labels} está desligado`}.`;
  }
  const verb = on ? (flag.feminine ? 'exibida no' : 'exibido no') : flag.feminine ? 'ocultada do' : 'ocultado do';
  return `${flag.noun} foi ${verb} portal.`;
}

const ERROR_LABELS: Record<string, string> = {
  name: 'nome da instituição',
  primary_color: 'cor principal',
  secondary_color: 'cor secundária',
  whatsapp_number: 'WhatsApp de adoção',
  donation_info: 'informações para doações',
};

type TabId = 'geral' | 'capa';
const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'geral', label: 'Configurações gerais' },
  { id: 'capa', label: 'Modelo e capa' },
];

/**
 * Configurações em duas abas, cada uma com o próprio botão de salvar. As duas ficam montadas: trocar
 * de aba guarda o que foi preenchido, e a aba com alterações não salvas fica marcada.
 */
export function SettingsPage() {
  const settings = useSettings();
  const [tab, setTab] = useState<TabId>('geral');
  const [dirty, setDirty] = useState<Record<TabId, boolean>>({ geral: false, capa: false });
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});
  const markGeneral = useCallback((d: boolean) => setDirty((s) => (s.geral === d ? s : { ...s, geral: d })), []);
  const markCover = useCallback((d: boolean) => setDirty((s) => (s.capa === d ? s : { ...s, capa: d })), []);
  // Última gravação confirmada das configurações gerais (valores enviados e versão devolvida). Vale para
  // as duas abas enquanto a leitura não alcança essa versão (releitura lenta ou que falhou).
  const [confirmed, setConfirmed] = useState<{ values: SettingsInput; version: number } | null>(null);

  if (settings.isPending) return <Spinner />;
  // Só a primeira leitura sem dados troca a tela pelo erro; uma releitura que falha mantém os formulários
  // (e os rascunhos) montados com os últimos dados.
  if (!settings.data) return <Alert tone="error">{toAppError(settings.error).message}</Alert>;
  const row: SettingsRow =
    confirmed && confirmed.version > Number(settings.data.version)
      ? ({ ...settings.data, ...confirmed.values, version: confirmed.version } as SettingsRow)
      : settings.data;

  // Padrão de abas (WAI-ARIA): setas, Home e End mudam de aba; Tab segue para o conteúdo.
  const onKeyDown = (event: KeyboardEvent) => {
    const i = TABS.findIndex((t) => t.id === tab);
    const next =
      event.key === 'ArrowRight'
        ? (i + 1) % TABS.length
        : event.key === 'ArrowLeft'
          ? (i - 1 + TABS.length) % TABS.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? TABS.length - 1
              : null;
    const target = next === null ? undefined : TABS[next];
    if (!target) return;
    event.preventDefault();
    setTab(target.id);
    tabRefs.current[target.id]?.focus();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Configurações</h1>
        <p className="text-sm text-slate-600">
          Última alteração: {new Date(row.updated_at).toLocaleString('pt-BR')}
          {row.updated_by_name ? ` por ${row.updated_by_name}` : ''}.
        </p>
      </div>

      {settings.isError && (
        <Alert tone="error">
          Não foi possível atualizar as configurações: {toAppError(settings.error).message} O que está na tela foi
          mantido.{' '}
          <Button variant="link" onClick={() => void settings.refetch()}>
            Tentar de novo
          </Button>
        </Alert>
      )}

      <div
        role="tablist"
        aria-label="Partes das configurações"
        className="grid grid-cols-2 gap-1 border-b border-slate-300 sm:flex"
        onKeyDown={onKeyDown}
      >
        {TABS.map((t) => {
          const selected = tab === t.id;
          return (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[t.id] = el;
              }}
              id={`aba-${t.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`painel-${t.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setTab(t.id)}
              className={cn(
                // No celular as duas abas dividem a largura e a marca de pendência fica abaixo do nome.
                '-mb-px flex min-h-11 flex-col items-center justify-center gap-1 rounded-t-md border-b-2 px-2 py-2 text-center text-sm sm:shrink-0 sm:flex-row sm:gap-2 sm:px-4 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
                selected
                  ? 'border-brand-700 text-brand-800'
                  : 'border-transparent text-slate-700 hover:border-slate-400 hover:text-slate-900',
              )}
            >
              {t.label}
              {dirty[t.id] && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                  <span className="sr-only">, </span>Alterações pendentes
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id="painel-geral" aria-labelledby="aba-geral" hidden={tab !== 'geral'}>
        <GeneralSettings row={row} onDirtyChange={markGeneral} onConfirmed={setConfirmed} />
      </div>
      <div role="tabpanel" id="painel-capa" aria-labelledby="aba-capa" hidden={tab !== 'capa'}>
        <AppearanceCard settings={row} onDirtyChange={markCover} generalPending={dirty.geral} />
      </div>
    </div>
  );
}

/**
 * Aba Configurações gerais. O rascunho guarda a versão de onde partiu: se outra pessoa salvar no
 * meio tempo, o envio é recusado (versão esperada) e o rascunho continua na tela.
 */
function GeneralSettings({
  row,
  onDirtyChange,
  onConfirmed,
}: {
  row: SettingsRow;
  onDirtyChange: (dirty: boolean) => void;
  onConfirmed: (saved: { values: SettingsInput; version: number }) => void;
}) {
  const update = useUpdateSettings();
  const version = Number(row.version);
  const saved = useMemo(() => toInput(row), [row]);
  // Rascunho: valores na tela, versão de onde partiu e o que estava salvo nela (`origin`, normalizado).
  // `row` já traz a última gravação confirmada enquanto a leitura não a alcança (ver SettingsPage).
  const [draft, setDraft] = useState<{ values: SettingsInput; version: number; origin: SettingsInput } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [confirmOff, setConfirmOff] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  // Alterado = diferente do que estava salvo na versão de origem (não da versão mais recente).
  const dirty = !!draft && JSON.stringify(normalize(draft.values)) !== JSON.stringify(draft.origin);
  // Rascunho sem diferença real só vale na mesma versão (preserva espaços em digitação).
  const live = draft && (dirty || draft.version === version) ? draft : null;
  const form = live?.values ?? saved;
  /** O que está salvo, do ponto de vista desta tela (a leitura mais recente ou a gravação confirmada). */
  const base = live?.origin ?? normalize(saved);

  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  const set = <K extends keyof SettingsInput>(key: K, value: SettingsInput[K]) =>
    setDraft(() => {
      const from = live ?? { values: saved, version, origin: normalize(saved) };
      return { values: { ...from.values, [key]: value }, version: from.version, origin: from.origin };
    });

  const discard = () => {
    setDraft(null);
    setErrors({});
    setFeedback(null);
  };

  const validate = (): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!form.name.trim()) e.name = 'Informe o nome da instituição.';
    for (const key of ['primary_color', 'secondary_color'] as const) {
      if (!isValidHexColor(form[key])) e[key] = 'Use uma cor no formato #RRGGBB.';
      else if (contrastWithWhite(form[key]) < MIN_CONTRAST)
        e[key] = 'Escolha um tom mais escuro: o texto branco dos botões não ficaria legível nesta cor.';
    }
    // Um telefone salvo antes do campo com país não impede salvar o resto: só é conferido se mudar.
    const phone = canonicalPhone(form.general_contacts.phone);
    if (phone !== (base.general_contacts.phone ?? null)) {
      const problem = phoneError(phone);
      if (problem) e.phone = problem;
    }
    const whatsapp = canonicalPhone(form.whatsapp_number);
    if (form.whatsapp_enabled && !whatsapp) e.whatsapp_number = 'Informe o número para ativar o WhatsApp de adoção.';
    else if (whatsapp !== base.whatsapp_number) {
      const problem = phoneError(whatsapp, { mobileApp: true });
      if (problem) e.whatsapp_number = problem;
    }
    if (form.donations_enabled && !blankToNull(form.donation_info))
      e.donation_info = 'Preencha as informações para ativar a seção Como ajudar.';
    form.social_links.forEach((l, i) => {
      if (!l.label.trim() || !/^https:\/\//.test(l.url.trim())) e[`social_${i}`] = 'Informe nome e endereço https://.';
    });
    return e;
  };

  const save = async () => {
    const expected = live?.version ?? version;
    const payload = normalize(form);
    try {
      const confirmed = Number(await update.mutateAsync({ version: expected, settings: payload }));
      // Só depois da confirmação do servidor.
      setFeedback({ tone: 'success', text: describeGeneral(base, payload) });
      onConfirmed({ values: payload, version: confirmed });
      setDraft(null);
    } catch (err) {
      const error = toAppError(err);
      setFeedback({
        tone: 'error',
        text:
          error.code === 'version_conflict'
            ? 'Outra pessoa salvou as configurações gerais enquanto você editava, e nada foi gravado. Suas alterações continuam na tela: anote o que precisar, clique em Descartar para carregar a versão atual e refaça as alterações.'
            : `Não foi possível salvar: ${error.message} Suas alterações continuam na tela; tente salvar de novo.`,
      });
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    // Enter num campo durante o salvamento não envia de novo (o segundo envio daria conflito de versão).
    if (update.isPending) return;
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length > 0) {
      const labels = Object.keys(e).map((k) =>
        k.startsWith('social_') ? `rede social ${Number(k.slice(7)) + 1}` : ERROR_LABELS[k],
      );
      setFeedback({
        tone: 'error',
        text: `Nada foi salvo. Corrija ${labels.length === 1 ? 'o campo destacado' : 'os campos destacados'} em vermelho (${labels.join(', ')}); suas alterações continuam na tela.`,
      });
      // Leva ao primeiro campo com erro (a margem de rolagem o deixa acima da barra).
      setTimeout(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 0);
      return;
    }
    setFeedback(null);
    if (base.portal_enabled && !form.portal_enabled) {
      setConfirmOff(true);
      return;
    }
    void save();
  };

  const publicImpact = FLAGS.some((f) => form[f.key] !== base[f.key]);
  const portalOn = form.portal_enabled;

  return (
    <>
      <form
        ref={formRef}
        className={cn('space-y-6', SAVE_BAR_SCROLL_MARGIN)}
        onSubmit={submit}
        noValidate
        aria-label="Configurações gerais"
      >
        {/* Durante o envio os campos ficam bloqueados: nada digitado depois do envio se perde na resposta. */}
        <fieldset disabled={update.isPending} className="min-w-0 space-y-6">
          <Card className="space-y-4">
            <h2 className="text-lg font-semibold">Identidade e cores</h2>
            <LogoSection hasLogo={row.has_logo} stamp={row.logo_updated_at} />
            <Field label="Nome da instituição" required error={errors.name}>
              {(p) => <Input {...p} value={form.name} maxLength={120} onChange={(e) => set('name', e.target.value)} />}
            </Field>
            <Field label="Descrição" hint="Exibida na seção Sobre (até 2000 caracteres).">
              {(p) => (
                <Textarea
                  {...p}
                  value={form.description ?? ''}
                  maxLength={2000}
                  onChange={(e) => set('description', e.target.value)}
                />
              )}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <ColorField
                label="Cor principal"
                value={form.primary_color}
                error={errors.primary_color}
                onChange={(v) => set('primary_color', v)}
              />
              <ColorField
                label="Cor secundária"
                value={form.secondary_color}
                error={errors.secondary_color}
                onChange={(v) => set('secondary_color', v)}
              />
            </div>
          </Card>

          <Card className="space-y-4">
            <h2 className="text-lg font-semibold">Contatos e doações</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="E-mail geral">
                {(p) => (
                  <Input
                    {...p}
                    type="email"
                    value={form.general_contacts.email ?? ''}
                    onChange={(e) => set('general_contacts', { ...form.general_contacts, email: e.target.value })}
                  />
                )}
              </Field>
              <Field label="Telefone geral" error={errors.phone}>
                {(p) => (
                  <PhoneInput
                    {...p}
                    label="Telefone geral"
                    value={form.general_contacts.phone ?? ''}
                    onChange={(phone) => set('general_contacts', { ...form.general_contacts, phone })}
                  />
                )}
              </Field>
            </div>
            <Field label="Endereço ou região de atuação" hint="Evite localização sensível de animais.">
              {(p) => (
                <Input
                  {...p}
                  maxLength={200}
                  value={form.general_contacts.address ?? ''}
                  onChange={(e) => set('general_contacts', { ...form.general_contacts, address: e.target.value })}
                />
              )}
            </Field>
            <Field
              label="WhatsApp de adoção"
              error={errors.whatsapp_number}
              hint="Número que atende os interessados em adotar, com DDD. Distinto dos contatos gerais."
            >
              {(p) => (
                <PhoneInput
                  {...p}
                  label="WhatsApp de adoção"
                  value={form.whatsapp_number ?? ''}
                  onChange={(number) => set('whatsapp_number', number)}
                />
              )}
            </Field>
            <Field label="Informações para doações" error={errors.donation_info} hint="Exibidas na seção Como ajudar.">
              {(p) => (
                <Textarea
                  {...p}
                  maxLength={2000}
                  value={form.donation_info ?? ''}
                  onChange={(e) => set('donation_info', e.target.value)}
                />
              )}
            </Field>
            <fieldset className="space-y-3">
              <legend className="text-sm font-medium text-slate-800">Redes sociais (até 6, somente https)</legend>
              {form.social_links.map((link, i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-[10rem_1fr_auto] sm:items-start">
                  <Input
                    aria-label={`Nome da rede ${i + 1}`}
                    placeholder="Instagram"
                    maxLength={40}
                    value={link.label}
                    aria-invalid={errors[`social_${i}`] ? true : undefined}
                    onChange={(e) =>
                      set(
                        'social_links',
                        form.social_links.map((l, j) => (j === i ? { ...l, label: e.target.value } : l)),
                      )
                    }
                  />
                  <Input
                    aria-label={`Endereço da rede ${i + 1}`}
                    placeholder="https://"
                    maxLength={300}
                    value={link.url}
                    aria-invalid={errors[`social_${i}`] ? true : undefined}
                    onChange={(e) =>
                      set(
                        'social_links',
                        form.social_links.map((l, j) => (j === i ? { ...l, url: e.target.value } : l)),
                      )
                    }
                  />
                  <Button
                    variant="ghost"
                    onClick={() =>
                      set(
                        'social_links',
                        form.social_links.filter((_, j) => j !== i),
                      )
                    }
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    <span className="sr-only">Remover rede {i + 1}</span>
                  </Button>
                  {errors[`social_${i}`] && (
                    <p className="text-sm text-red-700 sm:col-span-3">{errors[`social_${i}`]}</p>
                  )}
                </div>
              ))}
              {form.social_links.length < 6 && (
                <Button
                  variant="outline"
                  onClick={() => set('social_links', [...form.social_links, { label: '', url: '' }])}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  Adicionar rede
                </Button>
              )}
            </fieldset>
          </Card>

          <Card className="space-y-5">
            <h2 className="text-lg font-semibold">Preferências e seções públicas</h2>
            <Field
              label="Fuso horário institucional"
              hint="Escolha a linha do seu estado. Define a data de hoje para validar datas e períodos."
            >
              {(p) => (
                <Select {...p} value={form.timezone} onChange={(e) => set('timezone', e.target.value)}>
                  {!TIMEZONE_OPTIONS.some((tz) => tz.value === form.timezone) && (
                    <option value={form.timezone}>{form.timezone}</option>
                  )}
                  {TIMEZONE_OPTIONS.map((tz) => (
                    <option key={tz.value} value={tz.value}>
                      {tz.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>

            <div
              className={cn(
                'flex flex-wrap gap-x-3 rounded-lg border p-4 sm:flex-nowrap',
                portalOn ? 'border-emerald-300 bg-emerald-50' : 'border-slate-300 bg-slate-50',
              )}
            >
              <input
                id="flag-portal_enabled"
                type="checkbox"
                className="mt-1 size-6 shrink-0 accent-brand-700"
                checked={portalOn}
                onChange={(e) => set('portal_enabled', e.target.checked)}
              />
              <label htmlFor="flag-portal_enabled" className="min-w-0 flex-1 text-sm">
                <span className="block text-base font-semibold text-slate-900">
                  {PORTAL_FLAG.label}{' '}
                  <span className={cn('text-sm font-medium', portalOn ? 'text-emerald-800' : 'text-slate-700')}>
                    ({portalOn ? 'ligado' : 'desligado'})
                  </span>
                </span>
                <span className="block text-slate-700">{PORTAL_FLAG.hint}</span>
              </label>
              {/* Só com o portal ligado e salvo: antes disso, o visitante ainda não o vê. */}
              {base.portal_enabled && (
                <Link
                  to="/"
                  className="ml-9 inline-flex min-h-11 basis-full items-center gap-2 text-sm sm:ml-auto sm:shrink-0 sm:basis-auto sm:self-center text-brand-700 underline underline-offset-4"
                >
                  <Globe className="size-4" aria-hidden="true" />
                  Ver o portal
                </Link>
              )}
            </div>

            <fieldset className="space-y-3">
              <legend className="text-sm font-semibold text-slate-800">Seções do portal</legend>
              <p className="text-sm text-slate-700">
                Todas começam desligadas. A desativação vale na origem dos dados (API), não apenas no menu.
              </p>
              <ul className="space-y-3">
                {SECTION_FLAGS.map((flag) => {
                  const missing = (flag.requires ?? []).filter((r) => !form[r]);
                  return (
                    <li key={flag.key} className="flex gap-3">
                      <input
                        id={`flag-${flag.key}`}
                        type="checkbox"
                        className="mt-1 size-6 shrink-0 accent-brand-700"
                        checked={form[flag.key]}
                        onChange={(e) => set(flag.key, e.target.checked)}
                      />
                      <label htmlFor={`flag-${flag.key}`} className="text-sm">
                        <span className="block font-medium text-slate-900">{flag.label}</span>
                        <span className="block text-slate-700">{flag.hint}</span>
                        {form[flag.key] && missing.length > 0 && (
                          <span className="block text-amber-800">
                            Sem efeito enquanto {missing.map((m) => FLAGS.find((f) => f.key === m)?.label).join(' e ')}{' '}
                            estiver desligado.
                          </span>
                        )}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
            {publicImpact && (
              <Alert tone="info">
                Ao salvar, o que visitantes podem ver muda imediatamente. Links de fotos já emitidos continuam válidos
                por até 5 minutos.
              </Alert>
            )}
          </Card>
        </fieldset>

        <SaveBar
          dirty={dirty}
          saving={update.isPending}
          saveLabel="Salvar configurações gerais"
          feedback={feedback}
          onDiscard={discard}
        />
      </form>

      <Dialog
        open={confirmOff}
        title="Desligar o portal público?"
        description={
          <div className="space-y-2">
            <p>
              Ao salvar, visitantes perdem o acesso a todas as páginas do portal: vitrine, formulário de interesse e
              demais seções.
            </p>
            <p>A equipe continua acessando o painel normalmente, e o portal pode ser ligado de novo depois.</p>
          </div>
        }
        onClose={() => setConfirmOff(false)}
      >
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirmOff(false)}>
            Cancelar
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              setConfirmOff(false);
              void save();
            }}
          >
            Desligar o portal e salvar
          </Button>
        </div>
      </Dialog>
    </>
  );
}

function ColorField({
  label,
  value,
  error,
  onChange,
}: {
  label: string;
  value: string;
  error?: string;
  onChange: (v: string) => void;
}) {
  const ratio = contrastWithWhite(value);
  return (
    <Field label={label} error={error} hint={isValidHexColor(value) ? `Contraste com branco: ${ratio}:1` : undefined}>
      {(p) => (
        <div className="flex items-center gap-2">
          <input
            type="color"
            aria-label={`${label} (seletor)`}
            className="h-11 w-14 shrink-0 cursor-pointer rounded-md border border-slate-500 bg-surface"
            value={isValidHexColor(value) ? value : '#000000'}
            onChange={(e) => onChange(e.target.value)}
          />
          <Input {...p} value={value} maxLength={7} onChange={(e) => onChange(e.target.value.trim())} />
          <span
            className="inline-flex min-h-11 shrink-0 items-center rounded-md px-3 text-sm font-medium text-white"
            style={{ backgroundColor: isValidHexColor(value) ? value : '#000000' }}
            aria-hidden="true"
          >
            Exemplo
          </span>
        </div>
      )}
    </Field>
  );
}

const PREP_MESSAGES: Record<ImagePrepError['code'], string> = {
  unsupported_type: 'Envie uma imagem JPEG ou PNG.',
  input_too_large: 'O arquivo original excede 20 MB.',
  decode_failed: 'Não foi possível ler a imagem.',
  output_too_large: 'A imagem continua acima de 5 MB após o redimensionamento.',
};

/** Logotipo: enviado e removido na hora, fora do botão de salvar da aba. */
function LogoSection({ hasLogo, stamp }: { hasLogo: boolean; stamp: string | null }) {
  const upload = useUploadLogo();
  const remove = useRemoveLogo();
  const logoUrl = useLogoUrl('staff', hasLogo, stamp);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const busy = upload.isPending || remove.isPending;
  return (
    <section aria-labelledby="logo-titulo" className="space-y-3 rounded-lg border border-slate-200 p-4">
      <div>
        <h3 id="logo-titulo" className="font-semibold text-slate-900">
          Logotipo
        </h3>
        <p className="text-sm text-slate-700">
          O logotipo é atualizado separadamente: enviar ou remover vale na hora, sem o botão de salvar. Visitantes só o
          veem com o portal ativo; a equipe o vê no painel em qualquer caso.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-[6rem_minmax(0,1fr)] sm:items-start">
        <div className="flex size-24 items-center justify-center rounded-md border border-slate-200 bg-slate-50">
          {logoUrl ? (
            <img src={logoUrl} alt="Logotipo atual" className="max-h-20 max-w-20 object-contain" />
          ) : (
            <span className="text-xs text-slate-600">{hasLogo ? 'Carregando…' : 'Sem logotipo'}</span>
          )}
        </div>
        <div className="min-w-0 space-y-2">
          <Field label="Enviar novo logotipo" hint="JPEG ou PNG, até 5 MB. Metadados são removidos antes do envio.">
            {(p) => (
              <Input
                {...p}
                type="file"
                accept="image/jpeg,image/png"
                disabled={busy}
                className="py-2"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  setFeedback(null);
                  try {
                    await upload.mutateAsync(await prepareImage(file));
                    setFeedback({ tone: 'success', text: 'Logotipo atualizado.' });
                  } catch (err) {
                    setFeedback({
                      tone: 'error',
                      text: err instanceof ImagePrepError ? PREP_MESSAGES[err.code] : toAppError(err).message,
                    });
                  }
                }}
              />
            )}
          </Field>
          {hasLogo && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={async () => {
                setFeedback(null);
                try {
                  await remove.mutateAsync();
                  setFeedback({ tone: 'success', text: 'Logotipo removido.' });
                } catch (err) {
                  setFeedback({ tone: 'error', text: toAppError(err).message });
                }
              }}
            >
              Remover logotipo
            </Button>
          )}
        </div>
      </div>
      {feedback && <Alert tone={feedback.tone}>{feedback.text}</Alert>}
    </section>
  );
}
