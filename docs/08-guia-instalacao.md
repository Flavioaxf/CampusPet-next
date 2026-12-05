# Guia de Instalação e Operação

**Versão:** 0.3 — procedimento proposto, ainda não executado  
**Marco:** 20/12/2026 (sujeito à confirmação da professora)  
**Referências:** [Arquitetura e segurança](05-arquitetura-e-seguranca.md), [Plano de implementação](07-plano-de-implementacao.md).

Este guia destina-se ao mantenedor técnico. Não é uma instrução de produção verificada. E1 deve fixar versões e scripts; E7 deve registrar instalação limpa, testes e limitações. O piloto usa dados sintéticos e uma instância independente por instituição.

## 1. Pré-requisitos e ambientes

Git, Node.js e gerenciador de pacotes fixados em E0/E1; Supabase CLI compatível com a versão registrada, Docker em execução e acesso autorizado ao repositório privado. Para piloto Cloud: projeto Supabase dedicado, hospedagem HTTPS, SMTP e acesso administrativo. Separar ambiente local, piloto e produção; nunca compartilhar segredos ou dados reais entre eles. Desenvolvimento, teste e piloto usam credenciais válidas exclusivas de cada ambiente, isolado da produção e com dados exclusivamente sintéticos. URL do projeto e chave publicável são configuração do cliente e podem ir para o bundle (§2). Segredos de CLI, banco, SMTP, HMAC e chaves administrativas (`secret`/`service_role`) ficam em armazenamento seguro fora do repositório, nunca são versionados nem expostos, e cada operação remota depende de autorização explícita do responsável pelo projeto (07 §3).

## 2. Configuração local

Após E1 criar scaffold, lockfile, migrations e scripts:

1. Clonar o repositório autorizado (`git clone https://github.com/Flavioaxf/CampusPet-next.git`), acessar sua raiz e verificar branch e `git status`.
2. Instalar dependências pelo lockfile com o gerenciador escolhido; por exemplo, `npm ci` se npm for confirmado. Conferir versões e scripts reais em `package.json`.
3. Conferir `supabase/config.jsonc` (formato do Supabase CLI 3; equivale ao antigo `config.toml`), incluindo `"realtime": { "enabled": false }`. Executar `supabase start` com Docker ativo. Consultar `supabase status` localmente; não copiar chaves administrativas para logs ou issues.
4. Aplicar migrações locais e seed exclusivamente fictícia. Se necessário em banco descartável local, `supabase db reset --local` (confirmar suporte na versão fixada); nunca executar reset remoto. Validar que o destino é local antes de executar comandos.
5. Copiar `.env.example` para `.env.local` ou o arquivo de configuração adotado, preencher URL e chave pública locais. Provisionar primeiro gestor conforme §4. Usar capturador de e-mail local ou SMTP de teste configurado; validar convite e recuperação.
6. Executar scripts reais de dev, lint, tipos, build e testes unitários/integração/E2E definidos em E1. Não presumir que `npm run dev` ou outro script exista antes de verificar. Registrar comandos e resultados.

### 2.1 Comandos verificados em E1

Verificados em 04/12/2026 numa estação Windows 11 (Git Bash/PowerShell) com Node.js 26.13.0 LTS, npm 11.20.0, Docker Desktop 29.9.3 e Supabase CLI 3.5.0 (dependência de desenvolvimento, executada por `npx supabase`). Todos os comandos atuam no stack **local**; nenhum acessa ambiente remoto.

