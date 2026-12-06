import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnabledConfig } from './context';
import type { Appearance, ShowcaseRow, SignedPhoto, Transparency } from './api';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

// Dados fictícios da vitrine e da transparência, trocados por teste.
const state: {
  rows: ShowcaseRow[];
  photos: Record<string, SignedPhoto[]>;
  transparency: Transparency;
  cover: (SignedPhoto & { publication_id: string; revision: number }) | null | undefined;
  /** Última renovação do link da capa falhou (o React Query mantém o link anterior em `data`). */
  coverError: boolean;
  appearance: Appearance | undefined;
} = {
  rows: [],
  photos: {},
  transparency: { from: '', to: '', today: '' },
  cover: undefined,
  coverError: false,
  appearance: undefined,
};
const refreshConfig = vi.fn();

vi.mock('./api', () => ({
  DEFAULT_APPEARANCE: { model: 'classic', headline: null, focus_y: 50, cover: { mode: 'default' } },
  useCoverPhoto: (revision: number | null) =>
    revision !== null
      ? { isPending: state.cover === undefined, isError: state.coverError, data: state.cover }
      : { data: undefined },
  useRefreshPortalConfig: () => refreshConfig,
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
    appearance: state.appearance,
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
  state.cover = undefined;
  state.coverError = false;
  state.appearance = undefined;
  refreshConfig.mockReset();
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
  describe('aparência (Fase B)', () => {
    const photo = (id: string) => ({
      url: `https://exemplo.test/f/${id}.jpg?token=a`,
      expires_at: '2099-12-05T12:05:00Z',
    });

    it('frase de abertura vira o título e o nome da instituição vira o rótulo', () => {
      state.appearance = {
        model: 'classic',
        headline: 'Todo encontro pode virar lar.',
        focus_y: 50,
        cover: { mode: 'default' },
      };
      renderHome({ showcase: true });
      expect(screen.getByRole('heading', { level: 1, name: 'Todo encontro pode virar lar.' })).toBeInTheDocument();
      expect(screen.getByText('Abrigo Fictício')).toBeInTheDocument();
    });

    it('foto escolhida ainda pública vira a capa, com o enquadramento escolhido', () => {
      state.rows = [row('p1', 'Luna')];
      state.photos = { p1: [photo('1')] };
      state.cover = { ...photo('capa'), publication_id: 'p9', revision: 4 };
      state.appearance = {
        model: 'photo',
        headline: null,
        focus_y: 20,
        cover: { mode: 'photo', publication_id: 'p9', public_name: 'Tobias', revision: 4 },
      };
      renderHome({ showcase: true });
      const img = screen.getByRole('img', { name: 'Foto de Tobias' });
      expect(img).toHaveAttribute('src', state.cover.url);
      expect(img).toHaveStyle({ objectPosition: '50% 20%' });
      expect(screen.getByRole('link', { name: /Conhecer Tobias/ })).toHaveAttribute('href', '/adocao/p9');
    });

    it('escolha que deixou de ser pública na emissão volta à capa padrão', () => {
      state.rows = [row('p1', 'Luna')];
      state.photos = { p1: [photo('1')] };
      state.cover = null;
      state.appearance = {
        model: 'classic',
        headline: null,
        focus_y: 50,
        cover: { mode: 'photo', publication_id: 'p9', public_name: 'Tobias', revision: 4 },
      };
      renderHome({ showcase: true });
      expect(screen.getByRole('link', { name: /Procurando um lar/ })).toHaveAttribute('href', '/adocao/p1');
      expect(screen.queryByText(/Tobias/)).not.toBeInTheDocument();
    });

    it.each([
      ['de outra publicação', { publication_id: 'p7', revision: 4 }],
      ['de outra revisão da mesma publicação (foto trocada)', { publication_id: 'p9', revision: 5 }],
    ])('link %s (escolha trocada entre as leituras) usa a capa padrão', (_label, link) => {
      state.rows = [row('p1', 'Luna')];
      state.photos = { p1: [photo('1')] };
      state.cover = { ...photo('nova'), ...link };
      state.appearance = {
        model: 'classic',
        headline: null,
        focus_y: 50,
        cover: { mode: 'photo', publication_id: 'p9', public_name: 'Tobias', revision: 4 },
      };
      renderHome({ showcase: true });
      expect(screen.getByRole('link', { name: /Procurando um lar/ })).toHaveAttribute('href', '/adocao/p1');
      expect(screen.queryByText(/Tobias/)).not.toBeInTheDocument();
      expect(document.querySelector(`img[src="${state.cover.url}"]`)).toBeNull();
    });

    const tobias: Appearance = {
      model: 'classic',
      headline: null,
      focus_y: 50,
      cover: { mode: 'photo', publication_id: 'p9', public_name: 'Tobias', revision: 4 },
    };

    it('link de uma aparência mais nova pede nova leitura da configuração', () => {
      state.rows = [row('p1', 'Luna')];
      state.photos = { p1: [photo('1')] };
      state.cover = { ...photo('nova'), publication_id: 'p9', revision: 5 };
      state.appearance = tobias;
      renderHome({ showcase: true });
      expect(refreshConfig).toHaveBeenCalledTimes(1);
      expect(screen.queryByText(/Tobias/)).not.toBeInTheDocument();
    });

    it('renovação que falhou não mantém o link anterior: capa padrão', () => {
      state.rows = [row('p1', 'Luna')];
      state.photos = { p1: [photo('1')] };
      state.cover = { ...photo('capa'), publication_id: 'p9', revision: 4 };
      state.coverError = true;
      state.appearance = tobias;
      renderHome({ showcase: true });
      expect(screen.getByRole('link', { name: /Procurando um lar/ })).toHaveAttribute('href', '/adocao/p1');
      expect(screen.queryByText(/Tobias/)).not.toBeInTheDocument();
      expect(refreshConfig).not.toHaveBeenCalled();
    });

    it('link vencido sai da capa no horário de expiração', async () => {
      state.rows = [row('p1', 'Luna')];
      state.photos = { p1: [photo('1')] };
      state.cover = { ...photo('capa'), expires_at: '2020-01-01T00:00:00Z', publication_id: 'p9', revision: 4 };
      state.appearance = tobias;
      renderHome({ showcase: true });
      await waitFor(() => expect(screen.queryByText(/Tobias/)).not.toBeInTheDocument());
      expect(screen.getByRole('link', { name: /Procurando um lar/ })).toHaveAttribute('href', '/adocao/p1');
    });

    it('capa sem foto e modelo Compacto não mostram foto de capa', () => {
      state.rows = [row('p1', 'Luna')];
      state.photos = { p1: [photo('1')] };
      state.appearance = { model: 'classic', headline: null, focus_y: 50, cover: { mode: 'none' } };
      const { unmount } = renderHome({ showcase: true });
      expect(screen.queryByRole('link', { name: /Procurando um lar/ })).not.toBeInTheDocument();
      unmount();
      state.appearance = { model: 'compact', headline: null, focus_y: 50, cover: { mode: 'default' } };
      renderHome({ showcase: true });
      expect(screen.queryByRole('link', { name: /Procurando um lar/ })).not.toBeInTheDocument();
      expect(screen.getAllByRole('img', { name: 'Foto de Luna' })).toHaveLength(1);
      const titles = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
      expect(titles[0]).toBe('À procura de um lar');
    });

    it('Foto em destaque sem foto usa a faixa da marca, sem imagem quebrada', () => {
      state.appearance = { model: 'photo', headline: null, focus_y: 50, cover: { mode: 'default' } };
      renderHome({ showcase: true });
      expect(screen.getByRole('heading', { level: 1, name: 'Abrigo Fictício' })).toBeInTheDocument();
      expect(screen.queryByRole('img')).not.toBeInTheDocument();
    });
  });
});
