import { useEffect, useId, useRef, type ReactNode } from 'react';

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
      className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-lg border border-slate-200 p-0 shadow-xl backdrop:bg-slate-900/50"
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
