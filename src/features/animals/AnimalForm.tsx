import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import {
  AGE_PRECISION,
  AGE_PRECISION_LABEL,
  CARE_MODE,
  CARE_MODE_LABEL,
  HEALTH,
  HEALTH_LABEL,
  SEX,
  SEX_LABEL,
  SPECIES,
  SPECIES_LABEL,
} from './labels';
import { animalSchema, type AnimalFormInput, type AnimalFormOutput } from './schemas';

export const EMPTY_ANIMAL: AnimalFormInput = {
  name: '',
  species: 'unknown',
  sex: 'unknown',
  coat: '',
  estimatedBirthDate: '',
  agePrecision: '',
  intakeDate: '',
  careMode: 'unknown',
  healthCondition: 'unknown',
  locationNotes: '',
  internalNotes: '',
  reason: '',
};

type Props = {
  defaultValues: AnimalFormInput;
  submitLabel: string;
  showReason?: boolean;
  onSubmit: (values: AnimalFormOutput) => Promise<void>;
  onCancel?: () => void;
};

/**
 * Dados internos do animal. Não há campos de situação final, disponibilidade ou publicação:
 * esses estados só mudam por operações próprias (RN-04; 06 §4).
 */
export function AnimalForm({ defaultValues, submitLabel, showReason, onSubmit, onCancel }: Props) {
  const form = useForm<AnimalFormInput, unknown, AnimalFormOutput>({
    resolver: zodResolver(animalSchema),
    defaultValues,
  });
  const errors = form.formState.errors;
  const hasBirthDate = Boolean(useWatch({ control: form.control, name: 'estimatedBirthDate' }));

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="space-y-6">
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-base font-semibold">Identificação</legend>
        <Field label="Nome ou identificação provisória" required error={errors.name?.message}>
          {(p) => <Input {...p} autoComplete="off" {...form.register('name')} />}
        </Field>
        <Field label="Espécie" required error={errors.species?.message}>
          {(p) => (
            <Select {...p} {...form.register('species')}>
              {SPECIES.map((v) => (
                <option key={v} value={v}>
                  {SPECIES_LABEL[v]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Sexo" error={errors.sex?.message}>
          {(p) => (
            <Select {...p} {...form.register('sex')}>
              {SEX.map((v) => (
                <option key={v} value={v}>
                  {SEX_LABEL[v]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Pelagem" error={errors.coat?.message} hint="Opcional.">
          {(p) => <Input {...p} {...form.register('coat')} />}
        </Field>
        <Field
          label="Data de nascimento"
          error={errors.estimatedBirthDate?.message}
          hint="Deixe em branco se desconhecida; não é preciso inventar."
        >
          {(p) => <Input {...p} type="date" {...form.register('estimatedBirthDate')} />}
        </Field>
        <Field label="Precisão da data de nascimento" error={errors.agePrecision?.message}>
          {(p) => (
            <Select {...p} disabled={!hasBirthDate} {...form.register('agePrecision')}>
              <option value="">—</option>
              {AGE_PRECISION.map((v) => (
                <option key={v} value={v}>
                  {AGE_PRECISION_LABEL[v]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Data de entrada" error={errors.intakeDate?.message} hint="Opcional.">
          {(p) => <Input {...p} type="date" {...form.register('intakeDate')} />}
        </Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-base font-semibold">Acolhimento e saúde</legend>
        <Field label="Modalidade de acolhimento" error={errors.careMode?.message}>
          {(p) => (
            <Select {...p} {...form.register('careMode')}>
              {CARE_MODE.map((v) => (
                <option key={v} value={v}>
                  {CARE_MODE_LABEL[v]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field
          label="Condição de saúde"
          error={errors.healthCondition?.message}
          hint="Registro operacional da equipe, não diagnóstico. Condição grave impedirá a divulgação."
        >
          {(p) => (
            <Select {...p} {...form.register('healthCondition')}>
              {HEALTH.map((v) => (
                <option key={v} value={v}>
                  {HEALTH_LABEL[v]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div className="sm:col-span-2">
          <Field
            label="Localização descritiva"
            error={errors.locationNotes?.message}
            hint="Uso interno. Evite endereços completos; nunca é publicada."
          >
            {(p) => <Textarea {...p} rows={2} {...form.register('locationNotes')} />}
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Observações internas" error={errors.internalNotes?.message}>
            {(p) => <Textarea {...p} rows={3} {...form.register('internalNotes')} />}
          </Field>
        </div>
        {showReason && (
          <div className="sm:col-span-2">
            <Field
              label="Motivo da alteração de situação"
              error={errors.reason?.message}
              hint="Opcional; registrado no histórico quando a modalidade ou a condição de saúde mudam."
            >
              {(p) => <Input {...p} {...form.register('reason')} />}
            </Field>
          </div>
        )}
      </fieldset>

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={form.formState.isSubmitting}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
        )}
      </div>
    </form>
  );
}