| Passo | Comando | Resultado verificado |
|---|---|---|
| Dependências | `npm ci` | instala as versões fixadas no `package-lock.json` |
| Subir stack local (Docker ativo) | `npx supabase start -x imgproxy,vector,logflare` | aplica as migrações de `supabase/migrations`; Realtime não sobe |
| Configurar cliente | copiar `.env.example` para `.env.local` e preencher com `API_URL` e `PUBLISHABLE_KEY` de `npx supabase status -o env` | somente URL e chave publicável no bundle |
| Recriar banco local descartável | `npm run db:reset` (`supabase db reset --local`) | apaga e recria apenas o banco local |
| Tipos do banco | `npm run db:types` | regenera `src/types/database.ts` |
| Aplicação | `npm run dev` | Vite em `http://127.0.0.1:5173` |
| Qualidade | `npm run lint`, `npm run typecheck`, `npm run build` | sem erros |
| Testes unitários | `npm test` | Vitest (jsdom) |
| Testes de banco | `npm run test:db` | **reseta o banco local** e executa pgTAP |
| Testes de integração | `npm run build` e depois `npm run test:integration` | **reseta o banco local**; REST/RPC/Auth/função com token real por papel |
| E2E | `npx playwright install chromium` (uma vez) e `npm run test:e2e` | **reseta o banco local**; sobe o Vite se necessário |
| Parar | `npx supabase stop` | encerra os contêineres locais |

E-mails locais (convite e recuperação) são capturados pelo Mailpit em `http://127.0.0.1:54324`. O Studio local fica em `http://127.0.0.1:54323`. Os testes de banco, integração e E2E criam usuários sintéticos com senhas aleatórias mantidas só em memória.

O controle de acesso depende do *Custom Access Token Hook* `app_private.auth_access_token_hook`, ativado em `supabase/config.jsonc` (`auth.hook.custom_access_token`): sem ele, contas desativadas ou sem perfil voltariam a obter sessão. Alterar `config.jsonc` exige `npx supabase stop` e novo `start`. No piloto Cloud, o hook deverá ser habilitado nas configurações de Auth do projeto (Auth Hooks → Postgres function) antes de liberar acesso; esse passo ainda não foi executado (07 §3).

### Variáveis de ambiente

Exemplo **documental** para stack Vite proposta; criar o `.env.example` efetivo somente após confirmação da stack. Todos os valores abaixo são placeholders.

```dotenv
VITE_SUPABASE_URL=https://SEU-PROJETO.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=CHAVE_PUBLICA_DO_PROJETO
```

Chaves `secret`/`service_role`, segredo HMAC de rate limit, credenciais SMTP e senha do banco pertencem exclusivamente ao ambiente servidor/CLI. Nunca prefixar segredo com `VITE_`, incluir em bundle ou commitar `.env.local`. Usar os nomes de secrets realmente implementados e provisionamento seguro da plataforma. `.gitignore` deve excluir arquivos de segredos, mantendo apenas exemplos sem valores reais. Identidade institucional pertence à configuração do banco, não ao build.

### 2.2 Acréscimos verificados em E2

Verificados em 04/12/2026 no mesmo ambiente de §2.1, somente no stack local.

- A E2 acrescenta a migração `20261204000300_animals_health.sql` (aplicada por `start`, `db:reset` e pelos scripts de teste) e a Edge Function `animal-photos`. **Depois de criar ou renomear uma Edge Function, reinicie o stack** (`npx supabase stop` e `npx supabase start -x imgproxy,vector,logflare`); sem isso a função responde 404 `Function not found`.
- O bucket privado `animal-photos` (5 MB, JPEG/PNG) é criado pela migração e **não tem política em `storage.objects` para clientes**: envio e leitura de fotos internas passam pela função `animal-photos`, que revalida conta ativa e corte de sessão a cada requisição e usa a chave de servidor só depois disso. Não crie políticas de leitura nesse bucket: elas permitiriam emitir URL assinada reutilizável.
- Allowlist de origens CORS das funções `team-admin` e `animal-photos`: variável `APP_ALLOWED_ORIGINS` (lista separada por vírgulas), padronizada na E3. O nome da E1, `TEAM_ADMIN_ALLOWED_ORIGINS`, continua aceito só como alternativa de compatibilidade quando `APP_ALLOWED_ORIGINS` não está definida. Sem nenhuma das duas, valem as origens locais `http://127.0.0.1:5173` e `http://localhost:5173`.
- O teste E2E de fotos usa o canvas do Chromium; o cliente remove do cabeçalho JPEG os segmentos APPn/COM (inclusive o perfil ICC sRGB que o navegador insere) antes do envio, pois o servidor recusa metadados.

