# Arquitetura e Segurança

**Projeto:** CampusPet · **Versão:** 0.3 — consolidada após segunda revisão documental  
**Data:** 03/12/2026 · **Marco:** 20/12/2026  
**Referências internas:** [SRS](02-requisitos.md), [RN](03-regras-de-negocio.md), [Modelo de dados](04-modelagem-de-dados.md).

## 1. Arquitetura de referência

Uma aplicação web responsiva instalável por instituição, com painel autenticado e portal configurável, backend Supabase/PostgreSQL. Single-tenant por instalação: sem serviço central de autenticação, compartilhamento de dados ou descoberta de instituições. A PWA requer internet para dados. O backend garante regras mesmo se o cliente for modificado. Cloud como caminho piloto; auto-hospedagem documentada e testada separadamente quando viável.

```mermaid
flowchart TD
    U[Gestor / Voluntário] --> W[Painel web responsivo / PWA]
    P[Visitante] --> V[Portal público]
    W --> A[Supabase Auth]
    W --> R[API / RPC autenticadas]
    V --> Q[Projeções públicas e endpoint de interesse]
    R --> D[(PostgreSQL: regras, RLS, auditoria)]
    Q --> D
    R --> S[Storage privado]
    Q --> S
    W --> E[Função administrativa restrita]
    E --> A
```

Proposta de stack: React + TypeScript + Vite, Supabase JS, roteamento e biblioteca de UI acessível conforme legado, manifest e service worker mínimo, testes unitários e E2E. Não fixar versões nem dependências antes de inspecionar `CampusPet` e `CampusPet-mobile`; caso o frontend legado ofereça alternativa sustentável, registrar ADR e justificar. Evitar serviços pagos obrigatórios, servidor de aplicação complexo e duplicação de regras no frontend. Edge Functions (ou backend equivalente auditado) apenas onde necessário para administração Auth, ingestão pública protegida e acesso a imagens públicas condicionado à elegibilidade; RPC PostgreSQL para transações do domínio.

**Decisão E0 (04/12/2026):** aprovada a stack de 09 §6 — TypeScript, React + Vite (SPA), React Router, Tailwind CSS + componentes no padrão shadcn/ui (Radix quando necessário), React Hook Form + Zod, `@supabase/supabase-js` + TanStack Query, Supabase local via CLI/Docker, npm com lockfile e Node.js LTS. Reconstrução sem cópia de código dos legados (só ideias e referências de fluxo/interface). O cache do TanStack Query é limpo no logout, na troca de usuário e na invalidação da sessão, com cancelamento das consultas pendentes.

## 2. Organização proposta do repositório

```text
CampusPet-next/
  README.md
  .claude/CLAUDE.md     # diretrizes do Claude Code
  .env.example
  .gitignore
  docs/                 # sete documentos + guia de implantação
  src/
    app/                # rotas, layouts, providers
    features/           # animals, health, adoptions, finance, approvals, team, reports, settings, portal
    components/         # componentes reutilizáveis
    lib/                # cliente Supabase, helpers, validações compartilháveis
    types/              # tipos gerados do banco e tipos de domínio
  public/               # manifest/ícones base; sem dados privados
  supabase/
    config.jsonc
    migrations/
    functions/
    tests/
    seed.sql            # apenas dados fictícios
  tests/                # integração e E2E
  .github/workflows/    # CI
```

Uma única aplicação; não criar `apps/mobile` neste MVP. Estrutura é sugestão, não inventário de arquivos existentes. `.env.example` apenas placeholders; prefixo público do bundler nunca contém segredo. Dependências fixadas por lockfile, revisão de licenças e CI para lint, tipos, build e testes. Não copiar histórico de dados/credenciais do legado.

## 3. Autenticação e ciclo de contas (RF-01/02)

