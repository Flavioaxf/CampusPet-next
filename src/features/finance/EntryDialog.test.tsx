import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

// Animais fictícios; a busca filtra pelo nome e pagina de 20 em 20, como a RPC `animal_list`.
const animal = (id: string, name: string, species: string, archived = false, intake = '2026-03-02') => ({
  id,
  name,
  species,
  sex: 'female',
  intake_date: intake,
  archived,
});
const BASE = [animal('a-rex', 'Rex', 'dog'), animal('a-mia', 'Mia', 'cat'), animal('a-rexona', 'Rexona', 'dog', true)];
// 25 animais de mesmo nome: o último só aparece na segunda página.
const LUNAS = Array.from({ length: 25 }, (_, i) =>
  animal(`a-luna-${i + 1}`, 'Luna', 'cat', false, `2026-01-${String(i + 1).padStart(2, '0')}`),
);
const ANIMALS = [...BASE, ...LUNAS];
const animalSearches: string[] = [];
// Buscas "em andamento": devolvem os dados da busca anterior como placeholder (keepPreviousData).
const inFlight = new Set<string>();
let previous: { rows: typeof ANIMALS; total: number } | undefined;
vi.mock('@/features/animals/api', () => ({
  PAGE_SIZE: 20,
  useAnimals: (f: { search: string; page: number }) => {
    animalSearches.push(f.search);
    if (inFlight.has(f.search)) return { isPending: false, isError: false, isPlaceholderData: true, data: previous };
    const q = f.search.trim().toLowerCase();
    const found = ANIMALS.filter((a) => a.name.toLowerCase().includes(q));
    previous = { rows: found.slice(f.page * 20, f.page * 20 + 20), total: found.length };
    return { isPending: false, isError: false, isPlaceholderData: false, data: previous };
  },
}));

const create = vi.fn();
vi.mock('./api', () => ({
  useCategories: () => ({ data: [{ id: 'cat-vet', name: 'Veterinário', kind: 'expense', active: true }] }),
  useCreateEntry: () => ({ mutateAsync: create, isPending: false }),
  originSession: async () => ({ userId: 'user-a', bearer: 'Bearer token-a' }),
  uploadAttachment: vi.fn(),
}));

const { EntryDialog } = await import('./EntryDialog');

beforeAll(() => {
  // jsdom não implementa o diálogo modal nativo.
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.open = false;
  };
  // jsdom não implementa a rolagem até o elemento.
  Element.prototype.scrollIntoView ??= function scrollIntoView() {};
});

beforeEach(() => {
  create.mockReset();
  create.mockImplementation(async (v: { key: string }) => ({ outcome: 'confirmed', key: v.key }));
  animalSearches.length = 0;
  inFlight.clear();
  previous = undefined;
  ANIMALS.splice(0, ANIMALS.length, ...BASE, ...LUNAS);
});

function renderDialog() {
  const onClose = vi.fn();
  const onDone = vi.fn();
  render(<EntryDialog isManager onClose={onClose} onDone={onDone} />);
  const dialog = screen.getByRole('dialog', { name: 'Novo lançamento' });
  const q = within(dialog);
  fireEvent.change(q.getByLabelText(/Categoria/), { target: { value: 'cat-vet' } });
  fireEvent.change(q.getByLabelText(/Descrição/), { target: { value: 'Consulta (fictícia)' } });
  fireEvent.change(q.getByLabelText(/Valor \(R\$\)/), { target: { value: '80,00' } });
  fireEvent.change(q.getByLabelText(/Forma de pagamento/), { target: { value: 'pix' } });
  return { q, onClose, onDone };
}

const linkBox = (q: ReturnType<typeof within>) => q.getByRole('checkbox', { name: 'Vincular a um animal' });
const submit = (q: ReturnType<typeof within>) =>
  fireEvent.click(q.getByRole('button', { name: 'Confirmar lançamento' }));
const sentPayload = () => (create.mock.calls[0]![0] as { payload: Record<string, unknown> }).payload;

const listed = (q: ReturnType<typeof within>) =>
  within(q.getByRole('listbox', { name: 'Animais encontrados' })).queryAllByRole('option');

function pick(q: ReturnType<typeof within>, text: string, name: string) {
  const box = q.getByRole('combobox', { name: /^Animal/ });
  fireEvent.focus(box);
  fireEvent.change(box, { target: { value: text } });
  const option = q.getAllByRole('option').find((o: HTMLElement) => o.querySelector('span')?.textContent === name);
  fireEvent.click(option!);
}

