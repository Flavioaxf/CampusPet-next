import { useEffect, useState } from 'react';
import { Menu, PawPrint, X } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { Button, buttonVariants } from '@/components/ui/button';
import { Spinner } from '@/components/ui/feedback';
import { useLogoUrl } from '@/features/settings/api';
import { applyBrandTheme } from '@/lib/institution';
import { cn } from '@/lib/utils';
import { usePortalConfig } from './api';
import { PortalContext, type EnabledConfig } from './context';

/** Entrada neutra: portal desligado não divulga dados da organização (06 §3). */
export function NeutralEntry() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-4 text-center">
      <PawPrint className="size-10 text-brand-700" aria-hidden="true" />
      <h1 className="text-2xl font-semibold">CampusPet</h1>
      <Link to="/login" className={buttonVariants()}>
        Acesso da equipe
      </Link>
    </main>
  );
}

export function PortalUnavailable({ title = 'Conteúdo indisponível' }: { title?: string }) {
  return (
    <div className="space-y-3 py-12 text-center">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="text-slate-700">Esta página não está disponível no momento.</p>
      <Link to="/" className="text-brand-700 underline underline-offset-4">
        Ir para o início
      </Link>
    </div>
  );
}

function navItems(config: EnabledConfig) {
  const s = config.sections;
  return [
    { to: '/', label: 'Início', end: true, show: true },
    { to: '/adocao', label: 'Adoção', show: s.showcase },
    { to: '/transparencia', label: 'Transparência', show: s.transparency || s.indicators },
    { to: '/sobre', label: 'Sobre', show: s.institution },
    { to: '/ajudar', label: 'Como ajudar', show: s.donations },
  ].filter((i) => i.show);
}

export function PortalLayout() {
  const config = usePortalConfig();
  const enabled = config.data?.portal_enabled ? config.data : null;
  const { pathname } = useLocation();

  useEffect(() => {
    applyBrandTheme(enabled ? { primary: enabled.primary_color, secondary: enabled.secondary_color } : null);
  }, [enabled]);

  if (config.isPending) return <Spinner />;
  if (config.isError || !enabled) {
    // Portal desligado (ou indisponível): só a entrada neutra; demais rotas públicas, 404.
    return pathname === '/' ? (
      <NeutralEntry />
    ) : (
      <main className="mx-auto max-w-3xl px-4">
        <PortalUnavailable title="Página não encontrada" />
      </main>
    );
  }
  return (
    <PortalContext.Provider value={enabled}>
      <PortalShell config={enabled} />
    </PortalContext.Provider>
  );
}

function PortalShell({ config }: { config: EnabledConfig }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const logoUrl = useLogoUrl('public', config.has_logo, config.logo_updated_at);
  const items = navItems(config);
  const links = (
    <ul className="flex flex-col gap-1 md:flex-row md:items-center md:gap-2">
      {items.map((item) => (
        <li key={item.to}>
          <NavLink
            to={item.to}
            end={item.end}
            onClick={() => setMenuOpen(false)}
            className={({ isActive }) =>
              cn(
                'flex min-h-11 items-center rounded-md px-3 text-sm font-medium',
                isActive ? 'bg-brand-100 text-brand-800' : 'text-slate-700 hover:bg-slate-100',
              )
            }
          >
            {item.label}
          </NavLink>
        </li>
      ))}
      <li>
        <Link
          to="/login"
          className="flex min-h-11 items-center rounded-md px-3 text-sm text-slate-700 underline-offset-4 hover:underline"
        >
          Acesso da equipe
        </Link>
      </li>
    </ul>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2">
          <Link to="/" className="flex min-h-11 items-center gap-2 font-semibold text-brand-800">
            {logoUrl ? (
              <img src={logoUrl} alt="" className="size-9 rounded object-contain" />
            ) : (
              <PawPrint className="size-6" aria-hidden="true" />
            )}
            <span>{config.name}</span>
          </Link>
          <nav aria-label="Navegação do portal" className="hidden md:block">
            {links}
          </nav>
          <Button
            variant="ghost"
            className="md:hidden"
            aria-expanded={menuOpen}
            aria-controls="portal-mobile-nav"
            onClick={() => setMenuOpen((v) => !v)}
          >
            {menuOpen ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
            <span className="sr-only">{menuOpen ? 'Fechar menu' : 'Abrir menu'}</span>
          </Button>
        </div>
        {menuOpen && (
          <nav
            id="portal-mobile-nav"
            aria-label="Navegação do portal"
            className="border-t border-slate-200 p-3 md:hidden"
          >
            {links}
          </nav>
        )}
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 p-4 md:p-8">
        <Outlet />
      </main>
      <footer className="border-t border-slate-200 bg-white px-4 py-4 text-center text-sm text-slate-600">
        {config.name}
      </footer>
    </div>
  );
}
