# Relatório da etapa E1 — Fundação e identidade

Data: 04/12/2026. Responsável pela execução: Claude Code. Revisor independente: Codex (somente leitura).
Situação: **encerrada em 04/12/2026 por decisão do responsável**, que aprovou todas as pendências da §7 (correções c'/d' aceitas sem novo ciclo do Codex; 05 §3 atualizado; interpretações de §5.2/§5.3 aprovadas; commit local autorizado, sem push) e autorizou a E2. Registro em `docs/revisoes/REVISAO-v0.3.md`.

Restrições observadas:
- nenhum dado real;
- nenhum acesso a ambiente remoto ou de produção;
- nenhuma alteração nos legados (`../CampusPet` em `249529d`/`master` e `../CampusPet-mobile` em `e2ec7bf`/`main`, ambos sem alterações, conferidos ao final);
- nenhum commit ou push;
- E2 não iniciada.

## 1. Escopo entregue (07 §4, E1)

### Banco: migrações versionadas em `supabase/migrations`

**`20261204000100_foundation.sql`**
- Revogação de privilégios padrão.
- Schema privado `app_private`, não exposto pela Data API.
- Papel `app_api_owner` (NOLOGIN), dono das funções `SECURITY DEFINER`, todas com `search_path=''`.
- Views mínimas, de dono `postgres`, sobre `auth.users` e `auth.sessions`, acessíveis só a esse papel.
- Identidade da requisição lida das claims.
- Auditoria append-only (`audit_events`, com triggers que recusam UPDATE e DELETE).

**`20261204000200_identity.sql`**
- `profiles`:
  - papel `manager` ou `volunteer`, situação ativa e versão;
  - sem DELETE;
  - campos de autoria imutáveis.
- `admin_control`: singleton que serve de lock dedicado do último gestor.
- RPCs tipadas e auditadas:
  - `get_my_profile`, `team_list`, `team_register_member`, `team_update_member` (nome e papel atômicos) e `team_set_active`;
  - administrativas, só para `service_role`: `admin_bootstrap_first_manager`, `admin_bootstrap_status` e `admin_find_user_by_email`.
- Trigger defensivo do último gestor.
- Hook de emissão de token `app_private.auth_access_token_hook`, executável só pelo `supabase_auth_admin`.

**Mecanismos de segurança desta etapa (diretrizes E0 de 04 §4.1)**
- *Negação por padrão*: RLS em todas as tabelas privadas, sem grants para `anon`, `authenticated`, `service_role` ou `PUBLIC`, e `EXECUTE` concedido explicitamente por RPC.
- *Último gestor*: lock de `admin_control` adquirido antes da contagem. Só conta como substituto um gestor ativo que já concluiu o acesso; um convite pendente não conta.
- *Desativação*:
  - bloqueia todas as RPCs imediatamente, mesmo com JWT válido;
  - o hook recusa login, aceite de convite, recuperação e renovação para contas sem perfil ativo;
  - um corte de sessões (`sessions_valid_after`, gravado com `clock_timestamp()`) mantém revogadas as sessões anteriores à desativação, inclusive após uma reativação. O corte vale no hook e nas RPCs;
  - o hook usa `FOR SHARE` no perfil, de modo que um login concorrente aguarda o commit da desativação.
- *Idempotência*: reenvios de operações já efetivadas devolvem a versão atual, sem novo efeito nem nova auditoria. A versão esperada é conferida em cada mutação.

**Configuração local (`supabase/config.jsonc`)**
- Realtime desativado; schema GraphQL não exposto.
- Cadastro público desativado; JWT de 900 s.
- Senha com mínimo de 10 caracteres, letras e dígitos.
- URLs de redirecionamento restritas a `/convite` e `/redefinir-senha`.
- Hook de token ativado.

### Edge Function `team-admin`

Convite pela Admin API do Auth:
- autoriza o chamador pelo perfil ativo de gestor no banco, usando o JWT do próprio chamador;
- a chave `service_role` fica apenas no servidor;
- tem allowlist de CORS, limite de corpo de 4 KiB e reconciliação de conta Auth já existente.

Ativação e desativação **não** passam mais pela função (ver §6, ciclo 1).

### Bootstrap

`npm run admin:bootstrap -- --local --email … --name …`:
- verifica antes se a instalação está aberta;
- envia o convite sem senha fixa;
- é idempotente e recusa uma segunda instalação sem criar conta.

O procedimento verificado está documentado em 08 §4.

### Frontend (React + Vite)

- Login com mensagem genérica.
- Recuperação de senha sem revelar se a conta existe.
- Definição de senha por convite ou recuperação, liberada apenas quando o SDK confirma a sessão do próprio link.
- Rotas protegidas e painel inicial.
- Tela Equipe (gestor): listar, convidar, editar nome e papel, desativar e reativar com motivo.
- Layout responsivo com menu móvel.