- Auth por e-mail/senha, convite e recuperação por fluxo oficial do Supabase. Desabilitar cadastro público de equipe; provisionar perfil inativo/ativo explicitamente por procedimento autorizado. Não usar formulário de adoção para criar conta.
- Primeiro gestor provisionado pelo operador da instalação em ambiente administrativo seguro, com perfil correspondente e ação registrada. Sem senha padrão nem endpoint público de bootstrap; documentar recuperação administrativa. Proteger último gestor ativo com transação/bloqueio.
- Gestor solicita convite por função server-side, que valida JWT e perfil ativo atual antes de usar Admin API. Desativação e reativação são feitas por RPC transacional auditada; o *Custom Access Token Hook* do Supabase Auth (`app_private.auth_access_token_hook`) recusa login, aceite de convite, recuperação e renovação sem perfil ativo, e recusa sessões criadas até o corte gravado na desativação (`sessions_valid_after`), inclusive após reativação; o mesmo corte vale na autorização das RPCs e de toda nova superfície protegida, como Storage (decisão do responsável em 04/12/2026; relatório 10 §5). Chave `secret`/`service_role` só no servidor, nunca enviada ao navegador. Operações Auth e PostgreSQL não são uma única transação: criar conta sem acesso até perfil autorizado, idempotência, reconciliação de falhas e bloqueio por padrão. SMTP próprio e URLs de redirecionamento permitidas por instalação; testar e-mail de convite e redefinição, inclusive expiração e replay.
- Fonte de autorização: perfil ativo no banco, não `user_metadata` nem papel informado pelo cliente. Toda operação protegida (inclusive Storage e funções) verifica essa fonte. Desativação bloqueia imediatamente operações subsequentes mesmo com JWT ainda válido; revogar sessões/refresh tokens pelo mecanismo suportado e preservar autoria.
- No logout limpar estado e sessão local; access tokens JWT já emitidos podem continuar válidos até expiração. Configurar vida curta compatível com usabilidade (proposta inicial 15 minutos, validar no ambiente), tratar renovação/expiração e não prometer revogação instantânea de todo JWT. Para ações de alto risco, verificar sessão atual no backend quando necessário. Não armazenar senha, token em URL, logs ou cache; avaliar persistência e XSS. Evitar HTML não sanitizado.

