import { createBrowserRouter } from 'react-router';
import { AppLayout } from '@/components/layout/AppLayout';
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { SetPasswordPage } from '@/features/auth/SetPasswordPage';
import { TeamPage } from '@/features/team/TeamPage';
import { DashboardPage, NotFoundPage, PublicEntryPage } from './pages';

export const router = createBrowserRouter([
  { path: '/', element: <PublicEntryPage /> },
  { path: '/login', element: <LoginPage /> },
  { path: '/recuperar-senha', element: <ForgotPasswordPage /> },
  { path: '/redefinir-senha', element: <SetPasswordPage mode="reset" /> },
  { path: '/convite', element: <SetPasswordPage mode="invite" /> },
  {
    path: '/app',
    element: <RequireAuth />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <DashboardPage /> },
          {
            path: 'equipe',
            element: <RequireAuth roles={['manager']} />,
            children: [{ index: true, element: <TeamPage /> }],
          },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
]);
