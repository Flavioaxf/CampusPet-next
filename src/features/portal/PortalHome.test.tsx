import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnabledConfig } from './context';
import type { ShowcaseRow, SignedPhoto, Transparency } from './api';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

// Dados fictícios da vitrine e da transparência, trocados por teste.
const state: {
  rows: ShowcaseRow[];
  photos: Record<string, SignedPhoto[]>;
  transparency: Transparency;
} = { rows: [], photos: {}, transparency: { from: '', to: '', today: '' } };

vi.mock('./api', () => ({
  useShowcase: (_filters: unknown, enabled: boolean) =>
    enabled ? { isPending: false, isError: false, data: state.rows } : { isPending: false, isError: false, data: [] },
  useShowcaseCards: () => ({ photos: state.photos, descriptions: {} }),
  useTransparency: () => ({ isPending: false, isError: false, data: state.transparency }),
}));

const { PortalHome } = await import('./PortalPages');
const { PortalContext } = await import('./context');

const allOff: EnabledConfig['sections'] = {
  institution: false,
  donations: false,
  showcase: false,
  form: false,
  whatsapp: false,
  transparency: false,
  indicators: false,
};

function config(sections: Partial<EnabledConfig['sections']>): EnabledConfig {
  return {
    portal_enabled: true,
    name: 'Abrigo Fictício',
    primary_color: '#b45309',
    secondary_color: '#0f766e',
    has_logo: false,
    logo_updated_at: null,
    sections: { ...allOff, ...sections },
    description: 'Descrição fictícia.',
    contacts: {},
    social_links: [],
    donation_info: null,
  };
}

function renderHome(sections: Partial<EnabledConfig['sections']>) {
  return render(
    <MemoryRouter>
      <PortalContext.Provider value={config(sections)}>
        <PortalHome />
      </PortalContext.Provider>
    </MemoryRouter>,
  );
}

const row = (id: string, name: string) =>
  ({ publication_id: id, public_name: name, species: 'cat', sex: 'female', age_group: 'adult' }) as ShowcaseRow;

beforeEach(() => {
  state.rows = [];
  state.photos = {};
  state.transparency = { from: '2026-11-01', to: '2026-11-30', today: '2026-12-05' };
});

describe('PortalHome (modelo Clássico)', () => {
  it('com todas as seções desligadas mostra só a capa e o aviso neutro', () => {
    renderHome({});
    expect(screen.getByRole('heading', { level: 1, name: 'Abrigo Fictício' })).toBeInTheDocument();
    expect(screen.queryAllByRole('heading', { level: 2 })).toHaveLength(0);
    expect(screen.getByText('Em breve, mais informações por aqui.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Conheça os animais/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Quero ajudar/ })).not.toBeInTheDocument();
  });

  it('sem fotos, a capa vira bloco ilustrado e os animais vêm logo depois dela', () => {
    state.rows = [row('p1', 'Luna'), row('p2', 'Tobias')];
    renderHome({ showcase: true, institution: true });
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Procurando um lar/ })).not.toBeInTheDocument();
    const titles = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(titles[0]).toBe('À procura de um lar');
    expect(screen.getByText('Luna')).toBeInTheDocument();
  });

  it('com foto pública, a capa usa o destaque e leva ao perfil', () => {
    state.rows = [row('p1', 'Luna')];
    state.photos = { p1: [{ url: 'https://exemplo.test/f/1.jpg?token=a', expires_at: '2026-12-05T12:05:00Z' }] };
    renderHome({ showcase: true });
    const cover = screen.getByRole('link', { name: /Procurando um lar/ });
    expect(cover).toHaveAttribute('href', '/adocao/p1');
    expect(within(cover).getByText('Conhecer Luna')).toBeInTheDocument();
  });

  it('só mostra os números que a instituição divulga', () => {
    state.transparency = {
      ...state.transparency,
      indicators: { animals_in_care: 12, animals_published: 4, adoptions_in_period: 2 },
    };
    renderHome({ indicators: true });
    const section = screen.getByRole('region', { name: 'Transparência' });
    expect(within(section).getByText('Adoções no período')).toBeInTheDocument();
    expect(within(section).queryByText('Receitas do período')).not.toBeInTheDocument();
    expect(within(section).queryByText(/R\$/)).not.toBeInTheDocument();
  });

  it('transparência financeira sem indicadores não mostra contagens de animais', () => {
    state.transparency = {
      ...state.transparency,
      financial: {
        income: '100.00',
        expenses: '40.00',
        result: '60.00',
        balance_until_to: '60.00',
        material_in_period: 0,
      },
    };
    renderHome({ transparency: true });
    const section = screen.getByRole('region', { name: 'Transparência' });
    expect(within(section).getByText('Receitas do período')).toBeInTheDocument();
    expect(within(section).queryByText('Animais em acompanhamento (hoje)')).not.toBeInTheDocument();
  });
  it('resposta anterior em cache não reexibe números que a configuração atual desligou', () => {
    // O servidor já mandou os dois blocos; depois a instituição desligou a transparência financeira.
    state.transparency = {
      ...state.transparency,
      financial: {
        income: '100.00',
        expenses: '40.00',
        result: '60.00',
        balance_until_to: '60.00',
        material_in_period: 0,
      },
      indicators: { animals_in_care: 12, animals_published: 4, adoptions_in_period: 2 },
    };
    renderHome({ indicators: true });
    const section = screen.getByRole('region', { name: 'Transparência' });
    expect(within(section).getByText('Adoções no período')).toBeInTheDocument();
    expect(within(section).queryByText('Receitas do período')).not.toBeInTheDocument();
    expect(within(section).queryByText(/R\$/)).not.toBeInTheDocument();
  });

  it('foto da capa que não carrega volta ao bloco ilustrado', () => {
    state.rows = [row('p1', 'Luna')];
    state.photos = { p1: [{ url: 'https://exemplo.test/f/1.jpg?token=a', expires_at: '2026-12-05T12:05:00Z' }] };
    renderHome({ showcase: true });
    const cover = screen.getByRole('link', { name: /Procurando um lar/ });
    const img = screen.getAllByRole('img', { name: 'Foto de Luna' })[0]!;
    fireEvent.error(img);
    expect(cover).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Procurando um lar/ })).not.toBeInTheDocument();
  });

  it('sem canal público de interesse, o passo a passo não pede contato', () => {
    renderHome({ showcase: true });
    const section = screen.getByRole('region', { name: 'Adotar, passo a passo' });
    expect(within(section).queryByText('Mostre seu interesse')).not.toBeInTheDocument();
    expect(within(section).getByText('Acompanhe as novidades')).toBeInTheDocument();
  });

  it('com formulário ligado, o passo a passo indica o formulário na página do animal', () => {
    renderHome({ showcase: true, form: true });
    const section = screen.getByRole('region', { name: 'Adotar, passo a passo' });
    expect(within(section).getByText('Na página do animal, preencha o formulário de interesse.')).toBeInTheDocument();
  });
});
