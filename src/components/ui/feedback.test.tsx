import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Alert } from './feedback';

describe('Alert e o anúncio ao leitor de tela (B-05)', () => {
  it('confirmação: a região viva entra vazia e recebe o texto depois, sem cópia em outro lugar', async () => {
    render(<Alert tone="success">Registro salvo.</Alert>);
    const region = screen.getByRole('status');
    expect(region).toBeEmptyDOMElement();
    expect(await screen.findByText('Registro salvo.')).toBe(region);
    expect(screen.getAllByText('Registro salvo.')).toHaveLength(1);
  });

  it('texto novo no mesmo quadro é trocado dentro da região que já existe', async () => {
    const { rerender } = render(<Alert tone="success">Registro salvo.</Alert>);
    const region = await screen.findByRole('status');
    await screen.findByText('Registro salvo.');
    rerender(<Alert tone="success">Foto enviada.</Alert>);
    expect(screen.getByRole('status')).toBe(region);
    expect(region).toHaveTextContent('Foto enviada.');
  });

  it('erro aparece na hora, com role="alert"', () => {
    render(<Alert tone="error">Falha ao salvar.</Alert>);
    expect(screen.getByRole('alert')).toHaveTextContent('Falha ao salvar.');
  });
});
