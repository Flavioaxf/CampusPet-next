import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { institutionToday } from '@/features/animals/labels';
import { monthPeriod, shiftMonth } from './period';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

const state = {
  role: 'manager' as 'manager' | 'volunteer',
  empty: false,
  manyCritical: false,
  showcaseOff: false,
  bigCritical: false,
  failMore: false,
  portalOn: true,
};
vi.mock('@/features/auth/profile', () => ({ useProfile: () => ({ data: { role: state.role } }) }));
vi.mock('@/features/portal/api', () => ({ usePortalConfig: () => ({ data: { portal_enabled: state.portalOn } }) }));

const ZERO = {
  approvals_death: 0,
  approvals_adoption: 0,
  approvals_publication: 0,
  approvals_financial: 0,
  requests_received: 0,
  requests_in_review: 0,
  requests_approved: 0,
  animals_suspended: 0,
  animals_critical: 0,
  animals_in_care: 0,
  animals_in_care_dogs: 0,
  animals_in_care_cats: 0,
  animals_available: 0,
  animals_published: 0,
  showcase_enabled: true,
  intakes_in_period: 0,
  adoptions_in_period: 0,
  adoptions_closed_in_period: 0,
  requests_in_period: 0,
};
const BUSY = {
  ...ZERO,
  approvals_death: 1,
  approvals_adoption: 2,
  approvals_financial: 1,
  requests_received: 3,
  requests_approved: 1,
  animals_suspended: 1,
  animals_critical: 2,
  animals_in_care: 12,
  animals_in_care_dogs: 7,
  animals_in_care_cats: 4,
  animals_available: 5,
  animals_published: 3,
  intakes_in_period: 2,
  adoptions_in_period: 3,
  adoptions_closed_in_period: 1,
  requests_in_period: 6,
};

const overviewCalls: Array<{ from: string; to: string }> = [];
const moreCalls: Array<{ reason: string; after: string }> = [];
const graves = (offset: number, n: number) =>
  Array.from({ length: n }, (_, i) => ({
    animal_id: `c${offset + i}`,
    name: `Caso ${offset + i + 1}`,
    reason: 'critical',
    total_count: 120,
  }));
const summaryCalls: Array<{ from: string; to: string; enabled: boolean }> = [];
vi.mock('./api', async () => {
  const { useState } = await import('react');
  return {
    useDashboardOverview: (from: string, to: string) => {
      overviewCalls.push({ from, to });
      const base = state.empty ? ZERO : BUSY;
      const extra = {
        ...(state.manyCritical ? { animals_critical: 8 } : {}),
        ...(state.showcaseOff ? { showcase_enabled: false } : {}),
      };
      return { data: { period_from: from, period_to: to, ...base, ...extra }, isError: false };
    },
    ATTENTION_PAGE: 50,
    // Simula a consulta por cursor: cada página só existe depois de chegar; com `failMore`, a próxima
    // página falha até uma nova tentativa.
    useAttentionMore: (reason: string, after: string | undefined, enabled: boolean) => {
      const [pages, setPages] = useState(1);
      const [failed, setFailed] = useState(false);
      if (!enabled || !after) {
        return { data: undefined, isPending: true, isFetchingNextPage: false, hasNextPage: false, isError: false };
      }
      moreCalls.push({ reason, after });
      if (state.failMore && !failed && pages === 1) {
        return {
          data: undefined,
          isPending: false,
          isFetchingNextPage: false,
          hasNextPage: false,
          isError: true,
          refetch: () => setFailed(true),
        };
      }
      const list = Array.from({ length: pages }, (_, k) => graves(50 * (k + 1), Math.min(50, 120 - 50 * (k + 1))));
      return {
        data: { pages: list },
        isPending: false,
        isFetchingNextPage: false,
        hasNextPage: 50 * (pages + 1) < 120,
        isError: false,
        fetchNextPage: () => setPages((n) => n + 1),
      };
    },
    useAttentionAnimals: () => ({
      data: state.empty
        ? []
        : state.bigCritical
          ? graves(0, 50)
          : state.manyCritical
            ? [
                ...Array.from({ length: 8 }, (_, i) => ({
                  animal_id: `g${i}`,
                  name: `Grave ${i + 1}`,
                  reason: 'critical',
                  total_count: 8,
                })),
                { animal_id: 'a3', name: 'Faísca', reason: 'suspended', total_count: 1 },
              ]
            : [
                { animal_id: 'a1', name: 'Tobias', reason: 'critical', total_count: 2 },
                { animal_id: 'a2', name: 'Mel', reason: 'critical', total_count: 2 },
                { animal_id: 'a3', name: 'Faísca', reason: 'suspended', total_count: 1 },
              ],
    }),
  };
});
vi.mock('@/features/finance/api', () => ({
  useSummary: (from: string, to: string, enabled: boolean) => {
    summaryCalls.push({ from, to, enabled });
    return {
      isError: false,
      data: {
        income: '1270.00',
        expenses: '649.90',
        result: '620.10',
        balance_until_to: '2045.35',
        material_in_period: 0,
        material_active_until_to: 0,
        material_estimated_active: '0.00',
        pending_entries: 1,
      },
    };
  },
}));

