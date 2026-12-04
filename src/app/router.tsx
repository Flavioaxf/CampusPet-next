import { createBrowserRouter } from 'react-router';
import { AppLayout } from '@/components/layout/AppLayout';
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { SetPasswordPage } from '@/features/auth/SetPasswordPage';
import { AnimalDetailPage } from '@/features/animals/AnimalDetailPage';
import { AnimalListPage } from '@/features/animals/AnimalListPage';
import { AnimalNewPage } from '@/features/animals/AnimalNewPage';
import { AdoptionsPage } from '@/features/approvals/AdoptionsPage';
import { ApprovalsPage } from '@/features/approvals/ApprovalsPage';
import { AuditPage } from '@/features/audit/AuditPage';
import { FinancePage } from '@/features/finance/FinancePage';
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
            path: 'animais',
            children: [
              { index: true, element: <AnimalListPage /> },
              { path: 'novo', element: <AnimalNewPage /> },
              { path: ':id', element: <AnimalDetailPage /> },
            ],
          },
          { path: 'pendencias', element: <ApprovalsPage /> },
          { path: 'adocoes', element: <AdoptionsPage /> },
          { path: 'financeiro', element: <FinancePage /> },
          {
            path: 'equipe',
            element: <RequireAuth roles={['manager']} />,
            children: [{ index: true, element: <TeamPage /> }],
          },
          {
            path: 'auditoria',
            element: <RequireAuth roles={['manager']} />,
            children: [{ index: true, element: <AuditPage /> }],
          },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
]);
