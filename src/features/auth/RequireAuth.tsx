import { Navigate, Outlet, useLocation } from 'react-router';
import { Alert, Spinner } from '@/components/ui/feedback';
import { useAuth } from './AuthProvider';
import { useProfile, type Role } from './profile';
import { pendingInviteUserId } from '@/lib/auth-callback';
import { useOnline } from '@/pwa/pwa-state';

/**
 * Guarda de rota: exige sessão e perfil ativo validado no backend. Ocultar rotas
 * melhora a usabilidade; a autorização efetiva é sempre das RPCs (06 §2).
 */
export function RequireAuth({ roles }: { roles?: Role[] }) {
  const { initialized, session } = useAuth();
  const location = useLocation();
  const profile = useProfile();

  const online = useOnline();

  // Sem conexão, a verificação no servidor fica em espera até a rede voltar:
  // mostra o motivo em vez de um carregamento sem fim. Nada é liberado sem ela.
  if (!online && (!initialized || (session && profile.isPending))) return <WaitingForConnection />;
  if (!initialized) return <Spinner label="Verificando sessão…" />;
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  // Convite aberto e senha ainda não criada: volta para a página de senha (B-53).
  if (session.user.id === pendingInviteUserId()) return <Navigate to="/convite" replace />;
  if (profile.isPending) return <Spinner label="Verificando acesso…" />;
  if (profile.isError) return <Spinner label="Encerrando sessão…" />;
  if (roles && !roles.includes(profile.data.role)) {
    return (
      <div className="p-6">
        <Alert tone="error">Você não tem permissão para acessar esta página.</Alert>
      </div>
    );
  }
  return <Outlet />;
}

function WaitingForConnection() {
  return (
    <div className="mx-auto max-w-md p-6">
      <Alert>
        <strong className="font-semibold">Sem conexão.</strong> O acesso é conferido no servidor, por isso nenhum dado
        aparece agora. A tela abre sozinha quando a conexão voltar.
      </Alert>
    </div>
  );
}
