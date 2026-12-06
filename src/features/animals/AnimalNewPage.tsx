import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Alert, Card } from '@/components/ui/feedback';
import { toAppError } from '@/lib/errors';
import { AnimalForm, EMPTY_ANIMAL } from './AnimalForm';
import { useCreateAnimal } from './api';

export function AnimalNewPage() {
  const navigate = useNavigate();
  const create = useCreateAnimal();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <div>
        <Link to="/app/animais" className="text-sm text-brand-700 underline underline-offset-4">
          Voltar para animais
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">Cadastrar animal</h1>
        <p className="text-sm text-slate-600">
          Apenas nome (ou identificação provisória) e espécie são obrigatórios. O cadastro interno não publica o animal.
        </p>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      <Card>
        <AnimalForm
          defaultValues={EMPTY_ANIMAL}
          submitLabel="Cadastrar"
          secondaryLabel="Cadastrar e adicionar fotos"
          onCancel={() => navigate('/app/animais')}
          onSubmit={async (values, withPhotos) => {
            setError(null);
            try {
              const id = await create.mutateAsync(values);
              navigate(`/app/animais/${id}`, {
                replace: true,
                state: { created: true, tab: withPhotos ? 'fotos' : undefined },
              });
            } catch (err) {
              setError(toAppError(err).message);
            }
          }}
        />
      </Card>
    </div>
  );
}
