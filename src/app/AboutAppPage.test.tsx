import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PRODUCT_NAME, PRODUCT_VERSION, ProductLogo } from '@/lib/product';
import packageJson from '../../package.json';
import { AboutAppPage } from './AboutAppPage';

describe('Sobre o aplicativo (06 §6)', () => {
  it('mostra nome, versão do package.json, origem e situação da licença', () => {
    render(<AboutAppPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Sobre o aplicativo' })).toBeInTheDocument();
    expect(screen.getByText(PRODUCT_NAME)).toBeInTheDocument();
    expect(PRODUCT_VERSION).toBe(packageJson.version);
    expect(screen.getByText(`Versão ${PRODUCT_VERSION}`)).toBeInTheDocument();
    expect(screen.getByText(/UERN/)).toBeInTheDocument();
    expect(screen.getByText(/MIT pretendida, ainda não efetivada/)).toBeInTheDocument();
    // Cores fixas do produto, e não as da instituição (B-46).
    expect(screen.getByText(PRODUCT_NAME).closest('.product-brand')).not.toBeNull();
  });

  it('logo é decorativa por padrão e acessível quando recebe título', () => {
    const { container, rerender } = render(<ProductLogo />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    rerender(<ProductLogo title={PRODUCT_NAME} />);
    expect(screen.getByRole('img', { name: PRODUCT_NAME })).toBeInTheDocument();
  });
});
