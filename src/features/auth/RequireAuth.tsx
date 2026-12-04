import { Navigate, Outlet, useLocation } from 'react-router';
import { Alert, Spinner } from '@/components/ui/feedback';
import { useAuth } from './AuthProvider';
import { useProfile, type Role } from './profile';

/**
 * Guarda de rota: exige sessão e perfil ativo validado no backend. Ocultar rotas
 * melhora a usabilidade; a autorização efetiva é sempre das RPCs (06 §2).
 */
export function RequireAuth({ roles }: { roles?: Role[] }) {
  const { initialized, session } = useAuth();
  const location = useLocation();
  const profile = useProfile();

  if (!initialized) return <Spinner label="Verificando sessão…" />;
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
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
