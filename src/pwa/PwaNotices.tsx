import { RefreshCw, WifiOff } from 'lucide-react';
import { applyUpdate, useOnline, usePwaState } from './pwa-state';

/**
 * Avisos globais da PWA, no topo de todas as telas (painel, portal e login).
 *   * "Sem conexão" (05 §8, 06 UC-06): aparece enquanto o aparelho está sem rede e some sozinho
 *     quando ela volta. Dados já exibidos continuam na tela; nada é enviado nem guardado para depois.
 *   * "Nova versão disponível": a atualização só acontece quando a pessoa escolhe.
 */
export function PwaNotices() {
  const online = useOnline();
  const { updateReady } = usePwaState();
  return (
    <div className="sticky top-0 z-50">
      <div role="status" aria-live="polite">
        {!online && (
          <p className="flex items-start gap-2 bg-slate-900 px-4 py-2 text-sm text-white">
            <WifiOff className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              <strong className="font-semibold">Sem conexão.</strong> Você pode ler o que já está na tela, mas nada é
              enviado nem guardado para depois. O aviso some quando a conexão voltar.
            </span>
          </p>
        )}
      </div>
      {updateReady && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-brand-50 px-4 py-2 text-sm text-slate-900">
          <span>Nova versão disponível.</span>
          <button
            type="button"
            onClick={applyUpdate}
            className="inline-flex min-h-11 items-center gap-1 font-medium text-brand-800 underline underline-offset-2"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            Atualizar
          </button>
        </div>
      )}
    </div>
  );
}
