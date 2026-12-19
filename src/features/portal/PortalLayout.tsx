import { useEffect, useState } from 'react';
import { Heart, Menu, PawPrint, X } from 'lucide-react';
import { Link, Outlet, useLocation, useNavigationType } from 'react-router';
import { Button, buttonVariants } from '@/components/ui/button';
import { Spinner } from '@/components/ui/feedback';
import { useAuth } from '@/features/auth/AuthProvider';
import { useLogoUrl } from '@/features/settings/api';
import { applyBrandTheme } from '@/lib/institution';
import { SkipLink } from '@/components/layout/SkipLink';
import { PRODUCT_NAME, ProductLogo } from '@/lib/product';
import { cn } from '@/lib/utils';
import { formatPhone } from '@/lib/phone';
import { usePortalConfig } from './api';
import { PORTAL_SECTIONS, PortalContext, type EnabledConfig } from './context';

/**
 * Entrada neutra: portal desligado não divulga dados da organização (06 §3). Usa a identidade do
 * CampusPet, com as cores fixas do produto (B-46).
 */
export function NeutralEntry() {
  return (
    <main className="product-brand flex min-h-dvh flex-col items-center justify-center gap-6 px-4 text-center">
      <ProductLogo className="aspect-[1055/927] h-14 text-brand-800" />
      <h1 className="text-2xl font-semibold text-brand-800">{PRODUCT_NAME}</h1>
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

export function PortalLayout() {
  // Com sessão salva, a leitura inicial dela limpa o cache de consultas (AuthProvider); uma consulta
  // pública iniciada antes disso seria cancelada e não refeita, deixando o portal carregando para
  // sempre. Como na área da equipe (RequireAuth), o portal só monta depois dessa leitura.
  const { initialized } = useAuth();
  if (!initialized) return <Spinner />;
  return <PortalRoot />;
}

function PortalRoot() {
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
  const { pathname, hash, key } = useLocation();
  // O menu do celular fecha a cada mudança de endereço (link, voltar ou avançar): ao ver uma
  // localização nova, o estado é ajustado ainda na renderização, sem reabrir por histórico.
  const [menu, setMenu] = useState({ open: false, key });
  if (menu.key !== key) setMenu({ open: false, key });
  const menuOpen = menu.open && menu.key === key;
  const setMenuOpen = (open: boolean) => setMenu({ open, key });
  const navigationType = useNavigationType();
  // Nova página sem âncora começa do topo (a página inicial é longa e os cards levam à ficha);
  // com âncora, quem rola é a própria página inicial; voltar/avançar fica com o navegador.
  useEffect(() => {
    if (!hash && navigationType !== 'POP') window.scrollTo({ top: 0 });
  }, [pathname, hash, navigationType]);
  const logoUrl = useLogoUrl('public', config.has_logo, config.logo_updated_at);
  const items = PORTAL_SECTIONS.filter((item) => item.show(config.sections));
  const close = () => setMenuOpen(false);
  // Esc fecha o menu do celular e devolve o foco ao botão que o abriu.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setMenu((m) => ({ ...m, open: false }));
      document.querySelector<HTMLElement>('[aria-controls="portal-mobile-nav"]')?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);
  const adopt = config.sections.showcase && (
    <Link
      to="/adocao"
      onClick={close}
      className={cn(
        buttonVariants(),
        'whitespace-nowrap rounded-full px-5 motion-safe:transition-transform motion-safe:active:scale-[0.98]',
      )}
    >
      <Heart className="size-4" aria-hidden="true" />
      Quero adotar
    </Link>
  );
  const sectionLinks = items.map((item) => (
    <li key={item.id}>
      <Link
        to={{ pathname: '/', hash: item.id }}
        onClick={close}
        className="flex min-h-11 items-center whitespace-nowrap rounded-full px-3 text-[0.95rem] font-semibold text-slate-800 hover:bg-wash hover:text-brand-800"
      >
        {item.label}
      </Link>
    </li>
  ));
  const staff = (
    <Link
      to="/login"
      onClick={close}
      className="flex min-h-11 items-center whitespace-nowrap px-3 text-sm text-slate-700 underline underline-offset-4"
    >
      Acesso da equipe
    </Link>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-canvas/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <Link
            to="/"
            className="flex min-h-11 min-w-0 items-center gap-2 font-serif text-lg leading-tight text-brand-800 sm:text-xl"
          >
            {logoUrl ? (
              <img src={logoUrl} alt="" className="size-9 shrink-0 rounded object-contain" />
            ) : (
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-solid text-white">
                <PawPrint className="size-5" aria-hidden="true" />
              </span>
            )}
            <span className="line-clamp-2">{config.name}</span>
          </Link>
          {/* O menu completo só aparece com espaço para não quebrar linhas; antes disso, botão ☰. */}
          <div className="hidden shrink-0 items-center gap-2 xl:flex">
            <nav aria-label="Navegação do portal">
              <ul className="flex items-center gap-1">{sectionLinks}</ul>
            </nav>
            {staff}
            {adopt}
          </div>
          <Button
            variant="ghost"
            className="xl:hidden"
            aria-expanded={menuOpen}
            aria-controls="portal-mobile-nav"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
            <span className="sr-only">{menuOpen ? 'Fechar menu' : 'Abrir menu'}</span>
          </Button>
        </div>
        {menuOpen && (
          <div
            id="portal-mobile-nav"
            className="max-h-[calc(100dvh-4.5rem)] overflow-y-auto overscroll-contain border-t border-slate-200 p-3 motion-safe:animate-menu-in xl:hidden"
          >
            <nav aria-label="Navegação do portal">
              <ul className="flex flex-col gap-1">{sectionLinks}</ul>
            </nav>
            {staff}
            {adopt && <div className="pt-2">{adopt}</div>}
          </div>
        )}
      </header>
      {/* A página inicial ocupa a largura toda (faixas de seção); as demais páginas usam a coluna central. */}
      <main
        id="conteudo"
        tabIndex={-1}
        data-title-suffix={config.name}
        className={cn(
          'outline-none',
          pathname === '/' ? 'w-full flex-1' : 'mx-auto w-full max-w-6xl flex-1 p-4 md:p-8',
        )}
      >
        <Outlet />
      </main>
      <PortalFooter config={config} items={items} />
    </div>
  );
}

/** Rodapé: só o que a instituição publicou (seções ligadas e contatos da seção institucional). */
function PortalFooter({
  config,
  items,
}: {
  config: EnabledConfig;
  items: ReadonlyArray<(typeof PORTAL_SECTIONS)[number]>;
}) {
  const contacts = config.sections.institution ? (config.contacts ?? {}) : {};
  const social = config.sections.institution ? (config.social_links ?? []) : [];
  const hasContacts = Boolean(contacts.email || contacts.phone) || social.length > 0;
  return (
    <footer className="bg-brand-900 text-white">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 md:grid-cols-3">
        <div className="space-y-2">
          <p className="font-serif text-2xl">{config.name}</p>
          {config.sections.showcase && <p className="text-white/85">Adoção responsável e cuidado com os animais.</p>}
        </div>
        {items.length > 0 && (
          <nav aria-label="Seções do portal">
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-white/80">Navegue</p>
            <ul className="space-y-1">
              {items.map((item) => (
                <li key={item.id}>
                  <Link
                    to={{ pathname: '/', hash: item.id }}
                    className="inline-flex min-h-9 items-center hover:underline"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
        {hasContacts && (
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-white/80">Contato</p>
            <ul className="space-y-1">
              {contacts.email && (
                <li>
                  <a
                    href={`mailto:${contacts.email}`}
                    className="inline-flex min-h-9 items-center underline underline-offset-4"
                  >
                    {contacts.email}
                  </a>
                </li>
              )}
              {contacts.phone && <li className="min-h-9 content-center">{formatPhone(contacts.phone)}</li>}
              {social.map((l) => (
                <li key={l.url}>
                  <a
                    href={l.url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="inline-flex min-h-9 items-center underline underline-offset-4"
                  >
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div className="border-t border-white/15">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-sm text-white/85">
          <span>{config.name}</span>
          {/* Menção ao sistema, sempre nas cores do CampusPet, num selo claro que mantém o contraste
              sobre qualquer cor da instituição (B-46). */}
          <span className="product-brand inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 text-xs font-semibold text-brand-800">
            <ProductLogo className="aspect-[1055/927] h-4" />
            Feito com {PRODUCT_NAME}
          </span>
          <Link to="/login" className="inline-flex min-h-9 items-center underline underline-offset-4">
            Acesso da equipe
          </Link>
        </div>
      </div>
    </footer>
  );
}