O cache do TanStack Query é limpo, com cancelamento das consultas pendentes, no logout, na troca de usuário e na invalidação da sessão. O encerramento local de sessão funciona mesmo com falha do Auth, preservando uma nova sessão aberta em paralelo. O cliente usa somente a URL e a chave publicável.

### Documentação atualizada

- Decisões E0 registradas em 04 §4.1, 05 §1, 07 §5, 09 §9 e `docs/revisoes/REVISAO-v0.3.md`.
- 08 §2.1: comandos verificados e o requisito do hook.
- 08 §4: bootstrap verificado.
- Menções a `config.toml` corrigidas para `config.jsonc` (CLI 3) em 05 e 08.

### CI

`.github/workflows/ci.yml` tem dois jobs: qualidade, e banco + integração + E2E. **O workflow não foi executado**, porque não houve push.

## 2. Dependências instaladas (versões exatas, `package-lock.json`)

Ambiente verificado:

| Item | Versão |
|---|---|
| Sistema | Windows 11 |
| Node.js | 26.13.0 LTS |
| npm | 11.20.0 |
| Docker Desktop | 29.9.3 |

Execução:

| Pacote | Versão |
|---|---|
| react, react-dom | 19.3.1 |
| react-router | 8.5.3 |
| @supabase/supabase-js | 2.120.0 |
| @tanstack/react-query | 5.108.4 |
| react-hook-form | 7.92.0 |
| @hookform/resolvers | 7.0.10 |
| zod | 4.6.7 |
| class-variance-authority | 0.7.1 |
| clsx | 2.1.1 |
| tailwind-merge | 3.7.3 |
| lucide-react | 1.87.0 |

Desenvolvimento:

| Pacote | Versão |
|---|---|
| supabase (CLI) | 3.5.0 |
| vite | 8.4.1 |
| @vitejs/plugin-react | 6.3.1 |
| typescript | 6.0.3 |
| tailwindcss, @tailwindcss/vite | 4.3.5 |
| eslint | 10.16.0 |
| @eslint/js | 10.0.1 |
| typescript-eslint | 8.74.0 |
| eslint-plugin-react-hooks | 7.1.1 |
| eslint-plugin-react-refresh | 0.5.8 |
| globals | 17.15.0 |
| prettier | 3.10.2 |
| vitest | 5.1.2 |
| jsdom | 31.0.1 |
| @testing-library/react | 16.3.3 |
| @testing-library/jest-dom | 8.0.0 |
| @testing-library/user-event | 14.6.14 |
| @playwright/test | 1.65.2 |
| @types/node | 26.6.11 |
| @types/react | 19.3.3 |
| @types/react-dom | 19.3.0 |

Compatibilidade:
- O TypeScript foi fixado em 6.0.3 porque o `typescript-eslint` 8.74 exige uma versão menor que 6.1; o TS 7 foi descartado.
- Nenhum conflito de peer dependency ficou pendente.

## 3. Testes executados (resultado final, após as últimas correções)

| Comando | Resultado |
|---|---|
| `npm run format:check` | ok |
| `npm run typecheck` | ok |
| `npm run lint` | 0 erros, 2 avisos `react-refresh/only-export-components` (exportação de `buttonVariants` e `useAuth`; sem efeito funcional) |
| `npm test` (Vitest, unidade) | **19/19** |
| `npm run build` | ok (aviso de chunk de ~750 KB; divisão de código fica para E6) |
| `npm run test:db` (pgTAP) | **45/45** |
| `npm run test:integration` | **21/21** (20 de identidade + 1 de bundle) |
| `npm run test:e2e` (Playwright, Chromium) | **8/8** |

**pgTAP: superfície e invariantes do banco**
- Schema privado e RLS ativos.
- Nenhuma tabela ou view em `public`.
- Ausência de grants para papéis da API e `PUBLIC`.
- RPCs com `SECURITY DEFINER` e `search_path` vazio.
- `anon` não executa RPC; RPCs administrativas inacessíveis a `authenticated`.
- Nenhuma publicação Realtime.
- Hook executável só pelo Auth.
- Bootstrap: aberto, depois idempotente, depois recusado.
- Conta sem perfil é negada.
- Voluntário não lista a equipe nem se promove.
- Desativação idempotente e conflito de versão.
- Último gestor:
  - convite pendente não o substitui;
  - edição recusada não grava parcialmente;
  - trigger defensivo.
- Hook: permite perfil ativo; recusa conta desativada, conta sem perfil e evento malformado.
- Perfis sem DELETE, autoria imutável, auditoria com ator e motivo, auditoria append-only.

