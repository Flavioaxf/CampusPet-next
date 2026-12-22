import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isTechnicalFailure } from './auth-errors';
import { ForgotPasswordPage } from './ForgotPasswordPage';

const reset = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { resetPasswordForEmail: reset } } }));

const GENERIC = /Se o e-mail estiver cadastrado/;
const TECHNICAL = /Não foi possível enviar o pedido agora/;

async function submit(email = 'pessoa@exemplo.test') {
  render(
    <MemoryRouter>
      <ForgotPasswordPage />
    </MemoryRouter>,
  );
  await userEvent.type(screen.getByLabelText(/E-mail/), email);
  await userEvent.click(screen.getByRole('button', { name: 'Enviar instruções' }));
}

afterEach(() => reset.mockReset());

describe('ForgotPasswordPage (B-37)', () => {
  it('sem erro mostra a mensagem genérica de envio', async () => {
    reset.mockResolvedValue({ error: null });
    await submit();
    expect(await screen.findByText(GENERIC)).toBeInTheDocument();
  });

  it('erro do Auth que não é técnico mantém a mensagem genérica, sem revelar conta', async () => {
    reset.mockResolvedValue({ error: { status: 400, code: 'validation_failed' } });
    await submit();
    expect(await screen.findByText(GENERIC)).toBeInTheDocument();
    expect(screen.queryByText(TECHNICAL)).not.toBeInTheDocument();
  });

  it('429 informa o limite de envio', async () => {
    reset.mockResolvedValue({ error: { status: 429 } });
    await submit();
    expect(await screen.findByText(/Muitas solicitações.*até uma hora.*e-mail errado/)).toBeInTheDocument();
    expect(screen.queryByText(GENERIC)).not.toBeInTheDocument();
  });

  it.each([401, 403, 500, 503, 0, undefined])('falha técnica (%s) não se passa por envio', async (status) => {
    reset.mockResolvedValue({ error: { status } });
    await submit();
    expect(await screen.findByText(TECHNICAL)).toBeInTheDocument();
    expect(screen.queryByText(GENERIC)).not.toBeInTheDocument();
  });

  it('classifica os estados', () => {
    expect(isTechnicalFailure(401)).toBe(true);
    expect(isTechnicalFailure(502)).toBe(true);
    expect(isTechnicalFailure(400)).toBe(false);
    expect(isTechnicalFailure(422)).toBe(false);
    expect(isTechnicalFailure(429)).toBe(false);
  });
});