### 2.3 Acréscimos verificados em E3

Verificados em 04/12/2026 no mesmo ambiente de §2.1, somente no stack local.

- A E3 acrescenta a migração `20261204000400_approvals_adoptions.sql`, aplicada por `start`, `db:reset` e pelos scripts de teste. Não há Edge Function nova; a pasta `_shared` ganhou `origins.ts`, de uso interno. O stack não precisa ser reiniciado.
- Ao ser aplicada, a migração gera no próprio banco um segredo aleatório de 32 bytes (`app_private.installation_secrets`). Ele é usado no HMAC das chaves de idempotência. Não é versionado nem lido pelos papéis da API e muda a cada `db reset`. Por isso as chaves de idempotência de uma instalação não valem em outra.
- Os testes de integração da E3 preparam solicitações de interesse pela função interna `app_private.adoption_request_receive`, executada com `docker exec` no contêiner `supabase_db_<project_id>` do stack local (`tests/support/local-sql.ts`). O endpoint público fica para a E5. Docker e o stack local precisam estar ativos.
- Regenere os tipos após alterar RPCs: `npm run db:types` (o arquivo gerado não passa pelo Prettier).

### 2.4 Acréscimos verificados em E4

Verificados em 04/12/2026 no mesmo ambiente de §2.1, somente no stack local.

- A E4 acrescenta a migração `20261204000500_finance.sql` e a Edge Function `financial-attachments` (comprovantes). Como é uma função nova, **reinicie o stack depois de aplicar a mudança** (`npx supabase stop` e `npx supabase start`). Sem isso, a função responde 404 `Function not found`: o runtime fixa a lista de funções na partida, e `docker restart` só do contêiner de funções não resolve.
- O bucket privado `financial-attachments` (10 MB; JPEG, PNG e PDF) é criado pela migração e **não tem política em `storage.objects` para clientes**. Envio e leitura passam pela função, que revalida a conta ativa e a sessão a cada requisição e entrega o arquivo sempre como anexo (`Content-Disposition: attachment`, `nosniff`, CSP `sandbox`, `no-store`). Não crie políticas nesse bucket nem gere URL assinada.
- A função usa a mesma allowlist de origens (`APP_ALLOWED_ORIGINS`) das demais.
- Não há saldo inicial, conta bancária nem integração de pagamento. Categorias financeiras são criadas pelo gestor na interface (Financeiro → Categorias); a seed não traz categorias.
- Regenere os tipos (`npm run db:types`) depois de alterar RPCs financeiras.

### 2.5 Acréscimos verificados em E5

Verificados em 05/12/2026 no mesmo ambiente de §2.1, somente no stack local.

- A E5 acrescenta a migração `20261204000600_portal.sql` e três Edge Functions públicas: `portal-interest` (formulário de interesse), `portal-photos` (URLs assinadas de 300 s) e `institution-brand` (logotipo). São funções novas: **reinicie o stack** (`npx supabase stop` e `npx supabase start`). Depois de só editar o código de uma função existente, `docker restart supabase_edge_runtime_<project_id>` basta.
- As três funções aceitam visitantes sem conta, por isso estão com `verify_jwt = false` no bloco `functions` de `supabase/config.jsonc`. Cada uma faz a própria autorização: as RPCs de servidor (`portal_rate_hit`, `portal_interest_receive`, `portal_photo_paths`, `portal_logo`) só aceitam a chave de servidor, que fica dentro da função. A rota de equipe do logotipo e o envio exigem sessão de gestor.
- Visitantes sem conta (papel `anon`) executam somente `portal_config`, `portal_showcase`, `portal_animal_get` e `portal_transparency`. Todas recusam com `portal_unavailable` quando a seção correspondente está desligada.
- O bucket privado `institution-brand` (5 MB, JPEG/PNG) não tem política para clientes, como os demais. Objetos novos de fotos e logotipo são gravados com `cache-control: max-age=0`.
- Variáveis das funções (opcionais no stack local):
  - `APP_PUBLIC_API_URL`: base pública usada para reescrever as URLs assinadas. Padrão local: `http://127.0.0.1:54321`, quando a função enxerga o gateway interno `kong`.
  - `APP_TRUSTED_PROXY_HOPS` (1–5, padrão 1): quantos proxies confiáveis acrescentam entradas ao fim de `X-Forwarded-For`. A origem do rate limit é a entrada nessa posição, contada do fim; as entradas iniciais podem ser forjadas pelo cliente. Conferir no piloto Cloud antes de liberar o portal (A-08).
  - `APP_ALLOWED_ORIGINS`: a mesma allowlist de CORS das demais funções.
