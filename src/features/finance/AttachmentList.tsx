import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Alert, Spinner } from '@/components/ui/feedback';
import { toAppError } from '@/lib/errors';
import { downloadAttachment, useAttachments } from './api';

const TYPE_LABEL: Record<string, string> = {
  'application/pdf': 'PDF',
  'image/jpeg': 'Imagem JPEG',
  'image/png': 'Imagem PNG',
};

function formatSize(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * Comprovantes de um lançamento ou de uma pendência financeira. Só baixa (nunca exibe) pelo proxy
 * autenticado; o backend restringe ao gestor e ao autor original.
 */
export function AttachmentList({ entryId, approvalId }: { entryId?: string; approvalId?: string }) {
  const list = useAttachments({ entryId, approvalId });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  if (list.isPending) return <Spinner label="Carregando comprovantes…" />;
  if (list.isError) return <Alert tone="error">{toAppError(list.error).message}</Alert>;
  if (list.data.length === 0) return <p className="text-sm text-slate-600">Nenhum comprovante anexado.</p>;

  return (
    <div className="space-y-2">
      <ul className="space-y-2" aria-label="Comprovantes">
        {list.data.map((a, index) => (
          <li
            key={a.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-50 p-2 text-sm"
          >
            <span>
              Comprovante {index + 1} · {TYPE_LABEL[a.mime_type] ?? a.mime_type} · {formatSize(a.size_bytes)}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={busy !== null}
              aria-label={`Baixar comprovante ${index + 1}`}
              onClick={() => {
                setError(null);
                setBusy(a.id);
                downloadAttachment(a.id, a.mime_type)
                  .catch((err: unknown) => setError(toAppError(err).message))
                  .finally(() => setBusy(null));
              }}
            >
              {busy === a.id ? 'Baixando…' : 'Baixar'}
            </Button>
          </li>
        ))}
      </ul>
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}
