import { useEffect, useRef, useState } from 'react';
import { Alert, Card, Spinner } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/form';
import { toAppError } from '@/lib/errors';
import { ImagePrepError, prepareImage } from '@/lib/image-resize';
import { downloadPhoto, useAnimalPhotos, useUploadPhoto } from './api';
import { formatDateTime } from './labels';

const PREP_MESSAGES: Record<ImagePrepError['code'], string> = {
  unsupported_type: 'Envie uma imagem JPEG ou PNG.',
  input_too_large: 'O arquivo original excede 20 MB.',
  decode_failed: 'Não foi possível ler a imagem.',
  output_too_large: 'A imagem continua acima de 5 MB após o redimensionamento.',
};

type Feedback = { tone: 'success' | 'error'; text: string } | null;

export function PhotosTab({ animalId, archived }: { animalId: string; archived: boolean }) {
  const photos = useAnimalPhotos(animalId);
  const upload = useUploadPhoto(animalId);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="space-y-4">
      {!archived && (
        <Card className="space-y-3">
          <Field
            label="Adicionar fotografia interna"
            hint="JPEG ou PNG. A imagem é reduzida e os metadados (como localização) são removidos antes do envio. Fotos internas não são publicadas."
          >
            {(p) => (
              <Input
                {...p}
                ref={inputRef}
                type="file"
                accept="image/jpeg,image/png"
                disabled={upload.isPending}
                className="py-2"
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  setFeedback(null);
                  try {
                    const prepared = await prepareImage(file);
                    await upload.mutateAsync(prepared);
                    setFeedback({ tone: 'success', text: 'Foto adicionada.' });
                  } catch (err) {
                    setFeedback({
                      tone: 'error',
                      text: err instanceof ImagePrepError ? PREP_MESSAGES[err.code] : toAppError(err).message,
                    });
                  } finally {
                    if (inputRef.current) inputRef.current.value = '';
                  }
                }}
              />
            )}
          </Field>
          {upload.isPending && <Spinner label="Enviando foto…" />}
        </Card>
      )}
      {feedback && <Alert tone={feedback.tone}>{feedback.text}</Alert>}

      {photos.isPending ? (
        <Spinner label="Carregando fotos…" />
      ) : photos.isError ? (
        <Alert tone="error">{toAppError(photos.error).message}</Alert>
      ) : photos.data.length === 0 ? (
        <Card>Nenhuma foto cadastrada.</Card>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label="Fotos internas">
          {photos.data.map((photo) => (
            <li key={photo.id} className="space-y-1">
              <PrivatePhoto photoId={photo.id} alt={`Foto enviada por ${photo.author_name}`} />
              <p className="text-xs text-slate-600">
                {photo.author_name} · {formatDateTime(photo.created_at)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Baixa o arquivo pelo proxy autenticado e exibe por object URL temporária, revogada ao desmontar.
 * Sem URL assinada reutilizável e sem cache persistente (05 §6).
 */
export function PrivatePhoto({ photoId, alt }: { photoId: string; alt: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let url: string | null = null;
    downloadPhoto(photoId, controller.signal)
      .then((blob) => {
        url = URL.createObjectURL(blob);
        setSrc(url);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [photoId]);

  if (failed) {
    return (
      <div className="flex aspect-square items-center justify-center rounded-md bg-slate-100 p-2 text-center text-xs text-slate-600">
        Foto indisponível
      </div>
    );
  }
  if (!src)
    return (
      <div className="aspect-square animate-pulse rounded-md bg-slate-100" role="img" aria-label="Carregando foto" />
    );
  return <img src={src} alt={alt} className="aspect-square w-full rounded-md object-cover" />;
}
