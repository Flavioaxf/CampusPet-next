import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/features/auth/AuthProvider', () => ({ useAuth: () => ({ initialized: true }) }));
vi.mock('@/features/settings/api', () => ({ useLogoUrl: () => null }));
vi.mock('@/lib/institution', () => ({ applyBrandTheme: () => undefined }));
vi.mock('./api', () => ({
  usePortalConfig: () => ({
    isPending: false,
    isError: false,
    data: {
      portal_enabled: true,
      name: 'Abrigo Fictício',
      primary_color: '#b45309',
      secondary_color: '#0f766e',
      has_logo: false,
      logo_updated_at: null,
      sections: {
        institution: false,
        donations: false,
        showcase: true,
        form: false,
        whatsapp: false,
        transparency: false,
        indicators: false,
      },
    },
  }),
}));

const { PortalLayout } = await import('./PortalLayout');

const menuButton = () => screen.getByRole('button', { name: /menu/ });

describe('PortalLayout: menu do celular', () => {
  it('voltar e avançar no histórico não reabrem o menu', async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter(
      [
        {
          element: <PortalLayout />,
          children: [
            { path: '/', element: <p>Início</p> },
            { path: '/adocao/:id', element: <p>Ficha</p> },
          ],
        },
      ],
      { initialEntries: ['/', '/adocao/p1'], initialIndex: 1 },
    );
    render(<RouterProvider router={router} />);

    await user.click(menuButton());
    expect(menuButton()).toHaveAttribute('aria-expanded', 'true');

    await act(() => router.navigate(-1));
    expect(await screen.findByText('Início')).toBeInTheDocument();
    expect(menuButton()).toHaveAttribute('aria-expanded', 'false');

    await act(() => router.navigate(1));
    expect(await screen.findByText('Ficha')).toBeInTheDocument();
    expect(menuButton()).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById('portal-mobile-nav')).toBeNull();
  });

  it('Esc fecha o menu e devolve o foco ao botão', async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter(
      [{ element: <PortalLayout />, children: [{ path: '/', element: <p>Início</p> }] }],
      { initialEntries: ['/'] },
    );
    render(<RouterProvider router={router} />);
    await user.click(menuButton());
    expect(document.getElementById('portal-mobile-nav')).not.toBeNull();
    await user.keyboard('{Escape}');
    expect(document.getElementById('portal-mobile-nav')).toBeNull();
    expect(menuButton()).toHaveFocus();
  });
});

describe('PortalLayout: marca do sistema (B-46)', () => {
  it('o rodapé menciona o CampusPet nas cores fixas do produto, e não nas da instituição', async () => {
    const router = createMemoryRouter([
      { element: <PortalLayout />, children: [{ path: '/', element: <p>Início</p> }] },
    ]);
    render(<RouterProvider router={router} />);
    const footer = await screen.findByRole('contentinfo');
    const signature = within(footer).getByText('Feito com CampusPet');
    expect(signature).toHaveClass('product-brand');
    expect(within(footer).getByRole('link', { name: 'Acesso da equipe' })).toBeInTheDocument();
  });
});
