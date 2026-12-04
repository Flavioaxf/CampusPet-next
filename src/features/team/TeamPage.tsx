import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Alert, Badge, Card, Spinner } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/form';
import { ROLE_LABEL, useProfile, type Role } from '@/features/auth/profile';
import { toAppError } from '@/lib/errors';
import { useInviteMember, useSetMemberActive, useTeam, useUpdateMember, type TeamMember } from './api';

const memberSchema = z.object({
  displayName: z.string().trim().min(1, 'Informe o nome.').max(120, 'Use no máximo 120 caracteres.'),
  role: z.enum(['manager', 'volunteer']),
});
const inviteSchema = memberSchema.extend({
  email: z.string().trim().min(1, 'Informe o e-mail.').email('Informe um e-mail válido.').max(254),
});
type InviteInput = z.infer<typeof inviteSchema>;
type MemberInput = z.infer<typeof memberSchema>;

type Feedback = { tone: 'success' | 'error'; text: string } | null;

export function TeamPage() {
  const team = useTeam();
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const [toggling, setToggling] = useState<TeamMember | null>(null);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Equipe</h1>
        <Button onClick={() => setInviteOpen(true)}>Convidar integrante</Button>
      </div>

      {feedback && <Alert tone={feedback.tone}>{feedback.text}</Alert>}

      {team.isPending ? (
        <Spinner label="Carregando equipe…" />
      ) : team.isError ? (
        <Alert tone="error">{toAppError(team.error).message}</Alert>
      ) : team.data.length === 0 ? (
        <Card>Nenhum integrante cadastrado.</Card>
      ) : (
        <ul className="grid gap-3" aria-label="Integrantes da equipe">
          {team.data.map((member) => (
            <li key={member.id}>
              <Card className="flex flex-wrap items-center justify-between gap-4 p-4">
                <div className="min-w-0 space-y-1">
                  <p className="truncate font-medium">{member.displayName}</p>
                  <p className="truncate text-sm text-slate-600">{member.email}</p>
                  <div className="flex flex-wrap gap-2">
                    <Badge>{ROLE_LABEL[member.role]}</Badge>
                    <Badge tone={member.active ? 'success' : 'danger'}>{member.active ? 'Ativo' : 'Desativado'}</Badge>
                    {member.invitePending && <Badge tone="warning">Convite pendente</Badge>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={() => setEditing(member)}>
                    Editar<span className="sr-only"> {member.displayName}</span>
                  </Button>
                  <Button
                    variant={member.active ? 'destructive' : 'outline'}
                    size="sm"
                    onClick={() => setToggling(member)}
                  >
                    {member.active ? 'Desativar' : 'Reativar'}
                    <span className="sr-only"> {member.displayName}</span>
                  </Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <InviteDialog open={inviteOpen} onClose={() => setInviteOpen(false)} onDone={setFeedback} />
      {editing && <EditDialog member={editing} onClose={() => setEditing(null)} onDone={setFeedback} />}
      {toggling && <ToggleDialog member={toggling} onClose={() => setToggling(null)} onDone={setFeedback} />}
    </div>
  );
}

function InviteDialog({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: (f: Feedback) => void;
}) {
  const invite = useInviteMember();
  const form = useForm<InviteInput>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { email: '', displayName: '', role: 'volunteer' },
  });
  const close = () => {
    form.reset();
    invite.reset();
    onClose();
  };
  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const result = await invite.mutateAsync(values);
      onDone({
        tone: 'success',
        text: result.reconciled
          ? 'A conta já existia e foi vinculada à equipe. Oriente a pessoa a usar “Esqueci minha senha”.'
          : 'Convite enviado. O acesso fica disponível após a pessoa definir a senha pelo link recebido.',
      });
      close();
    } catch {
      /* erro exibido no formulário */
    }
  });
  const errors = form.formState.errors;
  return (
    <Dialog open={open} title="Convidar integrante" onClose={close}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {invite.isError && <Alert tone="error">{toAppError(invite.error).message}</Alert>}
        <Field label="Nome" required error={errors.displayName?.message}>
          {(p) => <Input {...p} autoComplete="off" {...form.register('displayName')} />}
        </Field>
        <Field label="E-mail" required error={errors.email?.message}>
          {(p) => <Input {...p} type="email" autoComplete="off" {...form.register('email')} />}
        </Field>
        <Field label="Perfil" required>
          {(p) => (
            <Select {...p} {...form.register('role')}>
              <option value="volunteer">Voluntário</option>
              <option value="manager">Gestor</option>
            </Select>
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={close}>
            Cancelar
          </Button>
          <Button type="submit" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? 'Enviando…' : 'Enviar convite'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function EditDialog({
  member,
  onClose,
  onDone,
}: {
  member: TeamMember;
  onClose: () => void;
  onDone: (f: Feedback) => void;
}) {
  const update = useUpdateMember();
  const form = useForm<MemberInput>({
    resolver: zodResolver(memberSchema),
    defaultValues: { displayName: member.displayName, role: member.role },
  });
  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await update.mutateAsync({ member, displayName: values.displayName, role: values.role as Role });
      onDone({ tone: 'success', text: 'Dados do integrante atualizados.' });
      onClose();
    } catch {
      /* erro exibido no formulário */
    }
  });
  return (
    <Dialog open title={`Editar ${member.displayName}`} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {update.isError && <Alert tone="error">{toAppError(update.error).message}</Alert>}
        <Field label="Nome" required error={form.formState.errors.displayName?.message}>
          {(p) => <Input {...p} autoComplete="off" {...form.register('displayName')} />}
        </Field>
        <Field label="Perfil" required>
          {(p) => (
            <Select {...p} {...form.register('role')}>
              <option value="volunteer">Voluntário</option>
              <option value="manager">Gestor</option>
            </Select>
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={form.formState.isSubmitting}>
            Salvar
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function ToggleDialog({
  member,
  onClose,
  onDone,
}: {
  member: TeamMember;
  onClose: () => void;
  onDone: (f: Feedback) => void;
}) {
  const setActive = useSetMemberActive();
  const profile = useProfile();
  const [reason, setReason] = useState('');
  const deactivating = member.active;
  const isSelf = profile.data?.id === member.id;

  const confirm = async () => {
    try {
      await setActive.mutateAsync({ member, active: !deactivating, reason: reason.trim() || undefined });
      onDone({
        tone: 'success',
        text: deactivating
          ? `${member.displayName} foi desativado(a). O histórico de ações foi preservado.`
          : `${member.displayName} foi reativado(a).`,
      });
      onClose();
    } catch {
      /* erro exibido no diálogo */
    }
  };

  return (
    <Dialog
      open
      title={deactivating ? 'Desativar integrante' : 'Reativar integrante'}
      onClose={onClose}
      description={
        deactivating ? (
          <p>
            {member.displayName} perderá o acesso imediatamente, inclusive em sessões abertas. A autoria dos registros
            existentes será preservada.{isSelf && ' Atenção: você está desativando a sua própria conta.'}
          </p>
        ) : (
          <p>
            {member.displayName} voltará a ter acesso conforme o perfil {ROLE_LABEL[member.role]}.
          </p>
        )
      }
    >
      {setActive.isError && <Alert tone="error">{toAppError(setActive.error).message}</Alert>}
      <Field label="Motivo (opcional)" hint="Registrado na auditoria. Não inclua dados pessoais.">
        {(p) => <Input {...p} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button variant={deactivating ? 'destructive' : 'primary'} onClick={confirm} disabled={setActive.isPending}>
          {deactivating ? 'Confirmar desativação' : 'Confirmar reativação'}
        </Button>
      </div>
    </Dialog>
  );
}
