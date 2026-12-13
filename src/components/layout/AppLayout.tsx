import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  CircleHelp,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  HandCoins,
  HeartHandshake,
  LayoutDashboard,
  LogOut,
  Menu,
  PawPrint,
  ScrollText,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { NavLink, Outlet, useMatch } from 'react-router';
import { Button } from '@/components/ui/button';
import { Alert, Spinner } from '@/components/ui/feedback';
import { useAuth } from '@/features/auth/AuthProvider';
import { ROLE_LABEL, useProfile, type Role } from '@/features/auth/profile';
import { useInstitutionIdentity, useLogoUrl } from '@/features/settings/api';
import { PRODUCT_NAME, ProductLogo } from '@/lib/product';
import { cn } from '@/lib/utils';
import { usePanelTheme } from '@/lib/theme';
import { SkipLink } from './SkipLink';
import { ThemeOptions, ThemeSwitch } from './ThemeSwitch';
import { isStandalone, promptInstall, usePwaState } from '@/pwa/pwa-state';

type NavItem = { to: string; label: string; icon: typeof Users; roles?: Role[]; end?: boolean };

// Somente módulos já implementados aparecem; a autorização real é do backend.
const NAV: NavItem[] = [
  { to: '/app', label: 'Visão geral', icon: LayoutDashboard, end: true },
  { to: '/app/animais', label: 'Animais', icon: PawPrint },
  { to: '/app/adocoes', label: 'Adoções', icon: HeartHandshake },
  { to: '/app/financeiro', label: 'Financeiro', icon: HandCoins },
  { to: '/app/pendencias', label: 'Pendências', icon: ClipboardCheck },
  { to: '/app/relatorios', label: 'Relatórios', icon: FileSpreadsheet, roles: ['manager'] },
  { to: '/app/equipe', label: 'Equipe', icon: Users, roles: ['manager'] },
  { to: '/app/auditoria', label: 'Auditoria', icon: ScrollText, roles: ['manager'] },
  { to: '/app/configuracoes', label: 'Configurações', icon: Settings, roles: ['manager'] },
  { to: '/app/ajuda', label: 'Ajuda', icon: CircleHelp },
];

/** Marca do painel: identidade autorizada da instituição, independente do portal (RN-17). */
function Brand({ className, truncate = false }: { className?: string; truncate?: boolean }) {
  const identity = useInstitutionIdentity();
  const data = identity.data;
  const logoUrl = useLogoUrl('staff', Boolean(data?.has_logo), data?.logo_updated_at);
  return (
    <span className={cn('flex min-w-0 items-center gap-2 font-semibold text-brand-800', className)}>
      {logoUrl ? (
        <img src={logoUrl} alt="" className="size-7 shrink-0 rounded object-contain" />
      ) : (
        <ProductLogo className="aspect-[1055/927] h-6" />
      )}
      {/* B-42: no celular o nome ocupa até duas linhas antes de ser cortado. */}
      <span
        className={cn(truncate && 'min-w-0 line-clamp-2 text-sm leading-tight break-words')}
        title={truncate ? (data?.name ?? PRODUCT_NAME) : undefined}
      >
        {data?.name ?? PRODUCT_NAME}
      </span>
    </span>
  );
}

/**
 * Assinatura do aplicativo no rodapé do menu, para todos os perfis (06 §6). Sempre nas cores do
 * CampusPet, e não nas da instituição (B-46).
 */
function ProductSignature({ className, onNavigate }: { className?: string; onNavigate?: () => void }) {
  return (
    <NavLink
      to="/app/sobre"
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'product-brand flex min-h-11 items-center gap-2 rounded-md px-3 text-sm text-slate-600 hover:bg-slate-100',
          isActive && 'bg-brand-100 text-brand-800',
          className,
        )
      }
    >
      <ProductLogo className="aspect-[1055/927] h-5 text-brand-800" />
      <span className="font-semibold text-brand-800">{PRODUCT_NAME}</span>
      <span className="ml-auto text-xs">Sobre</span>
    </NavLink>
  );
}