Desativar Supabase Realtime no MVP: `"realtime": { "enabled": false }` no `supabase/config.jsonc` (CLI 3; `[realtime] enabled = false` no antigo `config.toml`) e serviço desabilitado nas configurações do projeto Cloud. Não adicionar tabelas de domínio a publicações Realtime, não criar canais de Broadcast/Presence para dados privados; consultar por requisições autorizadas. Verificar configuração real e acesso de sessões desativadas; não presumir que o JWT de 15 minutos revoga subscrições. Referências: [Realtime Settings](https://supabase.com/docs/guides/realtime/settings), [CLI config](https://supabase.com/docs/guides/local-development/cli/config).

## 4. Superfície de acesso e autorização

Modelo obrigatório: tabelas de domínio em schema privado não exposto pela Data API e schema exposto com RPC/projeções mínimas. Revogar INSERT/UPDATE/DELETE/TRUNCATE de `anon`, `authenticated` e `PUBLIC` sobre tabelas de domínio e técnicas, inclusive grants herdados/default privileges; não expor escrita por views. Toda mutação de domínio passa por RPC tipada transacional auditada, inclusive gestor. Operações Auth/Storage externas têm fluxo servidor autorizado próprio; não são DML de domínio. RLS em tabelas acessíveis por papéis de aplicação, grants/revokes explícitos, sem permissões implícitas a `anon`, `authenticated` ou `PUBLIC`. Funções públicas e autenticadas distintas, incluindo acesso de arquivos. RPCs de mutação que necessitam atravessar grants do cliente usam `SECURITY DEFINER`, com dono dedicado de menor privilégio, `search_path` fixo (preferir vazio e qualificar nomes), autorização explícita em cada chamada, sem SQL dinâmico arbitrário e `EXECUTE` revogado de `PUBLIC` por padrão. Não assumir que RLS protege operações executadas como dono ou role de bypass. Views internas expostas somente se permissões corretas (`security_invoker=true` quando aplicável); para público, retornar campos explícitos e verificar estado atual sem conceder leitura das bases privadas. Testar também GraphQL, REST e RPC que estiverem habilitados.

| Recurso | Anônimo | Voluntário ativo | Gestor ativo |
|---|---|---|---|
| Perfis | Nenhum | Próprio perfil mínimo | Gestão pela função autorizada |
| Animais e saúde internos | Nenhum | Operações RN-02/03/04/05 | Gestão autorizada |
| Publicações | Somente projeção elegível | Consulta e submissão | Publicação direta |
| Solicitações | Envio via endpoint protegido, sem consulta | Leitura mínima e análise | Gestão autorizada |
| Adoções privadas | Nenhum | Submeter; leitura operacional sem PII adicional | Confirmar/consultar |
| Financeiro | Agregados se habilitados | Próprias submissões/resultados e comprovantes próprios autorizados | Registros e estornos por funções |
| Aprovações | Nenhum | Criar/consultar/cancelar próprias pendentes | Decidir/consultar |
| Auditoria | Nenhum | Nenhum geral | Leitura filtrada |
| Configuração | Projeção pública habilitada | Identidade necessária ao painel | Atualização validada |
| Relatórios | Nenhum interno | Dashboard operacional | Consultar/exportar |

Perfil desativado não recebe privilégios internos. Bloqueios públicos valem inclusive para visitantes autenticados sem autorização interna. Não permitir acesso direto a base de adotantes, doadores, comprovantes ou payload de aprovação que revele campos além do necessário. Autor original de adoção ou lançamento confirmado permanece distinto do gestor confirmador (04 §3); a leitura autenticada de comprovante próprio verifica autoria e conta ativa, inclusive após aprovação. Projeção de voluntário não inclui totais financeiros, dados privados de terceiros nem conteúdo de auditoria geral. Usar o documento 03 como matriz normativa; esta tabela é resumo de implementação.

## 5. Fluxo crítico e concorrência

Submissão gera pendência com payload tipado, autor, versões e chave de idempotência. Aprovação valida novamente gestor e entidade atual; bloqueia pendência/entidades em ordem previsível, executa função de domínio, atualiza decisão e insere auditoria dentro de uma transação. Responder sucesso só após commit. Rejeição tem justificativa; cancelamento pendente conforme RN-13. Em conflito, manter estado oficial e informar ao gestor que deve reavaliar. A transação também protege unicidade de adoção ativa e estorno, impede pendências incompatíveis por animal, serializa gestão de último gestor e mantém suspensão após cancelamento/rejeição de óbito. Ver 04 §4.1. Não confiar em validação do cliente; transação não deve incluir chamadas HTTP externas. Idempotência de comandos críticos diretos, aprovações e formulário público: chave UUID por intenção, preservada nos retries, escopo derivado no servidor, fingerprint de operação/payload, resultado mínimo e reserva/efetivação atômicas conforme 04 §4.1. Para comandos autenticados, escopo `user:<UUID de auth.uid()>`; no formulário, escopo fixo `public:adoption_interest` por instalação, UUID aleatório mantido nos retries mesmo com troca de rede, janela de 24 horas, resposta genérica sem PII ou identificador consultável. A deduplicação dos efeitos financeiros e de adoção efetivada deve permanecer durável. Fingerprint protegido por HMAC quando houver dados pessoais. Rate limit independente, não usar IP para idempotência; revalidar autorização em reenvios autenticados. Não registrar token ou payload pessoal integral no log.

## 6. Arquivos e publicação

Retirada de foto interna (B-36): a função `animal-photos` recebe o pedido do gestor (`POST` JSON com o id e o motivo), chama a RPC `animal_photo_retire` com o JWT do próprio chamador (gestor ativo, transação com a marca de retirada, a saída da publicação fora da vitrine e da capa, e a auditoria) e só depois remove o objeto com a chave de servidor. Se a remoção falhar, a foto já está inacessível e a limpeza de órfãos remove o arquivo (motivo `retired_photo`); repetir o pedido refaz a remoção sem nova auditoria. Listagem, leitura pelo proxy, envio e decisão de publicação e emissão de URL pública ignoram ou recusam foto retirada. A leitura pelo proxy confere o acesso antes e de novo depois de baixar o arquivo, para que uma retirada confirmada durante o download não deixe a resposta sair; uma resposta já enviada antes da retirada não pode ser revogada.

 identidade institucional também com entrega controlada, exceto ícones estáticos sem dados. Caminhos aleatórios, sem nomes pessoais; validar tamanho, MIME real, assinatura de arquivo e propriedade no servidor. Fotos/logotipo JPEG/PNG até 5 MB; comprovantes JPEG/PNG/PDF até 10 MB, conforme proposta RN-18. Cliente redimensiona e remove EXIF antes do upload; servidor confirma tipo real/assinatura, tamanho, dimensões e ausência de metadados sensíveis, reprocessando ou rejeitando o arquivo quando necessário; não renderizar SVG ou HTML arbitrário; downloads PDF tratados como anexos. Restringir upload e leitura de acordo com matriz. Não gravar URLs assinadas persistentes. Arquivo enviado e transação SQL são separados: fluxo temporário, confirmação de metadados, limpeza de órfãos com segurança.

Para fotografias da vitrine, usar bucket privado e URLs assinadas com validade de exatamente 300 segundos. Endpoint server-side emite em lote apenas para fotos aprovadas de animais atualmente elegíveis, verificando portal/vitrine e snapshot; não aceita caminho arbitrário do cliente. Revalidar elegibilidade antes de emitir; não emitir nova URL após retirada; tratar concorrência com consulta/autorização consistente e verificar estado novamente antes da resposta. Retirar perfil imediatamente da projeção, sem prometer revogação de URL anteriormente emitida: links podem funcionar até expirar, além de cópias já baixadas. Não gravar URLs assinadas no banco, logs, analytics ou cache PWA. Respostas de emissão e imagens com cache desabilitado ou TTL limitado à validade restante, verificar CDN/navegador. Documentos privados, comprovantes e fotos internas usam leitura autenticada com autorização atual via Storage/RLS ou proxy protegido, sem URLs reutilizáveis assinadas nem cache persistente para conteúdo privado. Testar conta desativada com JWT válido, acesso direto por path e expiração de URLs públicas. A foto de capa do portal (B-23) segue o mesmo endpoint e as mesmas regras: o cliente pede apenas "a capa", sem informar caminho nem identificador; o servidor resolve a capa efetiva (portal e vitrine ativos, publicação publicada, elegível e na versão escolhida, foto ainda pertencente a ela), assina por 300 segundos e revalida antes de responder; sem capa válida, responde vazio e o portal usa a capa padrão. A configuração pública da aparência não inclui identificadores internos de animal ou foto; o link assinado da capa usa o mesmo caminho de objeto das demais fotos da vitrine. A lista de fotos candidatas é restrita ao gestor. Referências: [Signed URLs](https://supabase.com/docs/guides/storage/security/signing-keys), [Storage access control](https://supabase.com/docs/guides/storage/security/access-control).

Logotipo: bucket privado `institution-brand` (nome técnico proposto) e caminho aleatório versionado; endpoint de identidade pública só retorna marca institucional se `portal_enabled = true`, independentemente de `institution_enabled` (RN-17); não emitir novos acessos públicos ao logo quando o portal estiver desativado; painel/login e manifest de instalação usam fallback de marca neutra quando portal desativado, painel autenticado pode obter logo institucional. Não expor URL privada permanente nem cachear logo dinâmico no service worker. Ícones genéricos podem ser assets estáticos. Configuração pública nunca inclui contatos não autorizados.

## 7. Formulário público, privacidade e segurança web

Endpoint recebe somente animal publicado, nome, e-mail/telefone e mensagem opcional, aceite/versão do aviso de finalidade quando aplicável (não presumir que consentimento seja a única base legal). Validar limites, normalizar entradas, rate limit persistente no servidor por origem pseudonimizada e instalação, honeypot e validação de esquema (sem CAPTCHA obrigatório); limiares configuráveis, resposta 429 genérica, retenção curta e contagem atômica conforme 04 §4.1; resposta mínima sem expor contatos. Bloquear acesso direto de inserção anônima que contorne proteção. Em caso de chave administrativa no endpoint, não permitir operação genérica nem confiar em IDs arbitrários; usar função dedicada, escopo mínimo, transação e registro redigido. Não expor segredos em erros. CORS restrito às origens necessárias, HTTPS, CSP, proteção XSS/CSRF de acordo com autenticação escolhida, headers de segurança, validação de URLs e dependências.

A organização administra seus dados e deve definir finalidades, base legal, aviso, contato de privacidade, retenção de interessados/adotantes/doadores, acesso e correção/exclusão quando aplicável, backups e resposta a incidentes. Não incluir CPF, documentos ou dados sensíveis no formulário inicial. Dados reais jamais em seeds, prints, issues ou logs compartilhados. Auditoria guarda diferenças necessárias, não cópias integrais de PII; procedimento administrativo restrito para anonimização/retificação e retenção, preservando fatos e obrigação de guarda aplicável. Validar política com instituição; este documento não equivale a parecer de conformidade LGPD.

## 8. PWA e cache (RNF-06)

`/manifest.webmanifest` servido com `Cache-Control: no-cache, must-revalidate`, excluído do precache e revalidado pela rede; alterações podem ser reconhecidas em tempos diferentes pelos navegadores/OS, sem promessa de atualização imediata da PWA instalada. Manifest com nome/ícones, `start_url`, `scope`, `display: standalone` e cores; personalização dinâmica dentro do suporte do navegador, fallback com marca padrão. HTTPS em implantação. Service worker com cache versionado **apenas** para assets estáticos públicos explicitamente listados (JS/CSS, ícones base e shell sem dados); estratégia network-only para API/Auth/Storage, formulário, relatórios e respostas dinâmicas de portal e painel. `Cache-Control: no-store` nas respostas sensíveis; não manter prontuários, dados pessoais ou operações pendentes em IndexedDB/Cache API. Offline mostra indisponibilidade, sem registro em fila. Logout limpa memória/estado/armazenamento de sessão e caches indevidos; testar troca de conta em dispositivo compartilhado e atualização de service worker. Não prometer instalação idêntica em todos os navegadores; demonstrar pelo menos um compatível (proposta Android Chrome), orientar instalação manual quando suportada e validar desktop/mobile.

## 9. Configuração, migrações e operação

Separar ambiente local, homologação e produção. CLI Supabase e Docker no desenvolvimento; migrações SQL versionadas e seeds fictícios. Fazer reset somente em banco descartável local; nunca em produção. Aplicar migrações em homologação, revisar SQL e backup antes de atualizar instalação real. Cloud: criar projeto próprio, configurar Auth/SMTP, URLs, buckets, políticas, funções e ambiente web HTTPS. Self-hosted: documentar versão, Docker, proxy, TLS, SMTP, persistência, secrets, atualização, monitoramento, backup e restauração. Não afirmar suporte comprovado sem teste. Backups de banco e objetos são componentes distintos: testar restauração coerente, incluindo metadados/arquivos, configuração de Auth e procedimentos de recuperação conforme plataforma. Guardar cópias criptografadas com acesso restrito e definir periodicidade/retenção com a organização. Não depender do plano gratuito para prometer capacidade ou disponibilidade.

## 10. Plano mínimo de verificação

| Teste | Resultado necessário |
|---|---|
| RLS/grants negativos | visitante, voluntário e desativado não leem/escrevem dados indevidos via API/Storage/RPC |
| Escalonamento | alteração de papel, autor, status, campo protegido ou ID por cliente é negada |
| Concorrência | duas aprovações, duas adoções ou dois estornos simultâneos produzem no máximo um efeito |
| Integridade | falha de auditoria/validação desfaz decisão e efeito SQL |
| Publicação | perfil e novas URLs deixam de ser servidos após perda de elegibilidade; links emitidos expiram em 300 s; configuração desativada bloqueia novos acessos |
| Abuso | formulário inválido, excesso de requisições e tentativa de inserir direto são bloqueados |
| Sessão | desativação com token existente bloqueia operações e Storage autenticado; Realtime desativado e sem subscrições; logout elimina estado local; convite/redefinição testados |
| PWA | instalação, atualização, offline, cache e mudança de usuário sem vazamento |
| Instalação | banco limpo + migrações + seed + app funcionam; backup/restauração em homologação antes de uso real |

## 11. Referências técnicas e decisões em aberto

Documentação oficial consultada em 03/12/2026: [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [segurança da API](https://supabase.com/docs/guides/api/securing-your-api), [funções PostgreSQL](https://supabase.com/docs/guides/database/functions), [views](https://supabase.com/docs/guides/database/views), [sessões](https://supabase.com/docs/guides/auth/sessions), [logout](https://supabase.com/docs/guides/auth/signout), [SMTP](https://supabase.com/docs/guides/auth/auth-smtp), [URLs assinadas](https://supabase.com/docs/guides/storage/security/signing-keys), [migrações](https://supabase.com/docs/guides/local-development/database-migrations), [PWA instalável](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable), [cache PWA](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching).

Ainda validar stack, versões, implementação dos mecanismos obrigatórios de schema/grants/RPC, sessões, SMTP, limiares antispam, retenção e metas de desempenho após inspeção do legado. Estratégia de mídia pública de 300 s e antispam sem CAPTCHA obrigatório estão decididas; não reabrir sem ADR aprovado. Nenhuma política, função ou implantação foi executada nesta etapa. Registrar ADRs para decisões técnicas relevantes e desvios aprovados.
