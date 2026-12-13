import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Alert, Card } from '@/components/ui/feedback';
import { BackLink, HelpToggle } from '@/components/ui/layout';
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
        <BackLink to="/app/animais">Voltar para animais</BackLink>
        <h1 className="mt-1 text-2xl font-semibold">Cadastrar animal</h1>
        <HelpToggle>
          <p>
            Só o nome (ou uma identificação provisória) e a espécie são obrigatórios. Cadastrar não publica o animal: a
            divulgação é feita depois, na aba Publicação da ficha.
          </p>
        </HelpToggle>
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
