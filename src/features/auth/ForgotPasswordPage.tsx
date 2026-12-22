import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/form';
import { supabase } from '@/lib/supabase';
import { AuthLayout } from './AuthLayout';
import { isTechnicalFailure } from './auth-errors';
import { emailSchema, type EmailInput } from './schemas';

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<EmailInput>({ resolver: zodResolver(emailSchema), defaultValues: { email: '' } });

  const onSubmit = form.handleSubmit(async ({ email }) => {
    setError(null);
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/redefinir-senha`,
    });
    // A resposta é a mesma para e-mails existentes ou não (RF-01). Só são informados o limite de envio
    // e a falha técnica (rede, chave recusada, servidor), que o Auth devolve igual para qualquer e-mail;
    // os demais erros continuam com a mensagem genérica para não revelar contas.
    if (resetError?.status === 429) {
      setError(
        'Muitas solicitações. Aguarde até uma hora, confira o e-mail digitado e peça uma vez só. Pedidos para um e-mail errado também contam.',
      );
      return;
    }
    if (resetError && isTechnicalFailure(resetError.status)) {
      setError('Não foi possível enviar o pedido agora. Verifique sua conexão e tente novamente.');
      return;
    }
    setSent(true);
  });

  return (
    <AuthLayout title="Recuperar senha">
      {sent ? (
        <div className="space-y-4">
          <Alert tone="success">
            Se o e-mail estiver cadastrado, você receberá uma mensagem com instruções para redefinir a senha.
          </Alert>
          <Link to="/login" className="text-sm text-brand-700 underline underline-offset-4">
            Voltar para o login
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {error && <Alert tone="error">{error}</Alert>}
          <Field label="E-mail" required error={form.formState.errors.email?.message}>
            {(p) => <Input {...p} type="email" autoComplete="email" {...form.register('email')} />}
          </Field>
          <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
            Enviar instruções
          </Button>
          <p className="text-center text-sm">
            <Link to="/login" className="text-brand-700 underline underline-offset-4">
              Voltar para o login
            </Link>
          </p>
        </form>
      )}
    </AuthLayout>
  );
}
