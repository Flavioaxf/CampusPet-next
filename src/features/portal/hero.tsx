import { useState, type ReactNode } from 'react';
import { ArrowDown, ArrowRight, Heart, PawPrint } from 'lucide-react';
import { Link } from 'react-router';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { PortalModel } from './api';

/** Foto da capa já resolvida (link público de 300 s no portal; arquivo local na prévia). */
export type HeroCover = { url: string; name: string; to: string };

export type HeroProps = {
  name: string;
  showcase: boolean;
  donations: boolean;
  model: PortalModel;
  headline: string | null;
  /** Enquadramento vertical da foto (0 = topo, 100 = base). */
  focusY: number;
  /** `null`: sem foto (capa sem foto, modelo Compacto, nenhuma foto pública ou foto que falhou). */
  cover: HeroCover | null;
  /** Avisa que a foto não carregou: quem chama troca pela capa sem foto. */
  onCoverFailed?: () => void;
};

const PILL = 'rounded-full motion-safe:transition-transform motion-safe:active:scale-[0.98]';

/**
 * Capa do portal nos três modelos (B-23). Usa consultas de contêiner (`@container`), e não a largura
 * da janela, para que a prévia no painel mostre exatamente o celular e o computador. Fontes, cores
 * e componentes seguem padronizados; o gestor só escolhe modelo, frase, foto e enquadramento.
 * Sem frase, o título é o nome da instituição; com frase, o nome vira o rótulo acima dela.
 */
export function PortalHero(props: HeroProps) {
  return (
    <section aria-labelledby="portal-title" className="@container">
      {props.model === 'photo' ? (
        <PhotoHero {...props} />
      ) : props.model === 'compact' ? (
        <CompactHero {...props} />
      ) : (
        <ClassicHero {...props} />
      )}
    </section>
  );
}

function kicker({ name, headline, showcase }: HeroProps) {
  return headline ? name : showcase ? 'Adoção responsável' : 'Bem-vindo';
}

function tagline({ showcase, donations }: HeroProps) {
  return showcase
    ? 'Conheça os animais que aguardam um lar e saiba como fazer parte da vida deles.'
    : donations
      ? 'Saiba como apoiar o cuidado com os animais.'
      : 'Cuidado e acolhimento para os animais.';
}

function Actions({ showcase, donations, light }: { showcase: boolean; donations: boolean; light?: boolean }) {
  if (!showcase && !donations) return null;
  return (
    <div className="flex flex-wrap items-center gap-4">
      {showcase && (
        <Link
          to={{ hash: 'animais' }}
          className={cn(
            buttonVariants(),
            PILL,
            'px-6',
            light && 'bg-surface text-brand-800 hover:bg-brand-50 focus-visible:outline-white',
          )}
        >
          Conheça os animais
          <ArrowDown className="size-4" aria-hidden="true" />
        </Link>
      )}
      {donations && (
        <Link
          to={{ hash: 'ajudar' }}
          className={cn(
            'min-h-11 content-center font-semibold underline underline-offset-4',
            light ? 'text-white' : 'text-slate-900',
          )}
        >
          Quero ajudar
        </Link>
      )}
    </div>
  );
}

function Title({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h1 id="portal-title" className={cn('font-serif leading-[1.02] tracking-tight text-balance', className)}>
      {children}
    </h1>
  );
}

function Kicker({ children, light }: { children: ReactNode; light?: boolean }) {
  return (
    <p className={cn('text-xs font-bold uppercase tracking-[0.2em]', light ? 'text-white/90' : 'text-brand-700')}>
      {children}
    </p>
  );
}

/** Foto que falha (link expirado, rede) some; um link renovado tenta de novo. */
function useCoverImage(cover: HeroCover | null, onCoverFailed?: () => void) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const shown = cover && failedUrl !== cover.url ? cover : null;
  const fail = () => {
    if (!cover) return;
    setFailedUrl(cover.url);
    onCoverFailed?.();
  };
  return { shown, fail };
}

function CoverImage({
  cover,
  focusY,
  className,
  onError,
}: {
  cover: HeroCover;
  focusY: number;
  className?: string;
  onError: () => void;
}) {
  return (
    <img
      src={cover.url}
      alt={`Foto de ${cover.name}`}
      referrerPolicy="no-referrer"
      className={cn('object-cover', className)}
      style={{ objectPosition: `50% ${focusY}%` }}
      onError={onError}
    />
  );
}