- Rate limit persistente do formulário: 10 tentativas por origem e 300 por instalação a cada 600 s (`app_private.public_rate_limit_rules`). Toda tentativa conta, inclusive inválida ou com honeypot. O segredo HMAC que pseudonimiza a origem é gerado pela migração e muda a cada `db reset`. Para ajustar os limites no stack local:

  ```powershell
  docker exec supabase_db_campuspet-next psql -U postgres -c "update app_private.public_rate_limit_rules set max_hits = 10 where scope = 'origin';"
  ```

- Fuso institucional: definido em Configurações (padrão `America/Fortaleza`, 03 RN-12). Substitui o fuso provisório `America/Sao_Paulo` em todas as validações de data.
- O portal nasce **desligado**: todas as seções públicas começam desativadas, e o gestor as liga em Configurações → Seções públicas.

#### Dados de demonstração (somente local)

```powershell
npm run demo:seed
```

O script recusa qualquer destino que não seja o stack local e **reseta o banco local**. Depois cria, pelas mesmas RPCs e funções da aplicação, dados fictícios:

- gestora e dois voluntários;
- identidade institucional, com logotipo e todas as seções ligadas;
- animais com fotos geradas, eventos de saúde e publicações;
- interesses enviados pelo formulário público;
- uma adoção, um óbito e propostas de voluntários (publicação e despesa com comprovante PDF);
- categorias, lançamentos, doação material e um estorno.

As senhas são aleatórias e ficam apenas em `.demo-credentials.local`, arquivo ignorado pelo Git e nunca impresso no terminal. Com `npm run dev`, o portal fica em `http://127.0.0.1:5173/` e o painel em `http://127.0.0.1:5173/login`. Os testes E2E também resetam o banco e apagam a demonstração; rode `npm run demo:seed` de novo depois deles.

## 3. Implantação piloto Supabase Cloud