describe('Novo lançamento: vínculo da despesa com animal', () => {
  it('despesa geral por padrão: sem busca de animais e sem vínculo no envio', async () => {
    const { q } = renderDialog();
    expect(linkBox(q)).not.toBeChecked();
    expect(q.queryByRole('combobox', { name: /^Animal/ })).toBeNull();
    expect(q.getByText('Sem marcar, a despesa é registrada como despesa geral.')).toBeInTheDocument();
    // Nenhuma busca de animais sem marcar o vínculo.
    expect(animalSearches).toEqual([]);
    submit(q);
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(sentPayload()).not.toHaveProperty('animal_id');
  });

  it('marcar abre um único campo de busca e seleção; o animal escolhido vai no envio', async () => {
    const { q } = renderDialog();
    fireEvent.click(linkBox(q));
    expect(q.getAllByRole('combobox', { name: /^Animal/ })).toHaveLength(1);
    expect(q.queryByRole('textbox', { name: /Buscar animal/ })).toBeNull();
    pick(q, 'rex', 'Rex');
    expect(q.getByRole('combobox', { name: /^Animal/ })).toHaveValue('Rex');
    expect(q.getByText('Despesa vinculada a Rex.')).toBeInTheDocument();
    submit(q);
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(sentPayload()).toMatchObject({ animal_id: 'a-rex' });
  });

  it('desmarcar limpa a escolha: a despesa fica sem vínculo mesmo com um animal escolhido antes', async () => {
    const { q } = renderDialog();
    fireEvent.click(linkBox(q));
    pick(q, 'mi', 'Mia');
    expect(q.getByText('Despesa vinculada a Mia.')).toBeInTheDocument();
    fireEvent.click(linkBox(q));
    expect(q.queryByRole('combobox', { name: /^Animal/ })).toBeNull();
    // Marcar de novo começa vazio: a escolha anterior foi descartada.
    fireEvent.click(linkBox(q));
    expect(q.getByRole('combobox', { name: /^Animal/ })).toHaveValue('');
    expect(q.queryByText('Despesa vinculada a Mia.')).toBeNull();
    fireEvent.click(linkBox(q));
    submit(q);
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(sentPayload()).not.toHaveProperty('animal_id');
  });

  it('vínculo marcado sem animal escolhido não envia e explica o que fazer', () => {
    const { q } = renderDialog();
    fireEvent.click(linkBox(q));
    submit(q);
    expect(q.getByText('Escolha o animal na lista ou desmarque "Vincular a um animal".')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
    // Editar o texto depois de escolher desfaz a escolha.
    pick(q, 'rex', 'Rexona');
    expect(q.getByText('Despesa vinculada a Rexona.')).toBeInTheDocument();
    fireEvent.change(q.getByRole('combobox', { name: /^Animal/ }), { target: { value: 'Rexon' } });
    expect(q.queryByText('Despesa vinculada a Rexona.')).toBeNull();
  });

  it('teclado: setas destacam, Enter escolhe sem enviar e Esc fecha só a lista', async () => {
    const { q, onClose } = renderDialog();
    fireEvent.click(linkBox(q));
    const box = q.getByRole('combobox', { name: /^Animal/ });
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: 'rex' } });
    expect(box).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    const active = box.getAttribute('aria-activedescendant');
    expect(active && document.getElementById(active)).toHaveTextContent('Rexona');
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(box).toHaveValue('Rexona');
    expect(create).not.toHaveBeenCalled();
    // Reabrir e fechar com Esc: o diálogo continua aberto.
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(box).toHaveAttribute('aria-expanded', 'true');
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    box.dispatchEvent(esc);
    expect(esc.defaultPrevented).toBe(true);
    await waitFor(() => expect(box).toHaveAttribute('aria-expanded', 'false'));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('trocar o tipo do lançamento descarta o vínculo', async () => {
    const { q } = renderDialog();
    fireEvent.click(linkBox(q));
    pick(q, 'rex', 'Rex');
    fireEvent.change(q.getByLabelText(/^Tipo/), { target: { value: 'monetary_donation' } });
    expect(q.queryByRole('checkbox', { name: 'Vincular a um animal' })).toBeNull();
    fireEvent.change(q.getByLabelText(/^Tipo/), { target: { value: 'expense' } });
    expect(linkBox(q)).not.toBeChecked();
    fireEvent.change(q.getByLabelText(/Categoria/), { target: { value: 'cat-vet' } });
    submit(q);
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(sentPayload()).not.toHaveProperty('animal_id');
  });

  it('resultado da busca anterior não pode ser escolhido enquanto a nova busca está em andamento', async () => {
    const { q } = renderDialog();
    fireEvent.click(linkBox(q));
    const box = q.getByRole('combobox', { name: /^Animal/ });
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: 'rex' } });
    expect(listed(q)).toHaveLength(2);
    // Nova busca sem resposta: as opções de "rex" continuam em memória, mas não são oferecidas.
    inFlight.add('mi');
    fireEvent.change(box, { target: { value: 'mi' } });
    expect(listed(q)).toHaveLength(0);
    expect(q.getByText('Buscando animais…')).toBeInTheDocument();
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(box).not.toHaveAttribute('aria-activedescendant');
    expect(box).toHaveValue('mi');
    submit(q);
    expect(q.getByText('Escolha o animal na lista ou desmarque "Vincular a um animal".')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
    // A resposta chega: só então a opção certa aparece.
    inFlight.delete('mi');
    fireEvent.change(box, { target: { value: 'mia' } });
    pick(q, 'mia', 'Mia');
    submit(q);
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(sentPayload()).toMatchObject({ animal_id: 'a-mia' });
  });

  it('todos os resultados ficam acessíveis: homônimos distinguidos e segunda página pelo teclado e pelo botão', async () => {
    const { q } = renderDialog();
    fireEvent.click(linkBox(q));
    const box = q.getByRole('combobox', { name: /^Animal/ });
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: 'luna' } });
    expect(listed(q)).toHaveLength(20);
    expect(q.getByText('1–20 de 25. No teclado: Page Down e Page Up.')).toBeInTheDocument();
    // Seta para cima destaca a última opção e a traz para a área visível da lista.
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
    fireEvent.keyDown(box, { key: 'ArrowUp' });
    expect(scrolled).toHaveBeenLastCalledWith({ block: 'nearest' });
    expect(scrolled.mock.contexts.at(-1)).toBe(listed(q).at(-1));
    scrolled.mockRestore();
    // Cada homônimo traz espécie, sexo e data de entrada.
    expect(listed(q)[0]).toHaveTextContent('Gato · Fêmea · entrada em 01/01/2026');
    fireEvent.keyDown(box, { key: 'PageDown' });
    expect(listed(q)).toHaveLength(5);
    expect(q.getByText('21–25 de 25. No teclado: Page Down e Page Up.')).toBeInTheDocument();
    fireEvent.keyDown(box, { key: 'PageUp' });
    expect(listed(q)).toHaveLength(20);
    fireEvent.click(q.getByRole('button', { name: 'Próximos' }));
    const last = listed(q).at(-1)!;
    expect(last).toHaveTextContent('entrada em 25/01/2026');
    fireEvent.click(last);
    expect(q.getByText('Despesa vinculada a Luna.')).toBeInTheDocument();
    // Reabrir depois de escolher na segunda página volta à primeira página da nova busca.
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(listed(q)).toHaveLength(20);
    expect(q.getByText('1–20 de 25. No teclado: Page Down e Page Up.')).toBeInTheDocument();
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(q.getByText('Despesa vinculada a Luna.')).toBeInTheDocument();
    submit(q);
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(sentPayload()).toMatchObject({ animal_id: 'a-luna-25' });
  });

  it('lista atualizada e reordenada entre a seta e o Enter: o animal destacado é o escolhido', async () => {
    const { q } = renderDialog();
    fireEvent.click(linkBox(q));
    const box = q.getByRole('combobox', { name: /^Animal/ });
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: 'rex' } });
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    const highlighted = document.getElementById(box.getAttribute('aria-activedescendant')!);
    expect(highlighted).toHaveTextContent('Rex');
    expect(highlighted).not.toHaveTextContent('Rexona');
    // Outra pessoa altera os animais e a mesma busca volta em outra ordem (nova renderização).
    ANIMALS.splice(0, ANIMALS.length, BASE[2]!, BASE[0]!, BASE[1]!, ...LUNAS);
    fireEvent.change(q.getByLabelText(/Descrição/), { target: { value: 'Consulta (fictícia) ' } });
    expect(listed(q)[0]).toHaveTextContent('Rexona');
    expect(document.getElementById(box.getAttribute('aria-activedescendant')!)).toHaveTextContent(/^Rex[^o]/);
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(box).toHaveValue('Rex');
    submit(q);
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(sentPayload()).toMatchObject({ animal_id: 'a-rex' });
  });

  it('página que fica vazia depois de uma atualização volta à primeira', () => {
    const { q } = renderDialog();
    fireEvent.click(linkBox(q));
    const box = q.getByRole('combobox', { name: /^Animal/ });
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: 'luna' } });
    fireEvent.keyDown(box, { key: 'PageDown' });
    expect(listed(q)).toHaveLength(5);
    // Cinco Lunas deixam de corresponder à busca: a segunda página voltaria vazia.
    ANIMALS.splice(ANIMALS.length - 5, 5);
    fireEvent.change(q.getByLabelText(/Descrição/), { target: { value: 'Consulta (fictícia) ' } });
    expect(listed(q)).toHaveLength(20);
    expect(q.queryByText('Nenhum animal encontrado.')).toBeNull();
  });
});

