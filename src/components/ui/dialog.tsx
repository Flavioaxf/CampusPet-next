import { useEffect, useId, useRef, type ReactNode } from 'react';

let lastFocusOutsideDialogs: HTMLElement | null = null;
if (typeof document !== 'undefined') {
  document.addEventListener(
    'focusin',
    (event) => {
      const target = event.target;
      if (target instanceof HTMLElement && !target.closest('dialog')) lastFocusOutsideDialogs = target;
    },
    true,
  );
}

type DialogProps = {
  open: boolean;
  title: string;
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
};

/** Diálogo modal nativo (`<dialog>`): foco preso, Esc fecha e retorno de foco pelo navegador. */
export function Dialog({ open, title, description, onClose, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // Devolve o foco a quem abriu o diálogo (WCAG 2.4.3). O navegador só faz isso no `close()`;
  // quando o diálogo some da tela junto com o componente, o foco cairia no início da página.
  // Declarado antes do efeito que chama `showModal()`, para guardar o foco antes de ele mudar.
  useEffect(() => {
    if (!open) return;
    // Se o foco já está dentro do diálogo (montagem repetida do React em modo estrito, ou um campo
    // focado ao abrir), quem abriu é o último elemento focado fora de diálogos.
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const opener = active && !active.closest('dialog') ? active : lastFocusOutsideDialogs;
    return () => {
      setTimeout(() => {
        const lost = !document.activeElement || document.activeElement === document.body;
        if (opener?.isConnected && lost) opener.focus();
      });
    };
  }, [open]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(event) => {
        // O evento `cancel` também é disparado, com propagação, por um campo de arquivo quando a
        // pessoa fecha o seletor sem escolher nada (HTML: input type=file). Só o cancelamento do
        // próprio diálogo (Esc) fecha o formulário; o do seletor não pode descartar o que foi
        // preenchido.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-lg border border-slate-200 bg-surface p-0 text-slate-900 shadow-xl backdrop:bg-[#0f172a]/50"
    >
      <div className="space-y-4 p-6">
        <h2 id={titleId} className="text-lg font-semibold text-slate-900">
          {title}
        </h2>
        {description && <div className="text-sm text-slate-700">{description}</div>}
        {children}
      </div>
    </dialog>
  );
}