export function AppLayout() {
  const { signOut } = useAuth();
  const { data: profile } = useProfile();
  // O fuso institucional precisa estar aplicado antes de qualquer tela inicializar datas (RN-12).
  const identity = useInstitutionIdentity();
  const [menuOpen, setMenuOpen] = useState(false);
  const { installPrompt } = usePwaState();
  const [themePref, setThemePref] = usePanelTheme();
  // A Visão geral usa a largura disponível (duas colunas); as demais telas mantêm a leitura estreita.
  const wide = useMatch('/app') !== null;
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
      {/* Só quando o navegador oferece a instalação (06 UC-06), sem simular suporte universal. */}
      {installPrompt && !isStandalone() && (
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            void promptInstall();
          }}
          className="mt-4 flex min-h-11 w-full items-center gap-3 rounded-md border border-slate-200 px-3 text-sm font-medium text-slate-700 hover:bg-slate-100"
        >
          <Download className="size-4" aria-hidden="true" />
          Instalar aplicativo
        </button>
      )}
    </nav>
  );

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[16rem_1fr]">
      <SkipLink />
      {/* Menu fixo na altura da tela, para a assinatura do aplicativo ficar sempre visível embaixo. */}
      <aside className="hidden border-r border-slate-200 bg-surface p-4 md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:overflow-y-auto">
        <Brand className="mb-6 px-2" />
        {nav}
        <ProductSignature className="mt-auto" />
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-surface px-4 py-2">
          {/* Telas estreitas ou fonte ampliada: nome da instituição e perfil encolhem com reticências e o
              botão Sair vira ícone, para a barra nunca alargar a página. */}
          <div className="flex min-w-0 flex-1 items-center gap-2 md:hidden">
            <Button
              variant="ghost"
              aria-expanded={menuOpen}
              aria-controls="mobile-nav"
              onClick={() => setMenuOpen((v) => !v)}
            >
              {menuOpen ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
              <span className="sr-only">{menuOpen ? 'Fechar menu' : 'Abrir menu'}</span>
            </Button>
            <Brand truncate />
          </div>
          {/* B-42: no celular, o usuário vira um botão com as iniciais (nome, papel e Sair ficam no
              painel que ele abre), e o nome da instituição ganha o espaço da barra. */}
          {/* B-47: no celular o tema fica no painel da conta; no computador, no mesmo bloco do Sair. */}
          {profile && (
            <UserMenu
              name={profile.displayName}
              role={ROLE_LABEL[profile.role]}
              onSignOut={signOut}
              theme={<ThemeOptions value={themePref} onChange={setThemePref} />}
            />
          )}
          <div className="ml-auto hidden min-w-0 shrink-0 items-center gap-3 md:flex">
            {profile && (
              <p className="min-w-0 text-right text-sm leading-tight">
                <span className="block truncate font-medium">{profile.displayName}</span>
                <span className="block truncate text-slate-600">{ROLE_LABEL[profile.role]}</span>
              </p>
            )}
            <div className="flex shrink-0 items-stretch rounded-md border border-slate-300 bg-surface">
              <ThemeSwitch value={themePref} onChange={setThemePref} className="rounded-r-none px-3" />
              <span className="my-2 w-px bg-slate-300" aria-hidden="true" />
              <Button variant="ghost" className="rounded-l-none text-slate-900" onClick={() => void signOut()}>
                <LogOut className="size-4" aria-hidden="true" />
                Sair
              </Button>
            </div>
          </div>
        </header>
        {menuOpen && (
          <div id="mobile-nav" className="border-b border-slate-200 bg-surface p-3 md:hidden">
            {nav}
            <ProductSignature className="mt-3 border-t border-slate-200 pt-3" onNavigate={() => setMenuOpen(false)} />
          </div>
        )}
        <main
          id="conteudo"
          tabIndex={-1}
          className={cn('mx-auto w-full flex-1 p-4 outline-none md:p-8', wide ? 'max-w-7xl' : 'max-w-5xl')}
        >
          {/* Só a primeira carga bloqueia: falha de revalidação mantém a tela (e o formulário) montada. */}
          {identity.data !== undefined ? (
            <Outlet />
          ) : identity.isError ? (
            <Alert tone="error">
              Não foi possível carregar a configuração da instituição.{' '}
              <Button variant="link" className="h-auto p-0" onClick={() => void identity.refetch()}>
                Tentar novamente
              </Button>
            </Alert>
          ) : (
            <Spinner />
          )}
        </main>
      </div>
    </div>
  );
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase() || '?';
}

/** Conta do usuário no celular: botão com as iniciais que mostra nome, papel e Sair. */
function UserMenu({
  name,
  role,
  onSignOut,
  theme,
}: {
  name: string;
  role: string;
  onSignOut: () => Promise<void>;
  theme: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        toggle.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative shrink-0 md:hidden">
      <button
        ref={toggle}
        type="button"
        aria-expanded={open}
        aria-controls={open ? 'conta-usuario' : undefined}
        onClick={() => setOpen((v) => !v)}
        className="flex size-11 items-center justify-center rounded-full border border-slate-400 bg-surface text-sm font-semibold text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
      >
        {/* Nome acessível pelo conteúdo (sem aria-label), para não divergir do texto visível. */}
        <span aria-hidden="true">{initials(name)}</span>
        <span className="sr-only">
          Conta: {name}, {role}
        </span>
      </button>
      {/* Só existe aberto: fechado, nome e papel não ficam duplicados na página. */}
      {open && (
        <div
          id="conta-usuario"
          className="absolute right-0 z-30 mt-2 w-64 rounded-lg border border-slate-200 bg-surface p-4 shadow-lg"
        >
          <p className="font-medium break-words">{name}</p>
          <p className="text-sm text-slate-600">{role}</p>
          <div className="mt-3">{theme}</div>
          <Button variant="outline" className="mt-3 w-full" onClick={() => void onSignOut()}>
            <LogOut className="size-4" aria-hidden="true" />
            Sair
          </Button>
        </div>
      )}
    </div>
  );
}