describe('Novo lançamento do voluntário: aviso conforme o resultado do envio (B-24)', () => {
  function renderVolunteer() {
    const onClose = vi.fn();
    const onDone = vi.fn();
    render(<EntryDialog isManager={false} onClose={onClose} onDone={onDone} />);
    const q = within(screen.getByRole('dialog', { name: 'Novo lançamento' }));
    fireEvent.change(q.getByLabelText(/Categoria/), { target: { value: 'cat-vet' } });
    fireEvent.change(q.getByLabelText(/Descrição/), { target: { value: 'Consulta (fictícia)' } });
    fireEvent.change(q.getByLabelText(/Valor \(R\$\)/), { target: { value: '80,00' } });
    fireEvent.change(q.getByLabelText(/Forma de pagamento/), { target: { value: 'pix' } });
    fireEvent.click(q.getByRole('button', { name: 'Enviar para aprovação' }));
    return { onDone };
  }

  it('proposta nova: avisa que foi para aprovação e entrega ao envio um modo de renovar a chave', async () => {
    create.mockImplementation(async (v: { key: string }) => ({ outcome: 'pending', key: v.key }));
    const { onDone } = renderVolunteer();
    await waitFor(() => expect(onDone).toHaveBeenCalledWith('Lançamento enviado para aprovação do gestor.'));
    const sent = create.mock.calls[0]![0] as {
      key: string;
      origin: unknown;
      renewKey: (closed: string) => string;
    };
    expect(sent.origin).toEqual({ userId: 'user-a', bearer: 'Bearer token-a' });
    const renewed = sent.renewKey(sent.key);
    expect(renewed).not.toBe(sent.key);
    // Outra retomada da mesma chave encerrada recebe a mesma sucessora.
    expect(sent.renewKey(sent.key)).toBe(renewed);
  });

  it('proposta reencontrada já aprovada: avisa que nada novo foi criado', async () => {
    create.mockImplementation(async (v: { key: string }) => ({ outcome: 'approved', key: v.key }));
    const { onDone } = renderVolunteer();
    await waitFor(() =>
      expect(onDone).toHaveBeenCalledWith(
        'Este lançamento já tinha sido enviado e aprovado pelo gestor. Nada novo foi criado.',
      ),
    );
  });
});