**Integração: chamadas reais por papel**

Superfície anônima:
- REST nega a leitura e a escrita de `profiles`;
- GraphQL não retorna dados;
- RPCs negadas ao anônimo;
- cadastro público desativado;
- `team-admin` sem sessão retorna 401.

Voluntário com token real:
- obtém apenas o próprio perfil;
- não lista a equipe, não se promove e não usa RPC administrativa;
- `team-admin` retorna 403.

Desativação:
- desativação com sessão aberta: a RPC é negada com JWT válido, a renovação falha e o novo login falha; o reenvio é idempotente e a reativação restaura o acesso;
- após a reativação, o JWT antigo e a renovação da sessão antiga são recusados, e a sessão nova funciona;
- conflito de versão não tem efeito;
- conta Auth sem perfil não obtém sessão;
- `team-admin` recusa `set_active` com 400.

Convite:
- convite real com e-mail no Mailpit;
- duplicidade retorna 409;
- reconciliação de conta órfã;
- gestor convidado e ainda pendente não substitui o último gestor;
- entrada inválida retorna 400.

Outros:
- Realtime não fica `SUBSCRIBED`;
- duas desativações cruzadas simultâneas resultam em exatamente um sucesso;
- `dist/` não contém a chave `service_role` nem o segredo JWT.

**E2E**
- Login inválido mostra mensagem genérica.
- Rota interna exige sessão.
- Convite pelo gestor, ativação pelo link e perfil restrito do voluntário.
- Logout remove o token e não reexibe dados.
- Desativação durante o uso encerra a sessão aberta.
- Recuperação de senha pelo link.
- Link ausente, expirado, forjado ou incompleto com o token da própria sessão não libera a troca de senha.
- Menu móvel.

**Unidade**
- Limpeza do cache e cancelamento de consultas.
- Mapeamento de erros e esquemas Zod.
- Troca de usuário limpa o cache.
- Falha do Auth no logout ainda encerra a sessão local e as credenciais.
- Conclusão tardia do logout não apaga um novo login.
- Nova sessão pode sair enquanto a revogação da anterior está pendente.
- Parser do callback de convite e recuperação.

## 4. Limitações conhecidas

- **Testes não executados:** o workflow de CI; qualquer teste em ambiente Cloud ou piloto; navegadores além do Chromium. Não há teste automatizado determinístico do login concorrente durante a espera do lock da desativação (apontamento (b) do ciclo 2): a proteção (`clock_timestamp()` e `FOR SHARE` no hook) foi verificada só por análise e pelos testes sequenciais.
- **Token de acesso já emitido:** depois da desativação, o JWT continua criptograficamente válido por até 15 minutos, mas toda RPC o recusa. Não há tabelas de domínio expostas que ele possa ler.
- **Itens previstos para etapas posteriores (07 §4):**
  - Storage e buckets: E2. O teste T01 de download direto fica para E2.
  - Idempotência pública e rate limit: E4.
  - `institution_settings` e fuso institucional: E5.
  - PWA e service worker, além de CSP e headers: E6 e implantação.
- **Interface:** os componentes seguem o padrão shadcn/ui, mas foram escritos à mão, sem o CLI do shadcn, para evitar acesso remoto e dependências desnecessárias.
- **Convite pendente:** o estado é derivado de `last_sign_in_at` (conta que nunca entrou). Reexecutar o bootstrap para um gestor que ainda não definiu a senha reenvia o convite.
- **E-mail local:** o rate limit de e-mail do Auth local foi elevado para 20 por hora, para a suíte de testes. A configuração do piloto será definida em E7.

## 5. Decisões técnicas tomadas na etapa (para validação do responsável)

1. **Bloqueio de sessão pelo hook de emissão de token, em vez de ban na Admin API.**
   - 05 §3 descreve "convite/desativação por função server-side" e "revogar sessões/refresh tokens pelo mecanismo suportado". A implementação mantém o convite na função server-side, mas faz a desativação pela RPC transacional e pelo *Custom Access Token Hook*, que é um mecanismo suportado do Supabase Auth.
   - Motivo: o ban exigia sincronizar Auth e banco fora de transação, o que gerou os apontamentos 1 e 2 do ciclo 1 (corrida que podia bloquear o único gestor; RPC direta sem ban).
   - **Proposta de ajuste documental (07 §7), pendente de sua decisão.** Em 05 §3, trocar "Gestor solicita convite/desativação por função server-side" por: "Gestor solicita convite por função server-side; desativação e reativação por RPC transacional auditada, com o hook de emissão de token do Auth recusando login e renovação sem perfil ativo e sessões anteriores ao corte de desativação".
   - Para o piloto, o hook precisa ser habilitado no projeto Cloud (registrado em 08 §2.1).
