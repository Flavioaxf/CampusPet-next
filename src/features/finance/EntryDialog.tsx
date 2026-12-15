import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Alert } from '@/components/ui/feedback';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { institutionToday } from '@/features/animals/labels';
import { toAppError } from '@/lib/errors';
import { formatMoneyInput, maskMoneyTyping, parseMoneyInput, parseQuantityInput } from '@/lib/money';
import { AnimalLinkField, type LinkedAnimal } from './AnimalLinkField';
import { originSession, uploadAttachment, useCategories, useCreateEntry } from './api';
import {
  addPicked,
  createPicked,
  findEquals,
  formatFileSize,
  prepareUpload,
  removePicked,
  updatePicked,
  type PickedFile,
} from './attachments';
import { contentHash, intentGeneration, intentKeyFor, renewIntentKey, settleIntent, uploadOnce } from './intents';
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
  // Despesa geral por padrão; o vínculo só vale enquanto "Vincular a um animal" estiver marcado.
  const [linkAnimal, setLinkAnimal] = useState(false);
  const [animal, setAnimal] = useState<LinkedAnimal | null>(null);
  // Lista de comprovantes: o estado exibe; a referência guarda a versão mais recente para as
  // operações assíncronas (inclusão e preparação), que decidem sempre sobre a lista atual.
  const [picked, setPickedState] = useState<PickedFile[]>([]);
  const pickedRef = useRef<PickedFile[]>([]);
  // Escolhas ainda em comparação: enquanto houver, o lançamento não pode ser enviado. As inclusões
  // seguem em fila, cada uma comparada com a lista deixada pela anterior.
  const [adding, setAdding] = useState(0);
  const addQueue = useRef<Promise<void>>(Promise.resolve());
  const [pickNote, setPickNote] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const categoryKind = categoryKindOf(kind);
  const categories = useCategories(categoryKind);
  const create = useCreateEntry(isManager);
  const monetary = kind !== 'material_donation';
  const files = picked.map((item) => item.file);

  function setPicked(next: PickedFile[]) {
    pickedRef.current = next;
    setPickedState(next);
  }

  // Fechar o seletor sem escolher (botão Cancelar ou Esc no diálogo do sistema) devolve o foco ao
  // campo de comprovantes; a lista já escolhida e o restante do formulário ficam como estavam.
  useEffect(() => {
    const input = fileInput.current;
    if (!input) return;
    const refocus = () => input.focus();
    input.addEventListener('cancel', refocus);
    return () => input.removeEventListener('cancel', refocus);
  }, []);

  function addFiles(incoming: File[]) {
    setAdding((n) => n + 1);
    // Uma falha inesperada não pode travar as escolhas seguintes.
    addQueue.current = addQueue.current.then(() => includeFiles(incoming)).catch(() => undefined);
  }

  async function includeFiles(incoming: File[]) {
    try {
      const candidates = incoming.map(createPicked);
      const equals = await findEquals(pickedRef.current, incoming);
      // Uma única decisão sobre a lista atual vale para a inclusão, o aviso e a preparação.
      const result = addPicked(pickedRef.current, candidates, MAX_ATTACHMENTS, equals);
      setPicked(result.next);
      const notes: string[] = [];
      if (result.duplicates.length) notes.push(`Já estava na lista: ${result.duplicates.join(', ')}.`);
      if (result.overLimit)
        notes.push(`Limite de ${MAX_ATTACHMENTS} comprovantes: ${result.overLimit} não incluído(s).`);
      setPickNote(notes.length ? notes.join(' ') : null);
      setErrors((e) => ({ ...e, files: undefined }));
      for (const item of result.next.filter((entry) => candidates.includes(entry))) prepare(item);
    } finally {
      setAdding((n) => n - 1);
    }
  }

  // Cópia para envio preparada no navegador (imagens sem metadados); o original não é alterado.
  function prepare(item: PickedFile) {
    setPicked(updatePicked(pickedRef.current, item.id, { status: 'preparing', error: null }));
    void prepareUpload(item.file).then((prepared) => {
      setPicked(updatePicked(pickedRef.current, item.id, prepared));
    });
  }

  function removeFile(item: PickedFile) {
    setPicked(removePicked(pickedRef.current, item.id));
    setPickNote(`${item.file.name} removido.`);
    fileInput.current?.focus();
  }

  function validate(): { payload: Record<string, unknown> } | null {
    const e: Errors = {};
    const payload: Record<string, unknown> = { kind, effective_on: effectiveOn };
    // B-34: a doação em dinheiro não tem categoria; as demais exigem uma.
    if (categoryKind) {
      payload.category_id = categoryId;
      if (!categoryId) e.category = 'Escolha a categoria.';
    }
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
    if (kind === 'expense' && linkAnimal) {
      if (animal) payload.animal_id = animal.id;
      else e.animal = 'Escolha o animal na lista ou desmarque "Vincular a um animal".';
    }
    if (files.length > MAX_ATTACHMENTS) e.files = `Anexe no máximo ${MAX_ATTACHMENTS} comprovantes.`;
    if (files.some((f) => f.size > MAX_ATTACHMENT_BYTES)) e.files = 'Cada comprovante pode ter até 10 MB.';
    if (adding > 0) e.files = 'Aguarde a inclusão dos comprovantes escolhidos e tente de novo.';
    // Nunca envia o original de uma imagem nem confirma sem o anexo escolhido.
    if (picked.some((item) => item.status === 'preparing')) {
      e.files = 'Aguarde a preparação dos comprovantes e tente de novo.';
    } else if (picked.some((item) => item.status === 'failed')) {
      e.files = 'Há comprovante com problema. Tente prepará-lo de novo ou remova-o antes de enviar.';
    }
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
      const uploads = picked.map((item) => item.upload).filter((blob): blob is Blob => blob !== null);
      if (uploads.length !== picked.length) {
        setErrors({ files: 'Aguarde a preparação dos comprovantes e tente de novo.' });
        return;
      }
      // Sessão capturada antes de qualquer espera: comprovantes e envio usam a mesma conta, e uma
      // troca de usuário no meio do caminho interrompe o envio (B-24).
      const generation = intentGeneration();
      const origin = await originSession();
      const hashes = await Promise.all(uploads.map((blob) => contentHash(blob)));
      if (new Set(hashes).size !== hashes.length) {
        setErrors({ files: 'O mesmo arquivo foi selecionado mais de uma vez.' });
        return;
      }
      const ids: string[] = [];
      for (const [index, blob] of uploads.entries()) {
        ids.push(await uploadOnce(hashes[index]!, () => uploadAttachment(blob, origin), generation));
      }
      const payload = { ...checked.payload, attachment_ids: ids };
      const { outcome, key } = await create.mutateAsync({
        payload,
        key: intentKeyFor(payload),
        origin,
        renewKey: (closed) =>
          renewIntentKey(
            payload,
            closed,
            hashes.map((hash, index) => ({ hash, id: ids[index]! })),
          ),
      });
      settleIntent(payload, hashes, key);
      onClose();
      onDone(
        outcome === 'confirmed'
          ? 'Lançamento confirmado.'
          : outcome === 'approved'
            ? 'Este lançamento já tinha sido enviado e aprovado pelo gestor. Nada novo foi criado.'
            : 'Lançamento enviado para aprovação do gestor.',
      );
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
                // Só despesa tem vínculo com animal; trocar o tipo volta à despesa geral.
                setLinkAnimal(false);
                setAnimal(null);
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
        {categoryKind && (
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
        )}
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
                  placeholder="R$ 0,00"
                  value={amount}
                  onChange={(e) => setAmount(maskMoneyTyping(e.target.value))}
                  onBlur={() => setAmount((v) => formatMoneyInput(v))}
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
                <Input
                  {...p}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="R$ 0,00"
                  value={estimated}
                  onChange={(e) => setEstimated(maskMoneyTyping(e.target.value))}
                  onBlur={() => setEstimated((v) => formatMoneyInput(v))}
                />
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
          <AnimalLinkField
            linked={linkAnimal}
            animal={animal}
            disabled={busy}
            error={errors.animal}
            onLinkedChange={(next) => {
              setLinkAnimal(next);
              setErrors((e) => ({ ...e, animal: undefined }));
            }}
            onAnimalChange={(next) => {
              setAnimal(next);
              if (next) setErrors((e) => ({ ...e, animal: undefined }));
            }}
          />
        )}
        <Field
          label="Comprovantes"
          error={errors.files}
          hint={`JPEG, PNG ou PDF, até 10 MB cada, no máximo ${MAX_ATTACHMENTS}. Imagens vão sem localização e dados do aparelho, mas o que aparece nelas continua visível. PDFs vão sem alteração.`}
        >
          {(p) => (
            <Input
              {...p}
              ref={fileInput}
              type="file"
              multiple
              accept={ATTACHMENT_ACCEPT}
              className="py-2"
              disabled={busy}
              onChange={(e) => {
                const chosen = Array.from(e.currentTarget.files ?? []);
                // Limpa o campo: a lista fica no estado do formulário, e o mesmo arquivo pode ser
                // escolhido de novo (o navegador não dispara `change` para a mesma seleção).
                e.currentTarget.value = '';
                if (chosen.length) addFiles(chosen);
              }}
            />
          )}
        </Field>
        {adding > 0 && (
          <p className="text-sm text-slate-700" role="status">
            Incluindo comprovantes escolhidos…
          </p>
        )}
        {pickNote && (
          <p className="text-sm text-slate-700" role="status">
            {pickNote}
          </p>
        )}
        {picked.length > 0 && (
          <ul className="space-y-2" aria-label="Comprovantes escolhidos">
            {picked.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-50 p-2 text-sm"
              >
                <span className="min-w-0 break-all">
                  {item.file.name} · {formatFileSize(item.file.size)}
                  <span className={`block ${item.status === 'failed' ? 'text-red-700' : 'text-slate-600'}`}>
                    {item.status === 'preparing'
                      ? 'Preparando cópia sem metadados…'
                      : item.status === 'failed'
                        ? `${item.error ?? 'Não foi possível preparar o arquivo.'} Nada foi enviado. Tente de novo ou remova e escolha outro arquivo.`
                        : item.cleaned
                          ? 'Cópia sem metadados pronta para envio.'
                          : 'Pronto para envio, sem alteração.'}
                  </span>
                </span>
                <span className="flex gap-2">
                  {item.status === 'failed' && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      aria-label={`Tentar preparar ${item.file.name} de novo`}
                      onClick={() => prepare(item)}
                    >
                      Tentar de novo
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    aria-label={`Remover ${item.file.name}`}
                    onClick={() => removeFile(item)}
                  >
                    Remover
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}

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
