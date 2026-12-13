import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { manualFor, MANUAL, stepShot, stepText } from './manual';
import { ManualPage } from './ManualPage';

const state = vi.hoisted(() => ({ role: 'manager' as 'manager' | 'volunteer' }));
vi.mock('@/features/auth/profile', () => ({
  useProfile: () => ({ data: { role: state.role }, isPending: false }),
}));

/** Simula a largura do layout: computador a partir de 768 px, como o menu lateral do painel. */
function setLayout(desktop: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: desktop && query === '(min-width: 768px)',
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

const renderPage = () =>
  render(
    <MemoryRouter>
      <ManualPage />
    </MemoryRouter>,
  );

describe('Manual de uso (B-43 a B-45)', () => {
  const original = window.matchMedia;
  beforeEach(() => {
    state.role = 'manager';
    setLayout(false);
  });
  afterEach(() => {
    window.matchMedia = original;
  });

  it('gestor vê as seções de gestão; voluntário não', () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1, name: 'Manual de uso' })).toBeInTheDocument();
    for (const title of ['Equipe', 'Auditoria', 'Configurações', 'Relatórios']) {
      expect(screen.getByRole('heading', { level: 2, name: title })).toBeInTheDocument();
    }
  });

  it('voluntário vê só o que usa, com os tópicos próprios do perfil', () => {
    state.role = 'volunteer';
    renderPage();
    for (const title of ['Equipe', 'Auditoria', 'Configurações', 'Relatórios']) {
      expect(screen.queryByRole('heading', { level: 2, name: title })).toBeNull();
    }
    expect(screen.getByText('Acompanhar as suas propostas')).toBeInTheDocument();
    expect(screen.queryByText('Decidir uma pendência')).toBeNull();
    expect(screen.queryByText('Estornar um lançamento')).toBeNull();
    expect(screen.getByText('voluntário', { selector: 'strong' })).toBeInTheDocument();
  });

  it('busca sem acento acha o tópico e o abre; sem resultado, avisa', () => {
    renderPage();
    const search = screen.getByRole('searchbox', { name: 'Buscar no manual' });
    fireEvent.change(search, { target: { value: 'estorno' } });
    const topic = screen.getByText('Estornar um lançamento').closest('details')!;
    expect(topic).toHaveAttribute('open');
    expect(screen.queryByText('Cadastrar um animal')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(/resultado/);

    fireEvent.change(search, { target: { value: 'zzzz' } });
    expect(screen.getByRole('status')).toHaveTextContent('Nada encontrado. Tente outra palavra.');
  });

  it('layout de celular: passo com a tela do celular, texto com "toque" e imagem com texto alternativo', () => {
    renderPage();
    expect(screen.getByRole('radio', { name: 'Celular' })).toBeChecked();
    const topic = screen.getByText('Registrar um lançamento').closest('details')!;
    fireEvent.click(within(topic).getByText('Registrar um lançamento'));
    const img = within(topic).getByRole('img', { name: /R\$ 150,00/ });
    expect(img).toHaveAttribute('src', '/ajuda/celular/fin-valor.webp');
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(within(topic).getByText(/toque em "Novo lançamento"/)).toBeInTheDocument();
    // Uma ação por passo, cada uma com a sua tela (B-45): tipo, categoria, data, descrição, valor,
    // pagamento, vínculo, busca e escolha do animal, comprovantes e confirmação, além do botão de abrir.
    expect(within(topic).getAllByRole('img')).toHaveLength(12);
    expect(within(topic).getAllByText('Dica:').length).toBeGreaterThan(0);
  });

  it('layout de computador: telas e texto do computador, com versão própria onde a tela muda', () => {
    setLayout(true);
    renderPage();
    expect(screen.getByRole('radio', { name: 'Computador' })).toBeChecked();
    const topic = screen.getByText('Registrar um lançamento').closest('details')!;
    expect(within(topic).getByRole('img', { name: /R\$ 150,00/, hidden: true })).toHaveAttribute(
      'src',
      '/ajuda/computador/fin-valor.webp',
    );
    expect(within(topic).getByText(/clique em "Novo lançamento"/)).toBeInTheDocument();
    const menu = screen.getByText('Menu e conta').closest('details')!;
    expect(within(menu).getByText('O menu fica sempre visível, à esquerda da tela.')).toBeInTheDocument();
    expect(within(menu).queryByText(/três linhas/)).toBeNull();
  });

  it('a chave "Ver telas de" troca as telas sem depender do layout', () => {
    renderPage();
    const menu = screen.getByText('Menu e conta').closest('details')!;
    expect(within(menu).getByText(/botão de três linhas/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Computador' }));
    expect(within(menu).getByText('O menu fica sempre visível, à esquerda da tela.')).toBeInTheDocument();
    expect(within(menu).getAllByRole('img', { hidden: true })[0]).toHaveAttribute(
      'src',
      '/ajuda/computador/menu-abrir.webp',
    );
  });

  it('usa as cores fixas do produto, e não as da instituição', () => {
    const { container } = renderPage();
    expect(container.firstElementChild).toHaveClass('product-brand');
  });

  it('identificadores de tópico únicos (servem de link direto)', () => {
    const ids = MANUAL.flatMap((s) => [s.id, ...s.topics.map((t) => t.id)]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(manualFor('volunteer').every((s) => s.topics.length > 0)).toBe(true);
  });

  it('Configurações em partes, cada uma terminando no botão de salvar da sua aba (B-45)', () => {
    const cfg = MANUAL.find((sec) => sec.id === 'configuracoes')!;
    expect(cfg.topics.map((t) => t.title)).toEqual(
      expect.arrayContaining(['Nome, descrição e cores', 'Logotipo', 'Contatos e doações', 'Ligar o portal público']),
    );
    // O logotipo é salvo na hora, e "Como a tela funciona" só apresenta a tela.
    for (const t of cfg.topics.filter((topic) => !['cfg-como', 'cfg-logo'].includes(topic.id))) {
      const last = t.steps!.at(-1)!;
      expect(String(stepText(last)), t.id).toMatch(/^Toque em "Salvar (configurações gerais|modelo e capa)"/);
      expect(stepShot(last), t.id).toMatch(/salvar$/);
    }
  });

  it('todo passo com ação tem a sua imagem, salvo as exceções justificadas (B-45)', () => {
    // Passos sem imagem aceitos: acontecem fora do painel (e-mail e tela aberta pelo link do convite, que
    // só aparece com um convite real) ou dependem de um estado que a demonstração não tem (suspensão
    // preventiva a revisar). Qualquer outro passo de ação sem imagem falha aqui.
    const EXCECOES = new Set(['esqueci-senha', 'convite', 'suspensao']);
    const semImagem: string[] = [];
    for (const sec of MANUAL)
      for (const topic of sec.topics)
        for (const step of topic.steps ?? []) {
          const text = String(stepText(step));
          if (stepShot(step) || EXCECOES.has(topic.id)) continue;
          if (/\b(toque|clique|escolha|digite|marque|confirme|preencha|escreva|crie|abra)\b/i.test(text))
            semImagem.push(`${topic.id}: ${text}`);
        }
    expect(semImagem).toEqual([]);
  });
});
