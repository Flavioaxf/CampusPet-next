import { useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert, Card, Spinner } from '@/components/ui/feedback';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { toAppError } from '@/lib/errors';
import { ImagePrepError, prepareImage } from '@/lib/image-resize';
import { AppearanceCard } from './AppearanceCard';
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

// Dependências de RN-17: o efeito público exige portal (e vitrine, para formulário e WhatsApp).
const FLAGS: Array<{ key: Flag; label: string; hint: string; requires?: Flag[] }> = [
  {
    key: 'portal_enabled',
    label: 'Portal público',
    hint: 'Sem o portal, nenhuma seção pública nem o logotipo ficam acessíveis a visitantes. O painel da equipe continua funcionando.',
  },
  {
    key: 'institution_enabled',
    label: 'Sobre a instituição',
    hint: 'Descrição, contatos gerais e redes sociais.',
    requires: ['portal_enabled'],
  },
  {
    key: 'donations_enabled',
    label: 'Como ajudar',
    hint: 'Informações para doações (exige o texto preenchido).',
    requires: ['portal_enabled'],
  },
  {
    key: 'showcase_enabled',
    label: 'Vitrine de adoção',
    hint: 'Galeria e perfis dos animais publicados e elegíveis. Desligar impede novos interesses.',
    requires: ['portal_enabled'],
  },
  {
    key: 'form_enabled',
    label: 'Formulário de interesse',
    hint: 'Visitantes enviam interesse sem criar conta. Independe do WhatsApp.',
    requires: ['portal_enabled', 'showcase_enabled'],
  },
  {
    key: 'whatsapp_enabled',
    label: 'WhatsApp de adoção',
    hint: 'Botão com o número específico de adoção (exige o número). Independe do formulário.',
    requires: ['portal_enabled', 'showcase_enabled'],
  },
  {
    key: 'transparency_enabled',
    label: 'Transparência financeira',
    hint: 'Somente totais agregados do período (receitas, despesas, resultado e saldo das movimentações registradas).',
    requires: ['portal_enabled'],
  },
  {
    key: 'public_indicators_enabled',
    label: 'Indicadores institucionais',
    hint: 'Animais em acompanhamento, animais na vitrine e adoções no período.',
    requires: ['portal_enabled'],
  },
];