const { DashboardPage } = await import('./DashboardPage');

beforeEach(() => {
  state.role = 'manager';
  state.empty = false;
  state.manyCritical = false;
  state.showcaseOff = false;
  state.bigCritical = false;
  state.failMore = false;
  state.portalOn = true;
  moreCalls.length = 0;
  overviewCalls.length = 0;
  summaryCalls.length = 0;
});

function renderPage() {
  return render(
    <MemoryRouter>
      <DashboardPage />
    </MemoryRouter>,
  );
}

const attention = () => screen.getByRole('region', { name: 'Precisa de atenção' });
const region = (name: string) => screen.getByRole('region', { name });
const stat = (scope: HTMLElement, label: string) =>
  within(scope).getByText(label, { exact: true }).nextElementSibling?.textContent;

describe('Visão geral do gestor', () => {
  it('lista primeiro o que exige ação, com atalhos já filtrados', () => {
    renderPage();
    const items = within(attention()).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('1 registro de óbito para confirmar');
    expect(items[1]).toHaveTextContent('2 animais em condição grave');
    const links = within(attention())
      .getAllByRole('link')
      .map((a) => a.getAttribute('href'));
    expect(links).toEqual(
      expect.arrayContaining([
        '/app/pendencias?tipo=death',
        '/app/pendencias?tipo=adoption',
        '/app/pendencias?tipo=financial_entry',
        '/app/adocoes?status=approved',
        '/app/adocoes?status=received',
        '/app/animais/a1',
        '/app/animais/a3',
      ]),
    );
    // Sem itens zerados: nenhuma publicação nem pedido em análise.
    expect(within(attention()).queryByText(/publicaç/)).toBeNull();
    expect(within(attention()).queryByText(/em análise/)).toBeNull();
    expect(within(attention()).getByText('Faísca')).toBeInTheDocument();
  });

  it('mostra os totais financeiros da mesma consulta do Resumo, para o mês corrente', () => {
    renderPage();
    const today = institutionToday();
    const period = monthPeriod(today.slice(0, 7), today);
    expect(summaryCalls.at(-1)).toEqual({ ...period, enabled: true });
    const finance = region('Financeiro');
    expect(stat(finance, 'Entradas')).toMatch(/R\$\s1\.270,00/);
    expect(stat(finance, 'Saídas')).toMatch(/R\$\s649,90/);
    expect(stat(finance, 'Resultado do mês')).toMatch(/R\$\s620,10/);
    expect(stat(finance, 'Saldo acumulado')).toMatch(/R\$\s2\.045,35/);
  });

  it('situação de hoje separada dos números do mês', () => {
    renderPage();
    const animals = region('Situação de hoje');
    expect(stat(animals, 'Em acompanhamento')).toBe('12');
    expect(within(animals).getByText('7 cães, 4 gatos, 1 outro')).toBeInTheDocument();
    expect(stat(animals, 'Disponíveis para adoção')).toBe('5');
    const adoptions = region('Animais e adoções no mês');
    expect(stat(adoptions, 'Adoções')).toBe('3');
    expect(within(adoptions).getByText(/1 encerrada depois/)).toBeInTheDocument();
    expect(stat(animals, 'Pedidos em aberto')).toBe('4');
  });

  it('o mês anterior muda indicadores e totais, mas não as pendências', () => {
    renderPage();
    const today = institutionToday();
    const current = monthPeriod(today.slice(0, 7), today);
    const previous = monthPeriod(shiftMonth(today.slice(0, 7), -1), today);
    expect(screen.getByRole('button', { name: /Próximo mês/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Mês anterior/ }));
    expect(summaryCalls.at(-1)).toEqual({ ...previous, enabled: true });
    expect(overviewCalls).toContainEqual(previous);
    // As pendências continuam vindo do mês corrente.
    expect(overviewCalls.slice(-2)).toContainEqual(current);
    fireEvent.click(screen.getByRole('button', { name: 'Voltar ao mês atual' }));
    expect(summaryCalls.at(-1)).toEqual({ ...current, enabled: true });
  });

  it('muitos casos graves não escondem a suspensão; nomes extras se expandem', () => {
    state.manyCritical = true;
    renderPage();
    const rows = within(attention()).getAllByRole('listitem');
    const critical = rows.find((r) => r.textContent?.includes('condição grave'))!;
    expect(within(critical).getAllByRole('link', { name: /^Grave / })).toHaveLength(5);
    fireEvent.click(within(critical).getByRole('button', { name: 'Ver mais 3 nomes' }));
    expect(within(critical).getAllByRole('link', { name: /^Grave / })).toHaveLength(8);
    expect(within(critical).getByRole('button', { name: 'Mostrar menos' })).toHaveAttribute('aria-expanded', 'true');
    const suspended = rows.find((r) => r.textContent?.includes('exposição suspensa'))!;
    expect(within(suspended).getByRole('link', { name: 'Faísca' })).toHaveAttribute('href', '/app/animais/a3');
  });

  it('percorre em páginas todos os casos de um motivo, além dos primeiros 50', () => {
    state.bigCritical = true;
    renderPage();
    const row = within(attention())
      .getAllByRole('listitem')
      .find((r) => r.textContent?.includes('condição grave'))!;
    const names = () => within(row).getAllByRole('link', { name: /^Caso / });
    expect(names()).toHaveLength(5);
    fireEvent.click(within(row).getByRole('button', { name: 'Ver mais 45 nomes' }));
    expect(names()).toHaveLength(50);
    fireEvent.click(within(row).getByRole('button', { name: 'Carregar mais (70 restantes)' }));
    expect(names()).toHaveLength(100);
    // A página seguinte parte do último animal recebido (cursor), não de uma posição.
    expect(moreCalls.at(-1)).toEqual({ reason: 'critical', after: 'c49' });
    fireEvent.click(within(row).getByRole('button', { name: 'Carregar mais (20 restantes)' }));
    expect(names()).toHaveLength(120);
    expect(names().at(-1)).toHaveAttribute('href', '/app/animais/c119');
    expect(within(row).queryByRole('button', { name: /^Carregar mais/ })).toBeNull();
  });

  it('página que falha não conta como carregada e pode ser tentada de novo', () => {
    state.bigCritical = true;
    state.failMore = true;
    renderPage();
    const row = within(attention())
      .getAllByRole('listitem')
      .find((r) => r.textContent?.includes('condição grave'))!;
    const names = () => within(row).getAllByRole('link', { name: /^Caso / });
    fireEvent.click(within(row).getByRole('button', { name: 'Ver mais 45 nomes' }));
    fireEvent.click(within(row).getByRole('button', { name: 'Carregar mais (70 restantes)' }));
    expect(within(row).getByText(/Não foi possível carregar mais nomes/)).toBeInTheDocument();
    expect(names()).toHaveLength(50);
    expect(within(row).queryByRole('button', { name: /^Carregar mais/ })).toBeNull();
    fireEvent.click(within(row).getByRole('button', { name: 'Tentar novamente' }));
    expect(names()).toHaveLength(100);
  });
  it('com a vitrine desligada, não informa animais visíveis no portal', () => {
    state.showcaseOff = true;
    renderPage();
    expect(within(region('Situação de hoje')).getByText('Vitrine do portal desligada')).toBeInTheDocument();
    expect(within(region('Situação de hoje')).queryByText(/^\d+ no portal/)).toBeNull();
  });

  it('B-35: o atalho do portal só aparece com o portal ligado', () => {
    const { unmount } = renderPage();
    const header = () => screen.getByRole('banner');
    expect(
      within(header())
        .getAllByRole('link')
        .map((a) => a.getAttribute('href')),
    ).toEqual(['/app/animais/novo', '/']);
    unmount();
    state.portalOn = false;
    renderPage();
    expect(
      within(header())
        .getAllByRole('link')
        .map((a) => a.getAttribute('href')),
    ).toEqual(['/app/animais/novo']);
  });

  it('sem pendências, diz que não há nada a fazer', () => {
    state.empty = true;
    renderPage();
    expect(within(attention()).getByText('Nada pendente agora.')).toBeInTheDocument();
    expect(within(attention()).queryByRole('listitem')).toBeNull();
  });
});

