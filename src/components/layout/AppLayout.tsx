import { useState } from 'react';
import {
  ClipboardCheck,
  HandCoins,
  HeartHandshake,
  LayoutDashboard,
  LogOut,
  Menu,
  PawPrint,
  ScrollText,
  Users,
  X,
} from 'lucide-react';
import { NavLink, Outlet } from 'react-router';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/AuthProvider';
import { ROLE_LABEL, useProfile, type Role } from '@/features/auth/profile';
import { cn } from '@/lib/utils';

type NavItem = { to: string; label: string; icon: typeof Users; roles?: Role[]; end?: boolean };

// Somente módulos já implementados aparecem; a autorização real é do backend.
const NAV: NavItem[] = [
  { to: '/app', label: 'Visão geral', icon: LayoutDashboard, end: true },
  { to: '/app/animais', label: 'Animais', icon: PawPrint },
  { to: '/app/adocoes', label: 'Adoções', icon: HeartHandshake },
  { to: '/app/financeiro', label: 'Financeiro', icon: HandCoins },
  { to: '/app/pendencias', label: 'Pendências', icon: ClipboardCheck },
  { to: '/app/equipe', label: 'Equipe', icon: Users, roles: ['manager'] },
  { to: '/app/auditoria', label: 'Auditoria', icon: ScrollText, roles: ['manager'] },
];

export function AppLayout() {
  const { signOut } = useAuth();
  const { data: profile } = useProfile();
  const [menuOpen, setMenuOpen] = useState(false);
  const items = NAV.filter((item) => !item.roles || (profile && item.roles.includes(profile.role)));

  const nav = (
    <nav aria-label="Navegação principal">
      <ul className="space-y-1">
        {items.map(({ to, label, icon: Icon, end }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={end}
              onClick={() => setMenuOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-medium',
                  isActive ? 'bg-brand-100 text-brand-800' : 'text-slate-700 hover:bg-slate-100',
                )
              }
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[16rem_1fr]">
      <aside className="hidden border-r border-slate-200 bg-white p-4 md:block">
        <div className="mb-6 flex items-center gap-2 px-2 text-brand-800">
          <PawPrint className="size-6" aria-hidden="true" />
          <span className="font-semibold">CampusPet</span>
        </div>
        {nav}
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2">
          <div className="flex items-center gap-2 md:hidden">
            <Button
              variant="ghost"
              aria-expanded={menuOpen}
              aria-controls="mobile-nav"
              onClick={() => setMenuOpen((v) => !v)}
            >
              {menuOpen ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
              <span className="sr-only">{menuOpen ? 'Fechar menu' : 'Abrir menu'}</span>
            </Button>
            <span className="font-semibold text-brand-800">CampusPet</span>
          </div>
          <div className="ml-auto flex items-center gap-3">
            {profile && (
              <p className="text-right text-sm leading-tight">
                <span className="block font-medium">{profile.displayName}</span>
                <span className="block text-slate-600">{ROLE_LABEL[profile.role]}</span>
              </p>
            )}
            <Button variant="outline" onClick={() => void signOut()}>
              <LogOut className="size-4" aria-hidden="true" />
              Sair
            </Button>
          </div>
        </header>
        {menuOpen && (
          <div id="mobile-nav" className="border-b border-slate-200 bg-white p-3 md:hidden">
            {nav}
          </div>
        )}
        <main className="mx-auto w-full max-w-5xl flex-1 p-4 md:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
