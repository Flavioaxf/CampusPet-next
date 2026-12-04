import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { router } from '@/app/router';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { invalidateSession } from '@/features/auth/session';
import { createQueryClient } from '@/lib/query-client';
import '@/styles/index.css';

// Qualquer negativa de autorização do backend encerra a sessão local (conta desativada, perfil ausente).
const queryClient = createQueryClient(() => void invalidateSession('access_revoked'));

const root = document.getElementById('root');
if (!root) throw new Error('Elemento #root ausente.');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