/** Clássico: texto à esquerda e foto em moldura arqueada (ou bloco ilustrado) à direita. */
function ClassicHero(props: HeroProps) {
  const { shown, fail } = useCoverImage(props.cover, props.onCoverFailed);
  return (
    <div className="mx-auto max-w-6xl px-4">
      <div className="grid items-center gap-10 py-10 @2xl:py-16 @5xl:grid-cols-2 @5xl:py-20">
        <div className="space-y-6 motion-safe:animate-fade-up">
          <Kicker>{kicker(props)}</Kicker>
          <Title className="text-5xl text-slate-900 @2xl:text-6xl @5xl:text-7xl">{props.headline ?? props.name}</Title>
          <p className="max-w-md text-lg text-slate-700 @2xl:text-xl">{tagline(props)}</p>
          <Actions showcase={props.showcase} donations={props.donations} />
        </div>
        {shown ? (
          <div className="relative motion-safe:animate-fade-up">
            <CoverImage
              cover={shown}
              focusY={props.focusY}
              onError={fail}
              className="aspect-[5/4] w-full rounded-b-3xl rounded-t-[42%] shadow-xl"
            />
            <Link
              to={shown.to}
              className="absolute -bottom-4 left-4 flex max-w-[85%] items-center gap-2 rounded-2xl bg-surface px-4 py-3 shadow-lg ring-1 ring-slate-200 hover:ring-brand-600 @sm:left-6"
            >
              <Heart className="size-5 shrink-0 text-brand-700" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block text-xs text-slate-600">Procurando um lar</span>
                <span className="block truncate font-serif text-lg text-slate-900">Conhecer {shown.name}</span>
              </span>
            </Link>
          </div>
        ) : (
          <div
            aria-hidden="true"
            className="flex aspect-[5/4] w-full flex-col justify-center gap-4 rounded-b-3xl rounded-t-[42%] bg-wash p-10 font-serif text-3xl text-slate-900 motion-safe:animate-fade-up @2xl:text-4xl"
          >
            <PawPrint className="size-10 text-brand-700" />
            <span>
              Acolher.
              <br />
              Cuidar.
              <br />
              Encontrar um lar.
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Foto em destaque: a foto ocupa a faixa toda, com véu escuro para o texto branco (contraste
 * garantido pelo véu, não pela foto). Sem foto, a faixa usa a cor da marca, escura.
 */
function PhotoHero(props: HeroProps) {
  const { shown, fail } = useCoverImage(props.cover, props.onCoverFailed);
  return (
    <div className={cn('relative isolate overflow-hidden text-white', shown ? 'bg-slate-950' : 'bg-brand-900')}>
      {shown && (
        <>
          <CoverImage cover={shown} focusY={props.focusY} onError={fail} className="absolute inset-0 -z-10 size-full" />
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-10 bg-gradient-to-b from-slate-950/30 via-slate-950/75 to-slate-950/95 @3xl:bg-gradient-to-r @3xl:from-slate-950/95 @3xl:via-slate-950/80 @3xl:to-slate-950/10"
          />
        </>
      )}
      <div
        className={cn(
          'mx-auto flex max-w-6xl flex-col justify-end px-4 pb-12 @3xl:min-h-[34rem] @3xl:justify-center @3xl:pb-20',
          shown ? 'min-h-[30rem] pt-48 @3xl:pt-20' : 'pt-14 @3xl:pt-20',
        )}
      >
        <div className="max-w-xl space-y-6 motion-safe:animate-fade-up">
          <Kicker light>{kicker(props)}</Kicker>
          <Title className="text-5xl text-white @2xl:text-6xl @5xl:text-7xl">{props.headline ?? props.name}</Title>
          <p className="max-w-md text-lg text-white/90 @2xl:text-xl">{tagline(props)}</p>
          <Actions showcase={props.showcase} donations={props.donations} light />
          {shown && (
            <Link
              to={shown.to}
              className="inline-flex min-h-11 items-center gap-2 font-semibold text-white underline underline-offset-4"
            >
              <Heart className="size-4" aria-hidden="true" />
              Conhecer {shown.name}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

/** Compacto: só título e chamadas, sem foto de capa; os animais aparecem logo em seguida. */
function CompactHero(props: HeroProps) {
  return (
    <div className="mx-auto max-w-6xl px-4">
      <div className="space-y-4 py-8 motion-safe:animate-fade-up @2xl:py-12">
        <Kicker>{kicker(props)}</Kicker>
        <Title className="text-4xl text-slate-900 @2xl:text-5xl">{props.headline ?? props.name}</Title>
        <Actions showcase={props.showcase} donations={props.donations} />
      </div>
    </div>
  );
}
