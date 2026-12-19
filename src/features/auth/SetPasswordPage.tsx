import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { Alert, Spinner } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/form';
import {
  authCallbackFor,
  consumeAuthCallback,
  isAuthCallbackConfirmed,
  pendingInviteUserId,
} from '@/lib/auth-callback';
import { supabase } from '@/lib/supabase';
import { useAuth } from './AuthProvider';
import { AuthLayout } from './AuthLayout';
import { newPasswordSchema, type NewPasswordInput } from './schemas';

/**
 * Definição de senha a partir do link de convite (`/convite`) ou de recuperação
 * (`/redefinir-senha`). A sessão temporária vem do link enviado pelo Supabase Auth; o formulário
 * só aparece se a sessão atual for exatamente a produzida por esse link (não uma sessão já aberta).
 * Exceção (B-53): no convite, quem saiu desta página sem criar a senha volta a ela com a mesma conta.
 */
export function SetPasswordPage({ mode }: { mode: 'invite' | 'reset' }) {
  const { initialized, session } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [callback] = useState(() => authCallbackFor(pathname, mode === 'invite' ? 'invite' : 'recovery'));
  const [error, setError] = useState<string | null>(null);
  const [validatedUserId, setValidatedUserId] = useState<string | null>(null);
  const form = useForm<NewPasswordInput>({
    resolver: zodResolver(newPasswordSchema),
    defaultValues: { password: '', confirm: '' },
  });
  const title = mode === 'invite' ? 'Ativar acesso' : 'Redefinir senha';

  if (!initialized) return <Spinner label="Validando link…" />;
  // Válido só se o SDK aceitou o retorno (evento confirmado) e instalou exatamente a sessão do link;
  // depois disso (renovação automática do token) a identidade validada continua exigida.
  const installedFromLink = Boolean(
    callback &&
    !callback.error &&
    callback.accessToken &&
    isAuthCallbackConfirmed() &&
    session?.access_token === callback.accessToken,
  );
  const resumedInvite =
    mode === 'invite' &&
    Boolean(session) &&
    session?.user.id === pendingInviteUserId() &&
    (!callback || callback.userId === session?.user.id);
  const currentValidated = validatedUserId ?? (installedFromLink || resumedInvite ? (session?.user.id ?? null) : null);
  if (currentValidated && currentValidated !== validatedUserId) setValidatedUserId(currentValidated);
  const linkValid = Boolean(currentValidated && session?.user.id === currentValidated);
  if (!linkValid) {
    return (
      <AuthLayout title={title}>
        <div className="space-y-4">
          {/* B-39: inclui o link já usado; o texto é o mesmo em qualquer caso, sem revelar se a conta existe. */}
          <Alert tone="error">
            Este link é inválido, expirou ou já foi usado. Se você já definiu sua senha, entre normalmente. Se não,
            solicite um novo link.
          </Alert>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <Link to="/login" className="text-brand-700 underline underline-offset-4">
              Entrar
            </Link>
            <Link to="/recuperar-senha" className="text-brand-700 underline underline-offset-4">
              Solicitar novo link
            </Link>
          </div>
        </div>
      </AuthLayout>
    );
  }

  const onSubmit = form.handleSubmit(async ({ password }) => {
    setError(null);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      setError(
        updateError.code === 'same_password'
          ? 'A nova senha deve ser diferente da anterior.'
          : updateError.code === 'weak_password'
            ? 'A senha não atende aos requisitos mínimos.'
            : 'Não foi possível salvar a senha. Solicite um novo link e tente novamente.',
      );
      return;
    }
    consumeAuthCallback();
    navigate('/app', { replace: true });
  });

  const errors = form.formState.errors;
  return (
    <AuthLayout title={title}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <Field
          label="Nova senha"
          required
          error={errors.password?.message}
          hint="Mínimo de 10 caracteres, com letras e números."
        >
          {(p) => <Input {...p} type="password" autoComplete="new-password" {...form.register('password')} />}
        </Field>
        <Field label="Confirmar senha" required error={errors.confirm?.message}>
          {(p) => <Input {...p} type="password" autoComplete="new-password" {...form.register('confirm')} />}
        </Field>
        <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
          Salvar senha
        </Button>
      </form>
    </AuthLayout>
  );
}
