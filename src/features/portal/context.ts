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
