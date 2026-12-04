import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Alert } from '@/components/ui/feedback';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { useAnimals } from '@/features/animals/api';
import { institutionToday } from '@/features/animals/labels';
import { toAppError } from '@/lib/errors';
import { parseMoneyInput, parseQuantityInput } from '@/lib/money';
import { uploadAttachment, useCategories, useCreateEntry } from './api';
import { contentHash, intentKeyFor, settleIntent, uploadOnce } from './intents';
import {
  ATTACHMENT_ACCEPT,
  categoryKindOf,
  ENTRY_KIND_LABEL,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS,
  METHOD_LABEL,
  type EntryKind,
} from './labels';

type Errors = Partial<Record<string, string>>;

/**
 * Novo lançamento (RF-09). Gestor: confirmação imediata. Voluntário: proposta para a central de
 * pendências. O backend revalida tudo (tipo, categoria ativa, data não futura, valores exatos).
 */
export function EntryDialog({
  isManager,
  onClose,
  onDone,
}: {
  isManager: boolean;
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const [kind, setKind] = useState<EntryKind>('expense');
  const [categoryId, setCategoryId] = useState('');
  const [effectiveOn, setEffectiveOn] = useState(institutionToday());
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('');
  const [estimated, setEstimated] = useState('');
  const [donor, setDonor] = useState('');
  const [animalSearch, setAnimalSearch] = useState('');
  const [animalId, setAnimalId] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const categories = useCategories(categoryKindOf(kind));
  const animals = useAnimals({ search: animalSearch, species: '', careStatus: '', archived: 'all', page: 0 });
  const create = useCreateEntry(isManager);
  const monetary = kind !== 'material_donation';

  function validate(): { payload: Record<string, unknown> } | null {
    const e: Errors = {};
    const payload: Record<string, unknown> = { kind, category_id: categoryId, effective_on: effectiveOn };
    if (!categoryId) e.category = 'Escolha a categoria.';
    if (!effectiveOn || effectiveOn > institutionToday()) e.effectiveOn = 'Informe uma data que não seja futura.';
    if (!description.trim()) e.description = 'Descreva o lançamento.';
    payload.description = description.trim();
    if (monetary) {
      const value = parseMoneyInput(amount);
      if (!value) e.amount = 'Informe um valor positivo, com até duas casas decimais (ex.: 150,00).';
      if (!method) e.method = 'Escolha a forma de pagamento.';
      payload.amount = value;
      payload.method = method;
    } else {
      if (quantity.trim()) {
        const q = parseQuantityInput(quantity);
        if (!q) e.quantity = 'Quantidade positiva, com até três casas decimais.';
        payload.material_quantity = q;
      }
      if (unit.trim()) {
        if (!quantity.trim()) e.quantity = 'Informe a quantidade para usar a unidade.';
        payload.material_unit = unit.trim();
      }
      if (estimated.trim()) {
        const value = parseMoneyInput(estimated);
        if (!value) e.estimated = 'Valor estimado positivo, com até duas casas decimais.';
        payload.estimated_value = value;
      }
    }
    if (kind !== 'expense' && donor.trim()) payload.donor_name = donor.trim();
    if (kind === 'expense' && animalId) payload.animal_id = animalId;
    if (files.length > MAX_ATTACHMENTS) e.files = `Anexe no máximo ${MAX_ATTACHMENTS} comprovantes.`;
    if (files.some((f) => f.size > MAX_ATTACHMENT_BYTES)) e.files = 'Cada comprovante pode ter até 10 MB.';
    setErrors(e);
    return Object.keys(e).length ? null : { payload };
  }

  async function submit() {
    setFailure(null);
    const checked = validate();
    if (!checked) return;
    setBusy(true);
    try {
      // Comprovante reconhecido pelo conteúdo (SHA-256): o mesmo arquivo não é reenviado numa
      // retomada, e arquivos diferentes com os mesmos metadados nunca se confundem.
      const hashes = await Promise.all(files.map((file) => contentHash(file)));
      if (new Set(hashes).size !== hashes.length) {
        setErrors({ files: 'O mesmo arquivo foi selecionado mais de uma vez.' });
        return;
      }
      const ids: string[] = [];
      for (const [index, file] of files.entries()) {
        ids.push(await uploadOnce(hashes[index]!, () => uploadAttachment(file)));
      }
      const payload = { ...checked.payload, attachment_ids: ids };
      await create.mutateAsync({ payload, key: intentKeyFor(payload) });
      settleIntent(payload, hashes);
      onClose();
      onDone(isManager ? 'Lançamento confirmado.' : 'Lançamento enviado para aprovação do gestor.');
    } catch (err) {
      setFailure(toAppError(err).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      title="Novo lançamento"
      description={
        isManager
          ? 'O lançamento é confirmado imediatamente e entra nos totais oficiais.'
          : 'O lançamento será enviado ao gestor e só entra nos totais depois de aprovado.'
      }
      // Durante o envio o diálogo não fecha: o resultado ainda é desconhecido.
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        className="max-h-[70vh] space-y-3 overflow-y-auto pr-1"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Field label="Tipo" required>
          {(p) => (
            <Select
              {...p}
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as EntryKind);
                setCategoryId('');
              }}
            >
              {Object.entries(ENTRY_KIND_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field
          label="Categoria"
          required
          error={errors.category}
          hint={
            categories.data?.length === 0
              ? 'Nenhuma categoria ativa deste tipo. O gestor pode cadastrá-las.'
              : undefined
          }
        >
          {(p) => (
            <Select {...p} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Selecione…</option>
              {(categories.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Data" required error={errors.effectiveOn}>
          {(p) => (
            <Input
              {...p}
              type="date"
              max={institutionToday()}
              value={effectiveOn}
              onChange={(e) => setEffectiveOn(e.target.value)}
            />
          )}
        </Field>
        <Field label="Descrição" required error={errors.description}>
          {(p) => (
            <Textarea {...p} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />
          )}
        </Field>
        {monetary ? (
          <>
            <Field label="Valor (R$)" required error={errors.amount}>
              {(p) => (
                <Input
                  {...p}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0,00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              )}
            </Field>
            <Field label="Forma de pagamento" required error={errors.method}>
              {(p) => (
                <Select {...p} value={method} onChange={(e) => setMethod(e.target.value)}>
                  <option value="">Selecione…</option>
                  {Object.entries(METHOD_LABEL).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Quantidade" error={errors.quantity}>
                {(p) => (
                  <Input {...p} inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
                )}
              </Field>
              <Field label="Unidade">
                {(p) => (
                  <Input
                    {...p}
                    maxLength={30}
                    placeholder="kg, pacote…"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                  />
                )}
              </Field>
            </div>
            <Field
              label="Valor estimado (R$)"
              error={errors.estimated}
              hint="Informativo: doações materiais não entram no saldo."
            >
              {(p) => (
                <Input {...p} inputMode="decimal" value={estimated} onChange={(e) => setEstimated(e.target.value)} />
              )}
            </Field>
          </>
        )}
        {kind !== 'expense' && (
          <Field label="Doador (opcional)" hint="Visível somente para o gestor.">
            {(p) => <Input {...p} maxLength={120} value={donor} onChange={(e) => setDonor(e.target.value)} />}
          </Field>
        )}
        {kind === 'expense' && (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-800">Animal vinculado (opcional)</legend>
            <Field label="Buscar animal">
              {(p) => <Input {...p} value={animalSearch} onChange={(e) => setAnimalSearch(e.target.value)} />}
            </Field>
            <Field label="Animal">
              {(p) => (
                <Select {...p} value={animalId} onChange={(e) => setAnimalId(e.target.value)}>
                  <option value="">Nenhum (despesa geral)</option>
                  {(animals.data?.rows ?? []).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                      {a.archived ? ' (arquivado)' : ''}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </fieldset>
        )}
        <Field
          label="Comprovantes"
          error={errors.files}
          hint={`JPEG, PNG ou PDF, até 10 MB cada, no máximo ${MAX_ATTACHMENTS}.`}
        >
          {(p) => (
            <Input
              {...p}
              type="file"
              multiple
              accept={ATTACHMENT_ACCEPT}
              className="py-2"
              onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
            />
          )}
        </Field>

        {failure && <Alert tone="error">{failure}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Enviando…' : isManager ? 'Confirmar lançamento' : 'Enviar para aprovação'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