2. **`team_update_member` grava nome e papel numa única RPC, com uma checagem de versão.** Substitui o par `team_update_member` + `team_set_role`. Os nomes técnicos seguem como proposta (CLAUDE.md).
3. **"Gestor utilizável" na proteção do último gestor:** só conta como substituto um gestor ativo que já concluiu o acesso. É uma interpretação de RN-02 ("último acesso administrativo ativo").

## 6. Revisão independente (Codex, `adversarial-review`, três ciclos)

### Ciclo 1: 6 apontamentos, todos pertinentes e corrigidos

| # | Sev. | Apontamento | Correção |
|---|---|---|---|
| 1 | alta | Corrida banco/Auth na ativação: um ban tardio podia bloquear o login de um gestor contado como ativo | Ban removido; hook de token aplica o estado do banco (§5.1) |
| 2 | alta | `team_set_active` direto pulava a sincronização do Auth | O mesmo: o banco é a única fonte e o hook vale para qualquer caminho |
| 3 | alta | Convite pendente satisfazia a proteção do último gestor | `other_usable_manager_exists` exige acesso concluído; testes em pgTAP e integração |
| 4 | média | Falha de `signOut` podia manter a sessão | Limpeza local garantida (credenciais persistidas, sessão e cache); teste unitário |
| 5 | média | Link inválido liberava a troca de senha da sessão já aberta | Callback capturado antes do SDK; a página exige a sessão do link; E2E |
| 6 | média | Edição nome+papel podia gravar parcialmente | RPC única `team_update_member` (§5.2); pgTAP |

Durante a correção, identifiquei por conta própria que refresh tokens antigos voltariam a valer após uma reativação. Acrescentei o corte de sessões (`sessions_valid_after`), com teste de integração.

### Ciclo 2: 4 apontamentos, todos pertinentes e corrigidos

| # | Sev. | Apontamento | Correção |
|---|---|---|---|
| a | alta | JWT anterior à desativação voltava a valer após a reativação | `session_allowed` aplicado também em `require_actor`; teste de integração |
| b | alta | O corte com `now()` (início da transação) deixava escapar uma sessão aberta durante a espera do lock | `clock_timestamp()` e hook `volatile` com `FOR SHARE` no perfil; sem teste concorrente determinístico (§4) |
| c | média | Callback rejeitado pelo SDK com sessão preexistente do mesmo usuário | Exigência de que o token da sessão seja igual ao do link; E2E com token forjado |
| d | média | Conclusão tardia do logout apagava um novo login | Contingência só para a sessão que iniciou o logout; teste unitário |

O Codex confirmou no ciclo 3 que (a) e (b) ficaram cobertos.

### Ciclo 3 (último): 2 apontamentos médios, corrigidos **sem revisão do Codex**

| # | Sev. | Apontamento | Correção aplicada (não revisada) |
|---|---|---|---|
| c' | média | A igualdade de token não prova que o SDK aceitou o callback: um retorno incompleto com o token da própria sessão aberta liberava a troca | A página exige também o evento do SDK (`SIGNED_IN` para convite, `PASSWORD_RECOVERY` para recuperação) com a sessão do link, emitido só quando o retorno é aceito. Ouvinte registrado logo após `createClient`. Novo caso E2E com o token da própria sessão sem refresh token. Fluxos reais de convite e recuperação continuam passando |
| d' | média | Um logout pendente de A fazia o logout de B ser ignorado pela trava global | Deduplicação por sessão (access token): B pode encerrar a própria sessão enquanto a revogação de A está pendente. Teste unitário |

Os testes afetados foram reexecutados após essas correções (unidade 19/19, E2E 8/8, integração 21/21, pgTAP 45/45).

Pela regra do CLAUDE.md, não há quarto ciclo: **as correções c' e d' ficaram sem revisão do Codex** e dependem da sua aceitação.

### Descartados

Nenhum apontamento foi descartado.

### Divergências Claude × Codex

Nenhuma de mérito. O Codex recomendou, no ciclo 1, "serializar a aplicação no Auth"; optei por eliminar a sincronização (§5.1), o que resolve a causa.

## 7. Pendências para decisão do responsável

1. Aceitar o encerramento da E1 com as correções c' e d' não revisadas pelo Codex (§6, ciclo 3).
2. Decidir sobre a proposta de ajuste de 05 §3 (§5.1): desativação por RPC com hook de token, em vez de função server-side com ban.
3. Validar as interpretações de §5.2 e §5.3.
4. Autorizar, quando for o caso, o commit do trabalho local. Nada foi commitado.
5. Autorizar o início da E2. Não iniciada.
