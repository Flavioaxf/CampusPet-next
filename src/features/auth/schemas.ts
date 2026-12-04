import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().trim().min(1, 'Informe o e-mail.').email('Informe um e-mail válido.'),
  password: z.string().min(1, 'Informe a senha.'),
});

export const emailSchema = z.object({
  email: z.string().trim().min(1, 'Informe o e-mail.').email('Informe um e-mail válido.'),
});

/** Alinhado à configuração do Auth: mínimo de 10 caracteres com letras e dígitos. */
export const newPasswordSchema = z
  .object({
    password: z
      .string()
      .min(10, 'A senha deve ter pelo menos 10 caracteres.')
      .max(72, 'A senha deve ter no máximo 72 caracteres.')
      .regex(/[A-Za-z]/, 'A senha deve conter letras.')
      .regex(/\d/, 'A senha deve conter números.'),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'As senhas não coincidem.' });

export type LoginInput = z.infer<typeof loginSchema>;
export type EmailInput = z.infer<typeof emailSchema>;
export type NewPasswordInput = z.infer<typeof newPasswordSchema>;
