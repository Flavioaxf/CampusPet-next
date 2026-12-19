import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppearanceRow, SettingsInput, SettingsRow } from './api';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/features/animals/api', () => ({ downloadPhoto: () => new Promise(() => {}) }));

const updateSettings = vi.fn();
const updateAppearance = vi.fn();
const state: {
  settings: SettingsRow;
  appearance: AppearanceRow;
  settingsError: boolean;
  savingGeneral: boolean;
  savingCover: boolean;
} = {
  settings: {} as SettingsRow,
  appearance: {} as AppearanceRow,
  settingsError: false,
  savingGeneral: false,
  savingCover: false,
};

vi.mock('./api', () => ({
  useSettings: () => ({
    isPending: false,
    isError: state.settingsError,
    data: state.settings,
    error: state.settingsError ? { message: 'unexpected' } : null,
    refetch: vi.fn(),
  }),
  useUpdateSettings: () => ({ mutateAsync: updateSettings, isPending: state.savingGeneral }),
  useLogoUrl: () => null,
  useUploadLogo: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useRemoveLogo: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useAppearance: () => ({ isPending: false, isError: false, data: state.appearance, error: null }),
  useCoverCandidates: () => ({ isPending: false, isError: false, data: [], error: null, refetch: vi.fn() }),
  useUpdateAppearance: () => ({ mutateAsync: updateAppearance, isPending: state.savingCover }),
}));

const { SettingsPage } = await import('./SettingsPage');

beforeAll(() => {
  // jsdom não implementa o diálogo modal nativo.
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.open = false;
  };
});

beforeEach(() => {
  state.settingsError = false;
  state.savingGeneral = false;
  state.savingCover = false;
  state.settings = {
    name: 'Abrigo Fictício',
    description: 'Descrição fictícia.',
    primary_color: '#1d4ed8',
    secondary_color: '#9a3412',
    general_contacts: { email: 'contato@exemplo.test' },
    whatsapp_number: '',
    social_links: [],
    donation_info: 'Doações por transferência (exemplo).',
    timezone: 'America/Fortaleza',
    portal_enabled: true,
    institution_enabled: true,
    donations_enabled: true,
    showcase_enabled: true,
    form_enabled: false,
    whatsapp_enabled: false,
    transparency_enabled: false,
    public_indicators_enabled: false,
    has_logo: false,
    logo_updated_at: '',
    updated_at: '2026-12-06T12:00:00Z',
    updated_by_name: 'Gestora',
    version: 5,
  };
  state.appearance = {
    model: 'classic',
    headline: '',
    cover_mode: 'none',
    cover_publication_id: '',
    cover_publication_version: 0,
    cover_photo_id: '',
    focus_y: 50,
    cover_valid: true,
    version: 2,
    updated_at: '2026-12-06T12:00:00Z',
    updated_by_name: 'Gestora',
  };
  // O servidor grava e devolve a nova versão; a consulta relida traz os valores salvos.
  updateSettings.mockReset();
  updateSettings.mockImplementation(async (v: { version: number; settings: SettingsInput }) => {
    state.settings = { ...state.settings, ...(v.settings as Partial<SettingsRow>), version: v.version + 1 };
    return v.version + 1;
  });
  updateAppearance.mockReset();
  updateAppearance.mockImplementation(async (v: { version: number; appearance: { headline: string | null } }) => {
    state.appearance = { ...state.appearance, headline: v.appearance.headline ?? '', version: v.version + 1 };
    return v.version + 1;
  });
});

function renderPage() {
  return render(
    <MemoryRouter>
      <SettingsPage />
    </MemoryRouter>,
  );
}

const tab = (name: RegExp) => screen.getByRole('tab', { name });
const panel = (name: string) => screen.getByRole('form', { name });

