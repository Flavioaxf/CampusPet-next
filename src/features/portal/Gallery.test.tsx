import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

const { Gallery } = await import('./ShowcasePages');

// Mesmo caminho por foto; o token (consulta) muda a cada renovação, como nas URLs assinadas.
const photo = (n: number, token: string) => ({
  url: `https://exemplo.test/fotos/${n}.jpg?token=${token}`,
  expires_at: '2026-12-05T12:00:00Z',
});
const batch = (token: string, ns = [1, 2, 3]) => ns.map((n) => photo(n, token));

describe('Gallery', () => {
  it('mantém o foco e a foto escolhida quando as URLs assinadas são renovadas', async () => {
    const { rerender } = render(<Gallery urls={batch('a')} name="Luna" />);
    const second = screen.getByRole('button', { name: 'Ver foto 2 de 3' });
    await userEvent.click(second);
    expect(second).toHaveFocus();
    expect(second).toHaveAttribute('aria-pressed', 'true');

    // Renovação: mesmas fotos, URLs novas.
    rerender(<Gallery urls={batch('b')} name="Luna" />);
    const after = screen.getByRole('button', { name: 'Ver foto 2 de 3' });
    expect(after).toBe(second);
    expect(after).toHaveFocus();
    expect(after).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('img', { name: 'Foto 2 de 3 de Luna' })).toHaveAttribute(
      'src',
      'https://exemplo.test/fotos/2.jpg?token=b',
    );
  });

  it('segue a mesma foto quando uma anterior deixa de vir na renovação', async () => {
    const { rerender } = render(<Gallery urls={batch('a')} name="Luna" />);
    const second = screen.getByRole('button', { name: 'Ver foto 2 de 3' });
    await userEvent.click(second);

    // A foto 1 falhou na assinatura e foi omitida: a foto escolhida passa a ser a 1ª de 2.
    rerender(<Gallery urls={batch('b', [2, 3])} name="Luna" />);
    expect(second).toHaveFocus();
    expect(second).toHaveAccessibleName('Ver foto 1 de 2');
    expect(second).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('img', { name: 'Foto 1 de 2 de Luna' })).toHaveAttribute(
      'src',
      'https://exemplo.test/fotos/2.jpg?token=b',
    );
  });

  it('volta à primeira foto quando a escolhida deixa de vir', async () => {
    const { rerender } = render(<Gallery urls={batch('a')} name="Luna" />);
    await userEvent.click(screen.getByRole('button', { name: 'Ver foto 3 de 3' }));
    rerender(<Gallery urls={batch('b', [1, 2])} name="Luna" />);
    expect(screen.getByRole('img', { name: 'Foto 1 de 2 de Luna' })).toHaveAttribute(
      'src',
      'https://exemplo.test/fotos/1.jpg?token=b',
    );
    expect(screen.getByRole('button', { name: 'Ver foto 1 de 2' })).toHaveAttribute('aria-pressed', 'true');
  });
});