1. Criar projeto próprio, sem reutilizar instalação de outra organização. Registrar ref e região em configuração administrativa não pública. Conferir limites do plano.
2. Com autorização explícita, autenticar a CLI (`supabase login`), vincular ao projeto piloto (`supabase link --project-ref <ref-do-piloto>`), verificar ref ativa e migrations; revisar SQL e backup. Usar `supabase db push --remote --dry-run` e `supabase db push --remote` se suportados pela versão fixada; conferir `--help` antes de executar. Não enviar seed fictícia para produção. Nunca usar `db reset --remote`.
3. Criar/configurar buckets privados e implantar Edge Functions autorizadas usando comandos verificados (`supabase functions deploy <nome>`; em E2: `team-admin` e `animal-photos`; em E4: `financial-attachments`; em E5: `portal-interest`, `portal-photos` e `institution-brand`, com `verify_jwt` desligado só nessas três; conferir que os buckets `animal-photos`, `financial-attachments` e `institution-brand` continuam sem políticas para clientes), secrets no painel/CLI, schemas/grants/RLS e RPCs conforme documento 05. Desabilitar Realtime no painel e localmente; conferir ausência de publicação de domínio e testar subscrições bloqueadas.
4. Em Auth, desabilitar autocadastro público da equipe, configurar Site URL e allowlist restrita de redirect URLs (incluindo recuperação e convite), expiração JWT proposta de 15 minutos e SMTP próprio. **Habilitar o Custom Access Token Hook** (Auth Hooks → Postgres function `app_private.auth_access_token_hook`) antes de liberar acesso e testar que conta desativada não entra nem renova sessão (checklist obrigatório de E7). Configurar host/porta/TLS, usuário, senha e remetente verificado conforme provedor; testar convite, reset, expiração e erros com contas sintéticas. Não divulgar segredos nem confiar em redirecionamentos arbitrários.
5. Configurar frontend com URL/chave pública do piloto, executar build verificado, hospedar em HTTPS e validar rotas SPA, headers/CSP, manifest e service worker. Configurar origem CORS e políticas de cache de acordo com 05. Provisionar gestor e configurar marca institucional, fuso e seções públicas inicialmente desativadas.
6. Rodar T01–T13 aplicáveis do documento 07. Habilitar portal/formulário somente após testes negativos de autorização, antiabuso e mídia. Se testes mínimos falharem, manter demonstração restrita com dados sintéticos. Não declarar prontidão para produção.

## 4. Bootstrap administrativo

Procedimento a implementar em E1: administrador de infraestrutura autorizado cria/convida conta no Supabase Auth pela via administrativa, sem senha fixa no Git. Backend/rotina administrativa dedicada verifica UUID existente e estabelece `profiles` como gestor ativo sob lock administrativo e auditoria; operação de bootstrap idempotente, executável apenas enquanto não houver gestor ativo em instalação nova. Perfil inexistente/inativo não tem privilégios de domínio. Não oferecer endpoint público de bootstrap nem permitir que `user_metadata` defina papel. Em falha entre Auth e PostgreSQL, manter acesso negado e reconciliar; registrar evidência sem segredos. **Comando verificado em E1 (stack local, 04/12/2026):**

```bash
npm run admin:bootstrap -- --local --email gestor@exemplo.test --name "Gestor Exemplo"
```

- `--local` lê a URL e a chave `service_role` de `npx supabase status -o env` e só aceita `127.0.0.1`/`localhost`. A chave nunca é impressa. Em ambiente autorizado (piloto), definir `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` e `SITE_URL` no ambiente do operador, fora do repositório, e omitir `--local`; **esse uso remoto ainda não foi executado** e depende de autorização (07 §3).
- Fluxo: (1) `admin_bootstrap_status` verifica se a instalação está aberta, sem criar contas se não estiver; (2) convite pela Admin API do Auth com redirecionamento para `/convite` (nenhuma senha fixa); (3) `admin_bootstrap_first_manager` cria o perfil de gestor ativo sob o lock de `admin_control` e registra auditoria.
- Resultado esperado: JSON com `status: "bootstrapped"` e e-mail de convite. Repetir para o mesmo e-mail retorna `already_bootstrapped` (idempotente; o Auth reenvia o convite se a senha ainda não foi definida). Com a instalação já inicializada, outro e-mail é recusado sem criar conta.
- Reconciliação: se o Auth criar a conta e o perfil falhar, a conta fica sem acesso; repetir o mesmo comando localiza a conta pelo e-mail e conclui o bootstrap.
- Permissões: as RPCs administrativas só são executáveis por `service_role`; `anon` e `authenticated` não têm acesso (verificado por pgTAP e integração). Após sucesso, validar login, gestão de equipe e proteção do último gestor. Recuperação extraordinária de gestor exige autorização e procedimento de infraestrutura documentado, não elevação via frontend.

## 5. Manutenção de arquivos e limpeza de órfãos

