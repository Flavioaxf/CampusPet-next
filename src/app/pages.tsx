import { PawPrint } from 'lucide-react';
import { Link } from 'react-router';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/feedback';
import { ROLE_LABEL, useProfile } from '@/features/auth/profile';

/** Entrada neutra enquanto o portal público não existe/está desativado (06 §3; portal na E5). */
export function PublicEntryPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-4 text-center">
      <PawPrint className="size-10 text-brand-700" aria-hidden="true" />
      <h1 className="text-2xl font-semibold">CampusPet</h1>
      <Link to="/login" className={buttonVariants()}>
        Acesso da equipe
      </Link>
    </main>
  );
}

export function DashboardPage() {
  const { data: profile } = useProfile();
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Visão geral</h1>
      {profile && (
        <Card>
          <p className="text-lg">Olá, {profile.displayName}.</p>
          <p className="text-slate-700">Perfil: {ROLE_LABEL[profile.role]}</p>
        </Card>
      )}
    </div>
  );
}

export function NotFoundPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-semibold">Página não encontrada</h1>
      <Link to="/" className="text-brand-700 underline underline-offset-4">
        Ir para o início
      </Link>
    </main>
  );
}
