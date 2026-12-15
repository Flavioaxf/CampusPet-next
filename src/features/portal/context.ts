import { createContext, useContext } from 'react';
import type { PortalConfig } from './api';

export type EnabledConfig = Extract<PortalConfig, { portal_enabled: true }>;

export const PortalContext = createContext<EnabledConfig | null>(null);

/** Configuração pública vigente; só existe dentro do portal ativo. */
export function usePortal(): EnabledConfig {
  const value = useContext(PortalContext);
  if (!value) throw new Error('usePortal fora do portal ativo');
  return value;
}

/**
 * Menu por seção da página inicial (portal por rolagem). Só aparecem as seções ligadas; as rotas
 * próprias (/adocao, /transparencia, /sobre, /ajudar) continuam valendo para links diretos.
 */
export const PORTAL_SECTIONS = [
  { id: 'animais', label: 'Adoção', show: (s: EnabledConfig['sections']) => s.showcase },
  { id: 'como-funciona', label: 'Como funciona', show: (s: EnabledConfig['sections']) => s.showcase },
  { id: 'sobre', label: 'Sobre', show: (s: EnabledConfig['sections']) => s.institution },
  {
    id: 'transparencia',
    label: 'Transparência',
    show: (s: EnabledConfig['sections']) => s.transparency || s.indicators,
  },
  { id: 'ajudar', label: 'Como ajudar', show: (s: EnabledConfig['sections']) => s.donations },
] as const;
