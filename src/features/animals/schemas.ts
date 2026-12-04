// Validação no cliente para orientar o preenchimento; o backend valida tudo de novo.
import { z } from 'zod';
import { AGE_PRECISION, CARE_MODE, HEALTH, HEALTH_EVENT_TYPES, SEX, SPECIES, institutionToday } from './labels';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use no máximo ${max} caracteres.`)
    .transform((v) => (v === '' ? null : v));

const optionalPastDate = (message: string) =>
  z
    .string()
    .trim()
    .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Data inválida.')
    .refine((v) => v === '' || v <= institutionToday(), message)
    .transform((v) => (v === '' ? null : v));

export const animalSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Informe o nome ou uma identificação provisória.')
      .max(120, 'Use no máximo 120 caracteres.'),
    species: z.enum(SPECIES),
    sex: z.enum(SEX),
    coat: optionalText(120),
    estimatedBirthDate: optionalPastDate('A data de nascimento não pode ser futura.'),
    agePrecision: z.union([z.enum(AGE_PRECISION), z.literal('')]),
    intakeDate: optionalPastDate('A data de entrada não pode ser futura.'),
    careMode: z.enum(CARE_MODE),
    healthCondition: z.enum(HEALTH),
    locationNotes: optionalText(500),
    internalNotes: optionalText(2000),
    reason: optionalText(500),
  })
  .superRefine((v, ctx) => {
    if (v.estimatedBirthDate && !v.agePrecision) {
      ctx.addIssue({ code: 'custom', path: ['agePrecision'], message: 'Indique se a data é exata ou estimada.' });
    }
  });

export type AnimalFormInput = z.input<typeof animalSchema>;
export type AnimalFormOutput = z.output<typeof animalSchema>;

export const healthEventSchema = z
  .object({
    eventType: z.enum(HEALTH_EVENT_TYPES),
    occurredOn: optionalPastDate('A data do evento não pode ser futura.'),
    description: optionalText(2000),
    vaccineName: optionalText(120),
    productOrProcedure: optionalText(120),
    // Próxima dose/aplicação pode ser futura.
    nextOn: z
      .string()
      .trim()
      .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Data inválida.'),
    weightKg: z.string().trim(),
    performed: z.enum(['yes', 'no']),
    notes: optionalText(500),
    consultationReason: optionalText(500),
    professional: optionalText(120),
    endOn: optionalPastDate('A data de término não pode ser futura.'),
    reason: optionalText(500),
  })
  .superRefine((v, ctx) => {
    const need = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    if (v.eventType !== 'neutering' && !v.occurredOn) {
      need('occurredOn', v.eventType === 'treatment' ? 'Informe a data de início.' : 'Informe a data.');
    }
    if (v.eventType === 'vaccination' && !v.vaccineName) need('vaccineName', 'Informe a vacina.');
    if (v.eventType === 'deworming' && !v.productOrProcedure)
      need('productOrProcedure', 'Informe o produto ou procedimento.');
    if (v.eventType === 'weight') {
      const n = Number(v.weightKg.replace(',', '.'));
      if (!v.weightKg || !Number.isFinite(n) || n <= 0 || n > 999.999)
        need('weightKg', 'Informe um peso positivo em kg.');
    }
    if (v.eventType === 'consultation' && !v.consultationReason) need('consultationReason', 'Informe o motivo.');
    if (v.eventType === 'treatment' && !v.description) need('description', 'Descreva o tratamento.');
    if (v.eventType === 'treatment' && v.endOn && v.occurredOn && v.endOn < v.occurredOn) {
      need('endOn', 'O término não pode ser anterior ao início.');
    }
    const next = v.nextOn;
    if ((v.eventType === 'vaccination' || v.eventType === 'deworming') && next && v.occurredOn && next < v.occurredOn) {
      need('nextOn', 'A próxima data não pode ser anterior à aplicação.');
    }
  });

export type HealthEventFormInput = z.input<typeof healthEventSchema>;
export type HealthEventFormOutput = z.output<typeof healthEventSchema>;

/** Monta `details` apenas com os campos do tipo (o backend recusa chaves incompatíveis). */
export function healthDetails(v: HealthEventFormOutput): Record<string, unknown> {
  const next = v.nextOn || null;
  switch (v.eventType) {
    case 'vaccination':
      return { vaccine_name: v.vaccineName, ...(next ? { next_dose_on: next } : {}) };
    case 'deworming':
      return { product_or_procedure: v.productOrProcedure, ...(next ? { next_application_on: next } : {}) };
    case 'weight':
      return { weight_kg: Number(v.weightKg.replace(',', '.')) };
    case 'neutering':
      return { performed: v.performed === 'yes', ...(v.notes ? { notes: v.notes } : {}) };
    case 'consultation':
      return { reason: v.consultationReason, ...(v.professional ? { professional: v.professional } : {}) };
    case 'treatment':
      return v.endOn ? { end_on: v.endOn } : {};
  }
}
