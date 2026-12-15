import '@/lib/zod-config';
import { onlineManager, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { router } from '@/app/router';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { invalidateSession } from '@/features/auth/session';
import { DocumentTitle } from '@/app/DocumentTitle';
import { createQueryClient } from '@/lib/query-client';
import { PwaNotices } from '@/pwa/PwaNotices';
import { listenForInstallPrompt, registerServiceWorker } from '@/pwa/pwa-state';
import '@/styles/index.css';

// PWA (05 §8): o convite de instalação chega cedo; o service worker guarda só arquivos estáticos.
listenForInstallPrompt();
registerServiceWorker();
// Aberto sem rede (pelo ícone, com o shell guardado), o estado inicial já é "sem conexão".
onlineManager.setOnline(navigator.onLine);

// Qualquer negativa de autorização do backend encerra a sessão local (conta desativada, perfil ausente).
const queryClient = createQueryClient(() => void invalidateSession('access_revoked'));

const root = document.getElementById('root');
if (!root) throw new Error('Elemento #root ausente.');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <DocumentTitle />
        <PwaNotices />
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
