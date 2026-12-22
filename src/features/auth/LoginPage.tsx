import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/form';
import { clearPendingInvite } from '@/lib/auth-callback';
import { supabase } from '@/lib/supabase';
import { useAuth } from './AuthProvider';
import { AuthLayout } from './AuthLayout';
import { loginSchema, type LoginInput } from './schemas';
import { consumeSessionNotice } from './session';

const NOTICES = {
  access_revoked: 'Sua conta não tem acesso ativo ou a sessão expirou. Entre novamente ou procure o gestor.',
  signed_out: 'Você saiu da sua conta.',
} as const;

export function LoginPage() {
  const { initialized, session } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [notice] = useState(() => consumeSessionNotice());
  const [error, setError] = useState<string | null>(null);
  const form = useForm<LoginInput>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } });

  const from = (location.state as { from?: string } | null)?.from;
  const target = from && from.startsWith('/app') ? from : '/app';

  if (initialized && session) return <Navigate to={target} replace />;

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: values.email,
      password: values.password,
    });
    if (signInError) {
      // Mensagem genérica: não revela se o e-mail existe (RF-01).
      setError(
        signInError.status === 429
          ? 'Muitas tentativas. Aguarde alguns minutos e tente novamente.'
          : 'E-mail ou senha inválidos.',
      );
      return;
    }
    // Entrou com senha: se havia convite sem senha neste navegador, ele já foi resolvido em outro lugar.
    clearPendingInvite();
    navigate(target, { replace: true });
  });

  const errors = form.formState.errors;
  return (
    <AuthLayout title="Entrar">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {notice && <Alert tone={notice === 'signed_out' ? 'info' : 'error'}>{NOTICES[notice]}</Alert>}
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="E-mail" required error={errors.email?.message}>
          {(p) => <Input {...p} type="email" autoComplete="username" {...form.register('email')} />}
        </Field>
        <Field label="Senha" required error={errors.password?.message}>
          {(p) => <Input {...p} type="password" autoComplete="current-password" {...form.register('password')} />}
        </Field>
        <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? 'Entrando…' : 'Entrar'}
        </Button>
        <p className="text-center text-sm">
          <Link to="/recuperar-senha" className="text-brand-700 underline underline-offset-4">
            Esqueci minha senha
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
