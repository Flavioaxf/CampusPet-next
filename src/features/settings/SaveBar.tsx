import { useRef } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type Feedback = { tone: 'success' | 'error'; text: string } | null;

/**
 * Classes para o formulário que contém a barra: um campo que recebe foco (teclado, erro de validação)
 * para acima da barra fixa em vez de ficar escondido sob ela.
 */
export const SAVE_BAR_SCROLL_MARGIN =
  '[&_input]:scroll-mb-40 [&_select]:scroll-mb-40 [&_textarea]:scroll-mb-40 [&_button]:scroll-mb-40';

/**
 * Barra de salvamento de uma aba de Configurações, sempre no fim do formulário, fora dos blocos. Com
 * alterações (ou com a resposta do último envio) fica presa à parte inferior da tela durante a
 * rolagem. Por ser `sticky` dentro do formulário, ocupa o próprio espaço no fim da página: não cobre o
 * último campo, e as mensagens ficam dentro dela. Salvar e descartar valem só para a aba da barra.
 */
export function SaveBar({
  dirty,
  saving,
  saveLabel,
  feedback,
  onDiscard,
}: {
  dirty: boolean;
  saving: boolean;
  saveLabel: string;
  feedback: Feedback;
  onDiscard: () => void;
}) {
  const actionsRef = useRef<HTMLDivElement>(null);
  const active = dirty || !!feedback || saving;
  // Erro sempre aparece; sucesso só até a próxima alteração.
  const message = saving
    ? { tone: 'info' as const, text: 'Salvando…' }
    : feedback?.tone === 'error'
      ? feedback
      : dirty
        ? { tone: 'info' as const, text: 'Alterações não salvas' }
        : feedback;
  return (
    <div
      className={cn(
        'bottom-0 z-20 pb-[env(safe-area-inset-bottom)]',
        active &&
          'sticky -mx-4 border-t border-slate-200 bg-white/95 px-4 shadow-[0_-4px_12px_-6px_rgb(15_23_42/0.25)] backdrop-blur md:mx-0 md:rounded-lg md:border md:px-5',
      )}
    >
      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 py-3">
        <p
          role="status"
          className={cn(
            'min-w-0 flex-1 basis-56 text-sm font-medium',
            message?.tone === 'error'
              ? 'text-red-800'
              : message?.tone === 'success'
                ? 'text-emerald-800'
                : 'text-slate-800',
          )}
        >
          {message?.text}
        </p>
        <div ref={actionsRef} className="flex flex-wrap items-center gap-2">
          {dirty && (
            <Button
              variant="outline"
              disabled={saving}
              onClick={() => {
                onDiscard();
                // O botão Descartar some; o foco vai para o botão de salvar, que continua na tela.
                actionsRef.current?.querySelector<HTMLButtonElement>('button[type="submit"]')?.focus();
              }}
            >
              Descartar
            </Button>
          )}
          <Button type="submit" disabled={saving}>
            {saving ? 'Salvando…' : saveLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
