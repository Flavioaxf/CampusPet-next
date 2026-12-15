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
import { ManualPage } from '@/features/help/ManualPage';
import { PortalLayout } from '@/features/portal/PortalLayout';
import { AboutPage, HelpPage, PortalHome, TransparencyPage } from '@/features/portal/PortalPages';
import { AnimalProfilePage, ShowcasePage } from '@/features/portal/ShowcasePages';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { TeamPage } from '@/features/team/TeamPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { ReportsPage } from '@/features/reports/ReportsPage';
import { NotFoundPage } from './pages';
import { AboutAppPage } from './AboutAppPage';

export const router = createBrowserRouter([
  {
    // Portal público (RF-16/17/18): cada seção consulta a origem; desligado => entrada neutra.
    path: '/',
    element: <PortalLayout />,
    children: [
      { index: true, element: <PortalHome /> },
      { path: 'adocao', element: <ShowcasePage /> },
      { path: 'adocao/:id', element: <AnimalProfilePage /> },
      { path: 'transparencia', element: <TransparencyPage /> },
      { path: 'sobre', element: <AboutPage /> },
      { path: 'ajudar', element: <HelpPage /> },
    ],
  },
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
            path: 'relatorios',
            element: <RequireAuth roles={['manager']} />,
            children: [{ index: true, element: <ReportsPage /> }],
          },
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
          {
            path: 'configuracoes',
            element: <RequireAuth roles={['manager']} />,
            children: [{ index: true, element: <SettingsPage /> }],
          },
          { path: 'ajuda', element: <ManualPage /> },
          { path: 'sobre', element: <AboutAppPage /> },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
]);