function toInput(row: SettingsRow): SettingsInput {
  const contacts = (row.general_contacts ?? {}) as SettingsInput['general_contacts'];
  const links = (Array.isArray(row.social_links) ? row.social_links : []) as SettingsInput['social_links'];
  return {
    name: row.name,
    description: row.description,
    primary_color: row.primary_color,
    secondary_color: row.secondary_color,
    general_contacts: { email: contacts.email ?? '', phone: contacts.phone ?? '', address: contacts.address ?? '' },
    whatsapp_number: row.whatsapp_number,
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

type Feedback = { tone: 'success' | 'error'; text: string } | null;

export function SettingsPage() {
  const settings = useSettings();
  // Fora do formulário: a mensagem sobrevive à remontagem após salvar.
  const [feedback, setFeedback] = useState<Feedback>(null);
  if (settings.isPending) return <Spinner />;
  if (settings.isError) return <Alert tone="error">{toAppError(settings.error).message}</Alert>;
  // Remonta o formulário quando a versão muda (após salvar ou recarregar).
  return <SettingsForm key={settings.data.version} row={settings.data} feedback={feedback} setFeedback={setFeedback} />;
}

function SettingsForm({
  row,
  feedback,
  setFeedback,
}: {
  row: SettingsRow;
  feedback: Feedback;
  setFeedback: (f: Feedback) => void;
}) {
  const update = useUpdateSettings();
  const [form, setForm] = useState<SettingsInput>(() => toInput(row));
  const [errors, setErrors] = useState<Record<string, string>>({});

  const set = <K extends keyof SettingsInput>(key: K, value: SettingsInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const validate = (): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!form.name.trim()) e.name = 'Informe o nome da instituição.';
    for (const key of ['primary_color', 'secondary_color'] as const) {
      if (!isValidHexColor(form[key])) e[key] = 'Use uma cor no formato #RRGGBB.';
      else if (contrastWithWhite(form[key]) < MIN_CONTRAST)
        e[key] = `Contraste insuficiente com o branco (mínimo ${MIN_CONTRAST}:1).`;
    }
    if (form.whatsapp_enabled && !blankToNull(form.whatsapp_number))
      e.whatsapp_number = 'Informe o número para ativar o WhatsApp de adoção.';
    if (form.donations_enabled && !blankToNull(form.donation_info))
      e.donation_info = 'Preencha as informações para ativar a seção Como ajudar.';
    form.social_links.forEach((l, i) => {
      if (!l.label.trim() || !/^https:\/\//.test(l.url.trim())) e[`social_${i}`] = 'Informe nome e endereço https://.';
    });
    return e;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFeedback(null);
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length > 0) {
      setFeedback({ tone: 'error', text: 'Corrija os campos indicados.' });
      return;
    }
    const contacts = Object.fromEntries(
      Object.entries(form.general_contacts)
        .map(([k, v]) => [k, blankToNull(v)])
        .filter(([, v]) => v !== null),
    );
    try {
      await update.mutateAsync({
        version: Number(row.version),
        settings: {
          ...form,
          name: form.name.trim(),
          description: blankToNull(form.description),
          primary_color: form.primary_color.toLowerCase(),
          secondary_color: form.secondary_color.toLowerCase(),
          general_contacts: contacts,
          whatsapp_number: blankToNull(form.whatsapp_number),
          donation_info: blankToNull(form.donation_info),
          social_links: form.social_links.map((l) => ({ label: l.label.trim(), url: l.url.trim() })),
        },
      });
      setFeedback({ tone: 'success', text: 'Configurações salvas.' });
    } catch (err) {
      setFeedback({ tone: 'error', text: toAppError(err).message });
    }
  };

  const publicImpact = form.portal_enabled !== row.portal_enabled || FLAGS.some((f) => form[f.key] !== row[f.key]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Configurações</h1>
        <p className="text-slate-700">
          Identidade e seções públicas da instituição. Última alteração:{' '}
          {new Date(row.updated_at).toLocaleString('pt-BR')}
          {row.updated_by_name ? ` por ${row.updated_by_name}` : ''}.
        </p>
      </div>

      <LogoCard hasLogo={row.has_logo} stamp={row.logo_updated_at} />

      <form className="space-y-6" onSubmit={submit} noValidate>
        <Card className="space-y-4">
          <h2 className="text-lg font-semibold">Identidade</h2>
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
          <Field label="Fuso horário institucional" hint="Define a data de hoje para validar datas e períodos.">
            {(p) => (
              <Select {...p} value={form.timezone} onChange={(e) => set('timezone', e.target.value)}>
                {!TIMEZONE_OPTIONS.includes(form.timezone as (typeof TIMEZONE_OPTIONS)[number]) && (
                  <option value={form.timezone}>{form.timezone}</option>
                )}
                {TIMEZONE_OPTIONS.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz.replace('America/', '').replace('_', ' ')}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </Card>

        <Card className="space-y-4">
          <h2 className="text-lg font-semibold">Contatos e ajuda</h2>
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
            <Field label="Telefone geral">
              {(p) => (
                <Input
                  {...p}
                  inputMode="tel"
                  value={form.general_contacts.phone ?? ''}
                  onChange={(e) => set('general_contacts', { ...form.general_contacts, phone: e.target.value })}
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
            hint="Número específico de adoção, com DDI e DDD (ex.: 55 84 99999-0000). Distinto dos contatos gerais."
          >
            {(p) => (
              <Input
                {...p}
                inputMode="tel"
                value={form.whatsapp_number ?? ''}
                onChange={(e) => set('whatsapp_number', e.target.value)}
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
                {errors[`social_${i}`] && <p className="text-sm text-red-700 sm:col-span-3">{errors[`social_${i}`]}</p>}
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

        <Card className="space-y-4">
          <h2 className="text-lg font-semibold">Seções públicas</h2>
          <p className="text-sm text-slate-700">
            Todas começam desligadas. A desativação vale na origem dos dados (API), não apenas no menu.
          </p>
          <ul className="space-y-3">
            {FLAGS.map((flag) => {
              const missing = (flag.requires ?? []).filter((r) => !form[r]);
              return (
                <li key={flag.key} className="flex gap-3">
                  <input
                    id={`flag-${flag.key}`}
                    type="checkbox"
                    className="mt-1 size-5 accent-brand-700"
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
          {publicImpact && (
            <Alert tone="info">
              Ao salvar, o que visitantes podem ver muda imediatamente. Links de fotos já emitidos continuam válidos por
              até 5 minutos.
            </Alert>
          )}
        </Card>

        {feedback && <Alert tone={feedback.tone}>{feedback.text}</Alert>}
        <div className="flex justify-end">
          <Button type="submit" disabled={update.isPending}>
            {update.isPending ? 'Salvando…' : 'Salvar configurações'}
          </Button>
        </div>
      </form>

      <AppearanceCard settings={row} />
    </div>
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
            className="h-11 w-14 shrink-0 cursor-pointer rounded-md border border-slate-300 bg-white"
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

function LogoCard({ hasLogo, stamp }: { hasLogo: boolean; stamp: string | null }) {
  const upload = useUploadLogo();
  const remove = useRemoveLogo();
  const logoUrl = useLogoUrl('staff', hasLogo, stamp);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const busy = upload.isPending || remove.isPending;
  return (
    <Card className="space-y-4">
      <h2 className="text-lg font-semibold">Logotipo</h2>
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex size-24 items-center justify-center rounded-md border border-slate-200 bg-slate-50">
          {logoUrl ? (
            <img src={logoUrl} alt="Logotipo atual" className="max-h-20 max-w-20 object-contain" />
          ) : (
            <span className="text-xs text-slate-600">{hasLogo ? 'Carregando…' : 'Sem logotipo'}</span>
          )}
        </div>
        <div className="space-y-2">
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
      <p className="text-sm text-slate-700">
        Visitantes só veem o logotipo com o portal ativo; a equipe o vê no painel em qualquer caso.
      </p>
      {feedback && <Alert tone={feedback.tone}>{feedback.text}</Alert>}
    </Card>
  );
}