describe('SettingsPage em abas', () => {
  it('troca de aba pelo teclado (setas, Home e End) e mantém só a aba ativa visível', () => {
    renderPage();
    const geral = tab(/Configurações gerais/);
    const capa = tab(/Modelo e capa/);
    expect(geral).toHaveAttribute('aria-selected', 'true');
    expect(capa).toHaveAttribute('tabindex', '-1');
    geral.focus();
    fireEvent.keyDown(geral, { key: 'ArrowRight' });
    expect(capa).toHaveAttribute('aria-selected', 'true');
    expect(capa).toHaveFocus();
    expect(screen.getByRole('tabpanel', { name: /Modelo e capa/ })).toBeVisible();
    expect(document.getElementById('painel-geral')).not.toBeVisible();
    fireEvent.keyDown(capa, { key: 'Home' });
    expect(geral).toHaveFocus();
    fireEvent.keyDown(geral, { key: 'End' });
    expect(capa).toHaveFocus();
    fireEvent.keyDown(capa, { key: 'ArrowLeft' });
    expect(geral).toHaveAttribute('aria-selected', 'true');
  });

  it('cada aba salva só o que é dela, e a pendência da outra continua guardada', async () => {
    renderPage();
    // 1. Desmarca Como ajudar sem salvar.
    fireEvent.click(screen.getByRole('checkbox', { name: /Como ajudar/ }));
    expect(within(panel('Configurações gerais')).getByText('Alterações não salvas')).toBeInTheDocument();
    expect(tab(/Configurações gerais/)).toHaveAccessibleName(/Alterações pendentes/);

    // 2. Na outra aba, muda a frase e salva modelo e capa.
    fireEvent.click(tab(/Modelo e capa/));
    fireEvent.change(screen.getByLabelText(/Frase de abertura/), { target: { value: 'Nova frase fictícia' } });
    expect(tab(/Modelo e capa/)).toHaveAccessibleName(/Alterações pendentes/);
    fireEvent.click(screen.getByRole('button', { name: 'Salvar modelo e capa' }));
    await screen.findByText('A frase de abertura foi atualizada.');
    expect(updateAppearance).toHaveBeenCalledTimes(1);
    expect(updateAppearance.mock.calls[0]![0].appearance).toMatchObject({ headline: 'Nova frase fictícia' });
    expect(updateSettings).not.toHaveBeenCalled();
    expect(tab(/Modelo e capa/)).not.toHaveAccessibleName(/Alterações pendentes/);

    // 3–4. De volta, a opção continua desmarcada e pendente.
    expect(tab(/Configurações gerais/)).toHaveAccessibleName(/Alterações pendentes/);
    fireEvent.click(tab(/Configurações gerais/));
    expect(screen.getByRole('checkbox', { name: /Como ajudar/ })).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar configurações gerais' }));

    // 5. Só as configurações gerais são gravadas; a capa não é salva de novo.
    await screen.findByText('A seção Como ajudar foi ocultada do portal.');
    expect(updateSettings).toHaveBeenCalledTimes(1);
    expect(updateSettings.mock.calls[0]![0]).toMatchObject({ version: 5, settings: { donations_enabled: false } });
    expect(updateAppearance).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(tab(/Configurações gerais/)).not.toHaveAccessibleName(/Alterações pendentes/));
  });

  it('caminho inverso: salva as configurações gerais e a frase pendente continua na outra aba', async () => {
    renderPage();
    fireEvent.click(tab(/Modelo e capa/));
    fireEvent.change(screen.getByLabelText(/Frase de abertura/), { target: { value: 'Frase pendente' } });
    fireEvent.click(tab(/Configurações gerais/));
    fireEvent.click(screen.getByRole('checkbox', { name: /Como ajudar/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar configurações gerais' }));
    await screen.findByText('A seção Como ajudar foi ocultada do portal.');
    expect(updateAppearance).not.toHaveBeenCalled();
    expect(tab(/Modelo e capa/)).toHaveAccessibleName(/Alterações pendentes/);
    fireEvent.click(tab(/Modelo e capa/));
    expect(screen.getByLabelText(/Frase de abertura/)).toHaveValue('Frase pendente');
  });

  it('Descartar volta só a aba aberta ao que está salvo', () => {
    renderPage();
    fireEvent.click(tab(/Modelo e capa/));
    fireEvent.change(screen.getByLabelText(/Frase de abertura/), { target: { value: 'Outra frase' } });
    fireEvent.click(tab(/Configurações gerais/));
    const name = screen.getByLabelText(/Nome da instituição/);
    fireEvent.change(name, { target: { value: 'Nome alterado' } });
    fireEvent.click(within(panel('Configurações gerais')).getByRole('button', { name: 'Descartar' }));
    expect(name).toHaveValue('Abrigo Fictício');
    expect(within(panel('Configurações gerais')).queryByText('Alterações não salvas')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salvar configurações gerais' })).toHaveFocus();
    expect(tab(/Configurações gerais/)).not.toHaveAccessibleName(/Alterações pendentes/);
    expect(tab(/Modelo e capa/)).toHaveAccessibleName(/Alterações pendentes/);
    expect(updateSettings).not.toHaveBeenCalled();
  });

  it('desligar o portal pede confirmação; cancelar não grava nada', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('checkbox', { name: /^Portal público/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar configurações gerais' }));
    const dialog = screen.getByRole('dialog', { name: 'Desligar o portal público?' });
    expect(dialog).toHaveTextContent(/visitantes perdem o acesso/);
    expect(dialog).toHaveTextContent(/equipe continua acessando o painel/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(updateSettings).not.toHaveBeenCalled();
    expect(screen.getByRole('checkbox', { name: /^Portal público/ })).not.toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: 'Salvar configurações gerais' }));
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Desligar o portal público?' })).getByRole('button', {
        name: 'Desligar o portal e salvar',
      }),
    );
    await screen.findByText(/O portal público foi desligado/);
    expect(updateSettings.mock.calls[0]![0].settings).toMatchObject({ portal_enabled: false });
  });

  it('erro ao salvar mantém os dados na tela e explica o que fazer', async () => {
    updateSettings.mockRejectedValueOnce({ message: 'version_conflict' });
    renderPage();
    const name = screen.getByLabelText(/Nome da instituição/);
    fireEvent.change(name, { target: { value: 'Nome em edição' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar configurações gerais' }));
    await screen.findByText(/Outra pessoa salvou as configurações gerais/);
    expect(name).toHaveValue('Nome em edição');
    expect(tab(/Configurações gerais/)).toHaveAccessibleName(/Alterações pendentes/);
    expect(screen.queryByText(/Alteração salva/)).not.toBeInTheDocument();
  });

  it('erro de validação não envia, aponta os campos e leva o foco ao primeiro', async () => {
    renderPage();
    const name = screen.getByLabelText(/Nome da instituição/);
    fireEvent.change(name, { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar configurações gerais' }));
    expect(
      screen.getByText(/Nada foi salvo\. Corrija o campo destacado em vermelho \(nome da instituição\)/),
    ).toBeInTheDocument();
    await waitFor(() => expect(name).toHaveFocus());
    expect(updateSettings).not.toHaveBeenCalled();
  });

  it('mensagem específica para uma alteração de campo e para o portal desligado na outra aba', async () => {
    state.settings = { ...state.settings, portal_enabled: false };
    renderPage();
    fireEvent.change(screen.getByLabelText(/Nome da instituição/), { target: { value: 'Abrigo Renomeado' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar configurações gerais' }));
    await screen.findByText('Alteração salva: nome da instituição.');

    fireEvent.click(tab(/Modelo e capa/));
    expect(screen.getByText(/salvar o modelo e a capa não liga o portal/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /Compacto/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar modelo e capa' }));
    await screen.findByText('O modelo do portal agora é Compacto. O portal continua desligado para visitantes.');
  });

  it('releitura que falha mantém as abas montadas e o rascunho na tela', () => {
    const view = renderPage();
    fireEvent.change(screen.getByLabelText(/Nome da instituição/), { target: { value: 'Nome em edição' } });
    state.settingsError = true;
    view.rerender(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Não foi possível atualizar as configurações/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Nome da instituição/)).toHaveValue('Nome em edição');
    expect(tab(/Configurações gerais/)).toHaveAccessibleName(/Alterações pendentes/);
  });

  it('durante o envio os campos de cada aba ficam bloqueados', () => {
    state.savingGeneral = true;
    state.savingCover = true;
    renderPage();
    expect(screen.getByLabelText(/Nome da instituição/)).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: /Como ajudar/ })).toBeDisabled();
    fireEvent.click(tab(/Modelo e capa/));
    expect(screen.getByLabelText(/Frase de abertura/)).toBeDisabled();
  });

  it('rascunho sem mudança real dá lugar à versão salva por outra pessoa', () => {
    const view = renderPage();
    const name = screen.getByLabelText(/Nome da instituição/);
    fireEvent.change(name, { target: { value: 'Abrigo Fictício ' } });
    expect(tab(/Configurações gerais/)).not.toHaveAccessibleName(/Alterações pendentes/);
    state.settings = { ...state.settings, name: 'Abrigo Renomeado por Outra Pessoa', version: 6 };
    view.rerender(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    );
    expect(screen.getByLabelText(/Nome da instituição/)).toHaveValue('Abrigo Renomeado por Outra Pessoa');
    expect(tab(/Configurações gerais/)).not.toHaveAccessibleName(/Alterações pendentes/);
  });

  it('rascunho com mudança real continua na tela quando chega a versão de outra pessoa', () => {
    const view = renderPage();
    fireEvent.change(screen.getByLabelText(/Nome da instituição/), { target: { value: 'Meu nome' } });
    state.settings = { ...state.settings, description: 'Outra descrição', version: 6 };
    view.rerender(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    );
    expect(screen.getByLabelText(/Nome da instituição/)).toHaveValue('Meu nome');
    expect(tab(/Configurações gerais/)).toHaveAccessibleName(/Alterações pendentes/);
    fireEvent.click(screen.getByRole('button', { name: 'Salvar configurações gerais' }));
    // O envio parte da versão de origem; o servidor recusa por conflito em vez de sobrescrever.
    expect(updateSettings.mock.calls[0]![0].version).toBe(5);
  });

  it('gravação confirmada com releitura falhando: a tela mostra o que foi salvo e a próxima edição parte da nova versão', async () => {
    // O servidor confirma a versão 6, mas a leitura continua na 5 (releitura falhou).
    updateSettings.mockImplementationOnce(async () => 6);
    renderPage();
    fireEvent.click(screen.getByRole('checkbox', { name: /Como ajudar/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar configurações gerais' }));
    await screen.findByText('A seção Como ajudar foi ocultada do portal.');
    expect(screen.getByRole('checkbox', { name: /Como ajudar/ })).not.toBeChecked();
    await waitFor(() => expect(tab(/Configurações gerais/)).not.toHaveAccessibleName(/Alterações pendentes/));

    fireEvent.change(screen.getByLabelText(/Nome da instituição/), { target: { value: 'Abrigo Novo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar configurações gerais' }));
    await screen.findByText('Alteração salva: nome da instituição.');
    expect(updateSettings.mock.calls[1]![0]).toMatchObject({
      version: 6,
      settings: { name: 'Abrigo Novo', donations_enabled: false },
    });
  });

  it('o mesmo vale para modelo e capa', async () => {
    updateAppearance.mockImplementationOnce(async () => 3);
    renderPage();
    fireEvent.click(tab(/Modelo e capa/));
    fireEvent.change(screen.getByLabelText(/Frase de abertura/), { target: { value: 'Frase confirmada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar modelo e capa' }));
    await screen.findByText('A frase de abertura foi atualizada.');
    expect(screen.getByLabelText(/Frase de abertura/)).toHaveValue('Frase confirmada');
    fireEvent.click(screen.getByRole('radio', { name: /Compacto/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar modelo e capa' }));
    await screen.findByText('O modelo do portal agora é Compacto.');
    expect(updateAppearance.mock.calls[1]![0]).toMatchObject({
      version: 3,
      appearance: { headline: 'Frase confirmada', model: 'compact' },
    });
  });

  it('opção ativada sem o pré-requisito: confirma a preferência e diz o que falta', async () => {
    state.settings = { ...state.settings, portal_enabled: false, donations_enabled: false };
    renderPage();
    fireEvent.click(screen.getByRole('checkbox', { name: /Como ajudar/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar configurações gerais' }));
    await screen.findByText(
      'A opção Como ajudar foi ativada e salva, mas ainda não aparece para visitantes. Para exibi-la, ative também: Portal público.',
    );
    expect(screen.queryByText(/foi exibida no portal/)).not.toBeInTheDocument();
  });

  it('com a releitura atrasada, descartar ou desfazer volta ao que foi salvo, não à versão anterior', async () => {
    updateSettings.mockImplementationOnce(async () => 6);
    renderPage();
    const name = () => screen.getByLabelText(/Nome da instituição/);
    fireEvent.change(name(), { target: { value: 'Nome Salvo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar configurações gerais' }));
    await screen.findByText('Alteração salva: nome da instituição.');

    // Editar e descartar.
    fireEvent.change(name(), { target: { value: 'Outro nome' } });
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(name()).toHaveValue('Nome Salvo');
    // Editar e desfazer à mão.
    fireEvent.change(name(), { target: { value: 'Outro nome' } });
    fireEvent.change(name(), { target: { value: 'Nome Salvo' } });
    expect(name()).toHaveValue('Nome Salvo');
    await waitFor(() => expect(tab(/Configurações gerais/)).not.toHaveAccessibleName(/Alterações pendentes/));
    // O envio seguinte parte da versão confirmada.
    fireEvent.click(screen.getByRole('checkbox', { name: /Como ajudar/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar configurações gerais' }));
    await screen.findByText('A seção Como ajudar foi ocultada do portal.');
    expect(updateSettings.mock.calls[1]![0]).toMatchObject({ version: 6, settings: { name: 'Nome Salvo' } });
  });

  it('modelo e capa: descartar com a releitura atrasada mantém a frase salva', async () => {
    updateAppearance.mockImplementationOnce(async () => 3);
    renderPage();
    fireEvent.click(tab(/Modelo e capa/));
    const headline = () => screen.getByLabelText(/Frase de abertura/);
    fireEvent.change(headline(), { target: { value: 'Frase salva' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar modelo e capa' }));
    await screen.findByText('A frase de abertura foi atualizada.');
    fireEvent.change(headline(), { target: { value: 'Outra frase' } });
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(headline()).toHaveValue('Frase salva');
    fireEvent.click(screen.getByRole('radio', { name: /Compacto/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar modelo e capa' }));
    await screen.findByText('O modelo do portal agora é Compacto.');
    expect(updateAppearance.mock.calls[1]![0]).toMatchObject({ version: 3, appearance: { headline: 'Frase salva' } });
  });

  it('a aba Modelo e capa enxerga o portal ligado logo após salvar, mesmo com a releitura atrasada', async () => {
    state.settings = { ...state.settings, portal_enabled: false };
    updateSettings.mockImplementationOnce(async () => 6);
    renderPage();
    fireEvent.click(screen.getByRole('checkbox', { name: /^Portal público/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar configurações gerais' }));
    await screen.findByText(/O portal público foi ligado/);
    fireEvent.click(tab(/Modelo e capa/));
    expect(screen.queryByText(/O portal está desligado/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /Compacto/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar modelo e capa' }));
    await screen.findByText('O modelo do portal agora é Compacto.');
  });

  it('desativar uma opção que já não aparecia confirma só a preferência', async () => {
    state.settings = { ...state.settings, portal_enabled: false, donations_enabled: true };
    renderPage();
    fireEvent.click(screen.getByRole('checkbox', { name: /Como ajudar/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar configurações gerais' }));
    await screen.findByText(
      'A opção Como ajudar foi desativada e salva. Ela já não aparecia para visitantes, porque Portal público está desligado.',
    );
    expect(screen.queryByText(/foi ocultada do portal/)).not.toBeInTheDocument();
  });
});

describe('contatos, cor e portal nas configurações gerais (B-53)', () => {
  const salvar = () => fireEvent.click(screen.getByRole('button', { name: 'Salvar configurações gerais' }));

  it('envia telefone com código do país e recusa número incompleto', async () => {
    renderPage();
    const phone = screen.getByRole('textbox', { name: 'Telefone geral' });
    fireEvent.change(phone, { target: { value: '8499' } });
    salvar();
    expect(await screen.findByText(/Confira o número: DDD/)).toBeInTheDocument();
    expect(updateSettings).not.toHaveBeenCalled();
    fireEvent.change(phone, { target: { value: '84999990000' } });
    salvar();
    await screen.findByText('Alteração salva: telefone geral.');
    expect(updateSettings.mock.calls[0]![0].settings.general_contacts).toMatchObject({ phone: '+5584999990000' });
  });

  it('um telefone antigo fora do formato não impede salvar o resto', async () => {
    state.settings = { ...state.settings, general_contacts: { phone: '351912345678' } } as SettingsRow;
    renderPage();
    expect(tab(/Configurações gerais/)).not.toHaveAccessibleName(/Alterações pendentes/);
    fireEvent.click(screen.getByRole('checkbox', { name: /Como ajudar/ }));
    salvar();
    await waitFor(() => expect(updateSettings).toHaveBeenCalledTimes(1));
    expect(updateSettings.mock.calls[0]![0].settings.general_contacts).toEqual({ phone: '351912345678' });
  });

  it('explica por que a cor foi recusada', async () => {
    renderPage();
    fireEvent.change(screen.getByRole('textbox', { name: 'Cor principal' }), { target: { value: '#ff7b00' } });
    salvar();
    expect(await screen.findByText(/Escolha um tom mais escuro/)).toBeInTheDocument();
    expect(updateSettings).not.toHaveBeenCalled();
  });

  it('a lista de fusos mostra os estados', () => {
    renderPage();
    expect(screen.getByRole('option', { name: /Fortaleza: CE, RN/ })).toBeInTheDocument();
  });

  it('"Ver o portal" só aparece com o portal ligado e salvo', () => {
    state.settings = { ...state.settings, portal_enabled: false };
    const { unmount } = renderPage();
    fireEvent.click(document.getElementById('flag-portal_enabled')!);
    expect(screen.queryByRole('link', { name: 'Ver o portal' })).not.toBeInTheDocument();
    unmount();
    state.settings = { ...state.settings, portal_enabled: true };
    renderPage();
    expect(screen.getByRole('link', { name: 'Ver o portal' })).toHaveAttribute('href', '/');
  });
});