describe('Doação em dinheiro sem categoria (B-34)', () => {
  it('o campo Categoria some e o envio não leva categoria', async () => {
    const { q } = renderDialog();
    fireEvent.change(q.getByLabelText(/^Tipo/), { target: { value: 'monetary_donation' } });
    expect(q.queryByLabelText(/Categoria/)).not.toBeInTheDocument();
    fireEvent.change(q.getByLabelText(/Descrição/), { target: { value: 'Bazar de dezembro (fictício)' } });
    fireEvent.change(q.getByLabelText(/Valor \(R\$\)/), { target: { value: '120,50' } });
    fireEvent.change(q.getByLabelText(/Forma de/), { target: { value: 'cash' } });
    submit(q);
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    const payload = sentPayload();
    expect(payload).not.toHaveProperty('category_id');
    expect(payload).toMatchObject({ kind: 'monetary_donation', amount: '120.50', method: 'cash' });
  });

  it('doação material e despesa continuam exigindo categoria', async () => {
    const { q } = renderDialog();
    fireEvent.change(q.getByLabelText(/^Tipo/), { target: { value: 'material_donation' } });
    expect(q.getByLabelText(/Categoria/)).toHaveValue('');
    fireEvent.change(q.getByLabelText(/Descrição/), { target: { value: 'Ração (fictícia)' } });
    submit(q);
    expect(await q.findByText('Escolha a categoria.')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });
});
