// Estado da PWA no navegador: nova versão pronta e convite de instalação (05 §8, 06 UC-06).
// Nada aqui é gravado no aparelho; vive só na memória da aba.
import { useSyncExternalStore } from 'react';
import { onlineManager } from '@tanstack/react-query';

/** Mesmo estado que pausa as consultas (TanStack Query), atualizado pelos eventos do navegador. */
export function useOnline() {
  return useSyncExternalStore(
    (listener) => onlineManager.subscribe(listener),
    () => onlineManager.isOnline(),
  );
}

type InstallPromptEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

type State = { updateReady: boolean; installPrompt: InstallPromptEvent | null };

let state: State = { updateReady: false, installPrompt: null };
const listeners = new Set<() => void>();

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePwaState() {
  return useSyncExternalStore(subscribe, () => state);
}

// ---- Instalação ------------------------------------------------------------------------------------

export function isStandalone() {
  return (
    (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * O navegador avisa quando a instalação está disponível (Chrome/Edge no Android e no computador).
 * Guardamos o evento para oferecer "Instalar aplicativo" no menu, sem simular suporte em outros
 * navegadores (06 UC-06).
 */
export function listenForInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    set({ installPrompt: event as InstallPromptEvent });
  });
  window.addEventListener('appinstalled', () => set({ installPrompt: null }));
}

export async function promptInstall() {
  const prompt = state.installPrompt;
  if (!prompt) return;
  // O evento só pode ser usado uma vez.
  set({ installPrompt: null });
  await prompt.prompt();
  await prompt.userChoice.catch(() => undefined);
}

// ---- Service worker e atualização ------------------------------------------------------------------

let waiting: ServiceWorker | null = null;
let reloadOnChange = false;

function offerUpdate(worker: ServiceWorker | null) {
  // Sem controlador ainda, é a primeira instalação: nada a atualizar.
  if (!worker || !navigator.serviceWorker.controller) return;
  waiting = worker;
  set({ updateReady: true });
}

export function registerServiceWorker() {
  // Só no build de produção: o servidor de desenvolvimento não gera /sw.js.
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Recarrega só quando a pessoa pediu a atualização nesta aba; nunca no meio de um envio.
    if (reloadOnChange) {
      window.location.reload();
      return;
    }
    // A nova versão foi ativada por outra aba: esta continua com o código antigo até recarregar.
    // O aviso permanece, e "Atualizar" passa a só recarregar esta aba (não há mais versão em espera).
    if (state.updateReady) waiting = null;
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((registration) => {
        offerUpdate(registration.waiting);
        registration.addEventListener('updatefound', () => {
          const worker = registration.installing;
          worker?.addEventListener('statechange', () => {
            if (worker.state === 'installed') offerUpdate(worker);
          });
        });
        // Procura versão nova ao voltar para a aba ou quando a conexão volta.
        const check = () => void registration.update().catch(() => undefined);
        document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
        window.addEventListener('online', check);
      })
      .catch(() => undefined);
  });
}

export function applyUpdate() {
  // Versão já ativada (por outra aba): basta recarregar esta.
  if (!waiting || waiting.state !== 'installed') {
    window.location.reload();
    return;
  }
  reloadOnChange = true;
  waiting.postMessage('SKIP_WAITING');
}