describe('Virada do mês com o painel aberto', () => {
  afterEach(() => vi.useRealTimers());

  it('sem escolha, acompanha o novo mês sozinho; uma escolha de mês anterior é mantida', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    // 31/12 às 23h59 em Fortaleza (UTC-3).
    vi.setSystemTime(new Date('2027-01-01T02:59:00Z'));
    renderPage();
    expect(summaryCalls.at(-1)).toMatchObject({ from: '2026-12-01', to: '2026-12-31' });
    act(() => vi.advanceTimersByTime(60_000));
    expect(summaryCalls.at(-1)).toMatchObject({ from: '2027-01-01', to: '2027-01-01' });
    expect(
      within(screen.getByRole('group', { name: 'Mês do resumo' })).getByText('Janeiro de 2027'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Mês anterior/ }));
    expect(summaryCalls.at(-1)).toMatchObject({ from: '2026-12-01', to: '2026-12-31' });
    vi.setSystemTime(new Date('2027-02-01T03:00:30Z'));
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByText(/Fevereiro|Domingo|Segunda|Terça|Quarta|Quinta|Sexta|Sábado/)).toBeInTheDocument();
    expect(summaryCalls.at(-1)).toMatchObject({ from: '2026-12-01', to: '2026-12-31' });
  });
});
describe('Visão geral do voluntário', () => {
  it('sem totais financeiros, com as próprias propostas e sem suspensões a revisar', () => {
    state.role = 'volunteer';
    renderPage();
    expect(screen.queryByRole('region', { name: 'Financeiro' })).toBeNull();
    expect(summaryCalls).toHaveLength(0);
    const text = attention().textContent ?? '';
    expect(text).toContain('4 propostas suas aguardam decisão do gestor');
    expect(text).not.toContain('exposição suspensa');
    expect(text).not.toContain('óbito para confirmar');
    expect(within(attention()).queryByText('Faísca')).toBeNull();
  });
});
