import type { ReactNode } from 'react';
import { PawPrint } from 'lucide-react';
import { Card } from '@/components/ui/feedback';

/** Entrada neutra da equipe: sem dados da instituição enquanto o portal estiver desativado (06 §3). */
export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-center gap-2 text-brand-800">
          <PawPrint className="size-7" aria-hidden="true" />
          <span className="text-xl font-semibold">CampusPet</span>
        </div>
        <Card>
          <h1 className="mb-6 text-2xl font-semibold text-slate-900">{title}</h1>
          {children}
        </Card>
      </div>
    </main>
  );
}