Uploads temporários recebem caminhos aleatórios, prazo de vinculação e metadados verificados. Rotina administrativa identifica objetos antigos sem referência em fotos, publicação, comprovantes, anexos de pendência ou marca; inclui referências indiretas e operações ainda em andamento. Primeiro gerar dry-run com contagem e identificadores técnicos, sem PII. Após período de carência configurado e aprovação, bloquear/revalidar referências antes de remoção pela API Storage; coordenar com fluxo de vinculação para impedir corrida. Não apagar diretamente linhas de `storage.objects` nem objetos referenciados. Registrar resultado, falhas e retry idempotente. Testar em piloto com objetos ativos, temporários e órfãos; usar backup antes de limpeza real. E1–E7 definem rotina, período e mecanismo de agendamento (manual inicialmente aceitável).

## 6. Privacidade e anonimização administrativa

Gestor acessa ação restrita para registros encerrados, sujeita à política institucional e à autorização aplicável. Conferir identidade e finalidade do pedido fora do sistema quando necessário; avaliar retenção/obrigações de guarda, localizar dados em solicitações, adoções, doações, perfis encerrados, anexos e payloads. Pré-visualizar o que será anonimizado, exigir justificativa e confirmação, usar RPC autorizada e auditada; remover ou generalizar campos pessoais que não precisam ser mantidos, preservar IDs, autoria técnica, valores e fatos históricos. Não copiar PII para evento de auditoria, razão de decisão, fingerprint ou resposta idempotente. Anexos e logs seguem processo seguro de retenção e limpeza; backups expiram conforme política, restauração deve reaplicar registros de anonimização quando necessário. Não excluir último gestor nem romper FKs. Testar negativas por perfil, preservação de histórico e ausência de PII residual indevida. Procedimento não substitui análise de LGPD da instituição.

## 7. Atualizações, backup e restauração

Antes de atualização, registrar versão do app, migrations, configuração e momento de corte; criar backup consistente e criptografado do banco (inclusive dados de Auth conforme recursos da plataforma) e cópia dos bytes de Storage, não só metadados. Preservar configurações/segredos separadamente com acesso restrito. Definir periodicidade, retenção e responsáveis com a instituição; não presumir que o plano gratuito oferece todas as opções de backup. Validar integridade e restaurar em ambiente isolado antes de aplicar migrations revisadas no piloto/produção. Verificar contagem de registros, vínculos de objetos, RLS, gestor, Auth, funções, login e operação de domínio; não reusar segredos de produção no teste. Registrar tempo, perdas e procedimento de recuperação. Atualização falha exige plano de restauração ou migração corretiva, nunca reset remoto. E7 deve testar restauração de dados sintéticos e registrar comandos reais; antes de uso real validar política institucional completa.

## 8. Auto-hospedagem e publicação

Auto-hospedagem continua objetivo arquitetural, mas o guia completo e sua validação podem ser posteriores ao marco de 20/12. Exige versões compatíveis, Docker/serviços, proxy TLS, SMTP, persistência, secrets, monitoramento, atualizações, backup e restauração. Não afirmar suporte testado sem evidência. Repositório permanece privado até autorização de publicação, revisão de titularidade/créditos e dependências, histórico de segredos, segurança e privacidade. MIT é licença pretendida, não efetivada.

## 9. Referências técnicas e pendências

- [Supabase CLI](https://supabase.com/docs/reference/cli/introduction) e [fluxo local/remoto](https://supabase.com/docs/guides/local-development/cli-workflows).
- [Realtime Settings](https://supabase.com/docs/guides/realtime/settings) e [CLI config](https://supabase.com/docs/guides/local-development/cli/config).
- [SMTP](https://supabase.com/docs/guides/auth/auth-smtp), [Storage access control](https://supabase.com/docs/guides/storage/security/access-control), [Edge Functions](https://supabase.com/docs/guides/functions/deploy).

Pendente: E0/E1 fixar stack, versões, scripts, nomes de buckets e funções, secrets, bootstrap, limites de abuso, retenção e provedores. E7 executar e registrar instalação local/Cloud, smoke tests, limpeza e restauração. Não há ambiente validado nem comandos específicos do CampusPet executados nesta revisão documental.
