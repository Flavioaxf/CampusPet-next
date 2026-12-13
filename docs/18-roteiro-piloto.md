# 18 — Roteiro do piloto Supabase Cloud com dados sintéticos (E7)

**Situação:** elaborado com autorização do responsável em 11/12/2026 e **executado em 11 e 12/12/2026**, com dados sintéticos, fases 1 a 8. Em 12/12/2026, 8.3 teve duas simulações com zero itens, a segunda depois da semente do T12 (docs/16, P15.14). Resultados, desvios e achados: docs/16, Parte 15. Os passos abaixo já incorporam as correções que o piloto mostrou. A criação de recursos, os custos e cada operação remota dependem de aprovação posterior do responsável, dada no chat para a operação e o ambiente específicos (CLAUDE.md; 07 §3; 08 §1 e §3).

**Base:** guia de instalação (08 §3, §4, §5 e §7), matriz de aceite (docs/17) e código da `develop` no merge `3d99e75`.

**Regras que valem em todos os passos:**
- somente dados sintéticos: nomes fictícios e e-mails sob controle do responsável ou do domínio `exemplo.test` quando não precisarem receber mensagem; fotos só de animais, conferidas antes do envio (na execução houve uma exceção por engano, uma foto com rosto real; docs/16, P15.3);
- nunca `db reset` remoto;
- segredos (senha do banco, chave `service_role`/`secret`, credenciais SMTP, chaves S3) ficam no gerenciador de senhas do responsável, nunca em arquivos versionados, logs, capturas de tela ou relatórios. Só a URL do projeto e a chave publicável vão para o build;
- evidências sem segredo, token ou dado pessoal. Em capturas de tela, ocultar tokens e chaves;
- se um teste mínimo falhar, o piloto continua restrito, com dados sintéticos, e a falha é registrada antes de qualquer correção (CLAUDE.md);
- não declarar prontidão para produção nem uso com dados reais.

## 1. O que o responsável precisa providenciar

| # | Item | Para quê | Observações |
|---|---|---|---|
| P1 | **Projeto Supabase Cloud dedicado ao piloto**, com você como proprietário | banco, Auth, Storage e Edge Functions do piloto | Região sugerida: São Paulo, pela latência. Conferir no painel, antes de criar, o plano escolhido: limites, custo e se há backup gerenciado. O roteiro não depende do backup gerenciado. No plano gratuito, o projeto pode ser pausado por inatividade. Guardar a senha do banco no gerenciador de senhas. |
| P2 | **Ambiente separado para a restauração** | provar o backup sem tocar no piloto | Duas opções, à sua escolha: (a) um segundo projeto Cloud, mais fiel, com custo conforme o plano; (b) um stack local dedicado, sem custo, separado da demonstração e do isolado de testes. Nos dois casos, ele é descartável. |
| P3 | **Hospedagem HTTPS da aplicação** | servir o build da PWA | Precisa de: certificado HTTPS válido, regra de rota SPA (toda rota sem arquivo volta para `index.html`) e cabeçalhos por caminho (08 §2.7). Exemplos que atendem: Cloudflare Pages, Netlify, Vercel. Um subdomínio do próprio provedor basta. |
| P4 | **Provedor SMTP com remetente verificado** | convites e recuperação de senha (T01) | Host, porta, TLS, usuário, senha e remetente. Conferir o limite de envio por hora do provedor. |
| P5 | **Caixa de e-mail de teste sob seu controle** | receber convites e recuperações | De preferência com 3 endereços (ou apelidos): gestor, voluntário e uma conta para desativação. Não usar endereços de terceiros. |
| P6 | **Celular Android com Chrome e TalkBack**, mais **duas redes diferentes** (por exemplo, Wi-Fi e dados móveis) | instalação, acessibilidade, medição na rede real e troca de rede no formulário (T05, T11, T12) | O mesmo aparelho dos testes da E6 serve. |
| P7 | **Gerenciador de senhas** | guardar os segredos do piloto | Os segredos são digitados por você no painel ou no terminal; o Claude nunca os lê nem os grava. |
| P8 | **Máquina do operador** com Node.js, Supabase CLI 3.5.0 (`npx supabase`) e Docker | migrações, deploy das funções, bootstrap e backup | A estação usada na E1–E7 atende. |
| P9 | **Decisões e autorizações prévias** (abaixo) | destravar passos que hoje não têm código ou definição | Cada uma pede uma decisão sua; nenhuma foi tomada neste documento. |

**Decisões prévias (P9), sem as quais alguns passos não fecham:**
- **D1 — Cabeçalhos de segurança e CSP da hospedagem (A-06):** o app não define hoje uma política CSP nem cabeçalhos como `X-Content-Type-Options` e `frame-ancestors` para o shell (só `referrer` no `index.html`). O guia pede validar "headers/CSP" no piloto (08 §3, passo 5). Proposta: definir a política e o arquivo de configuração da hospedagem escolhida (cabeçalhos e rota SPA) numa mudança de código própria, testada no isolado e revisada pelo Codex antes do piloto.
- **D2 — Semente sintética para o piloto:** `npm run demo:seed` recusa destinos que não sejam o stack local. Para o piloto há duas opções: (a) criar poucos dados pela própria interface (suficiente para T01, T05, T11 e a restauração); (b) um script novo de semente sintética remota, pelas mesmas RPCs, necessário para repetir no aparelho real a medição da ficha com centenas de eventos (T12). A opção (b) é código novo e pede autorização. Para que a medição do T12 valha como medição **em volume**, a semente (b) precisa definir antes, por escrito, o volume de lançamentos financeiros e de registros de auditoria, os filtros, as páginas e os relatórios a medir, tomando como referência o volume do isolado (docs/16, P10.2). Se o piloto tiver só a carga mínima, a medição das listas em volume continua pendente.
- **D3 — Cópia dos bytes do Storage:** não existe rotina de cópia. A rotina `admin:storage-audit` só lê para a memória. Opções: (a) ferramenta S3 de terceiros (por exemplo, rclone) com as chaves S3 do Storage do projeto, geradas no painel; (b) um script novo de exportação e importação pela API, com a chave de servidor. A escolha pede decisão; (b) é código novo.
- **D4 — Ambiente da restauração:** opção (a) ou (b) de P2.
- **D5 — Pasta criptografada para o backup:** os dumps contêm os segredos de `app_private` e os dados de Auth. Antes da fase 8, definir uma pasta **fora do repositório e fora do OneDrive**, criptografada e de acesso restrito, onde os arquivos são gravados diretamente (caminho absoluto). O método (por exemplo, unidade criptografada ou arquivo compactado com senha) depende de decisão do responsável, que prefere não instalar programas.
- **D5 decidido (12/12/2026):** pasta fora do repositório e do OneDrive, com acesso restrito à conta do responsável, ao sistema e aos administradores; depois da conferência, pacote 7-Zip (AES-256, nomes criptografados) com senha só do responsável, testado antes de apagar os arquivos abertos. O responsável decidiu instalar o 7-Zip e o rclone. Desvio aceito: os dumps ficam sem criptografia na pasta restrita até a conferência e a compactação (no piloto, cerca de 35 min). **Rotina de falha:** se o trabalho for interrompido antes do pacote testado, apagar na mesma sessão os arquivos abertos (dumps, cópia do Storage e, se existir, o stack de restauração) e conferir com a listagem da pasta que só restam o pacote, os manifestos e as contagens; se o pacote não existir, refazer o backup depois. **Critério pelo conteúdo:** se o backup puder conter qualquer dado pessoal real, mesmo acidental, gravar desde o início num volume criptografado (por exemplo, BitLocker ou VeraCrypt), sem a etapa em claro. **No piloto**, a foto com rosto real (docs/16, P15.3) estava no Storage e entrou no backup, que foi feito com a etapa em claro porque o incidente não foi considerado na hora: desvio registrado. Os arquivos abertos foram apagados depois do pacote testado, conferido pela listagem da pasta; resta só o pacote criptografado, cujo destino está pendente (docs/16, P15.10).

**Decisões do responsável (11/12/2026):**
- **D1:** os cabeçalhos de segurança e a CSP serão configurados na hospedagem escolhida. A política e o arquivo de configuração ainda serão escritos, testados no isolado e revisados antes do piloto.
- **D2:** opção (a): poucos dados fictícios criados pela interface. Por isso, a medição do T12 em grande volume no celular **continua pendente** depois do piloto (7.13 e tabela da seção 3).
- **D3:** opção (a): cópia dos bytes do Storage com rclone, usando as chaves S3 do projeto geradas pelo responsável e guardadas no gerenciador de senhas. No piloto (12/12/2026): uma chave S3 temporária, digitada só no terminal do responsável, em variáveis `RCLONE_CONFIG_<NOME>_*`, sem arquivo de configuração, e apagada no fim da fase 8.
- **D4:** opção (b): restauração num stack local exclusivo, separado da demonstração e do isolado de testes.
- **D2 revisto (12/12/2026), opção (b) para o T12:** o responsável decidiu fazer também a medição em volume. Definição prévia, por escrito:
  - **Como:** script `npm run admin:pilot-seed` (08 §5.2), com a conta de gestor e a chave publicável, só pelas RPCs da interface (validação, auditoria e idempotência), sem chave de servidor. Dados fictícios ("T12-xxxxxx sintético 001"…, com uma etiqueta aleatória por execução), nenhum publicado no portal, sem fotos. Um animal com o nome da semente só é reaproveitado na retomada se tiver a marca de origem dela nas observações internas e não estiver arquivado; senão, o script para antes de criar ou alterar qualquer coisa.
  - **Volume:** 300 animais com 4 eventos de saúde cada; uma ficha pesada com 600 eventos de saúde e 500 registros de histórico; 5.000 lançamentos em 5 anos (cerca de 83 por mês; doações, despesas e doações materiais; 30% das despesas ligadas a animais); 50 estornos; cerca de 7.400 registros de auditoria gerados pelas próprias operações. No isolado, a execução completa levou 0,4 min (docs/16, P15.15).
  - **Por que menos que no isolado (P10.2):** lá a carga foi feita direto no banco, para estressar o servidor (50.008 lançamentos, 200.046 registros de auditoria). No piloto tudo passa pelas RPCs, uma chamada por registro; o volume escolhido fica acima do que uma instituição pequena teria em anos, e o custo do servidor em volume extremo já foi medido no isolado. No celular, o que se mede é a tela, a rede e o aparelho reais.
  - **Fora:** Pendências e Interesses (precisariam de conta de voluntário e do formulário público, que tem limite de envios); medidos no isolado (P11.4).
  - **Telas e medições no aparelho (mesmo aparelho e redes do 7.13):** Animais (1ª página, última página, busca por nome); ficha pesada (abas Saúde e Histórico); Financeiro em "Todo o histórico" (1ª página, última página, filtro por tipo); Auditoria (1ª e última página); relatórios CSV de Animais, Categorias em 5 anos e Despesas por animal em 1 ano (tempo até o download e número de linhas). Cronometrar do toque até o conteúdo aparecer, 3 vezes cada, e registrar a mediana, com as contagens. Sem meta numérica (RNF-07).
  - **Irreversível:** os registros sintéticos não podem ser apagados (histórico e auditoria só aceitam inclusão); somem com a exclusão do projeto do piloto no fechamento.
- **Antes de qualquer passo remoto:** criar o projeto Cloud, contratar hospedagem ou SMTP e executar passos do piloto dependem de autorização posterior. Antes disso, o responsável recebe as opções de hospedagem e SMTP, o custo previsto e o primeiro passo.

## 2. Passos

Legenda de quem executa:
- **R:** o responsável (painel, conta, aparelho, e-mail, pagamento).
- **C:** o Claude, só com a autorização específica do passo, e sem acesso a segredos: comandos que precisam de segredo recebem o valor por variável de ambiente que o responsável define no próprio terminal, ou são executados pelo responsável.
- **R+C:** o responsável executa ou define o segredo, e o Claude prepara o comando e confere o resultado.

**Ordem usada no piloto:** 1 → 2 → 4.2–4.3 → 3.1 → 5 → 3.2–3.3 → 4.1, 4.4–4.5 → 6. As variáveis das funções (3.2), as URLs do Auth (4.1) e o SMTP dependem da origem do site, por isso vêm depois da hospedagem; o hook (4.3) fica ativo antes de qualquer conta.

### Fase 0 — Preparação local (sem operação remota)

| Passo | Quem | Precisa de | Resultado esperado | Evidência |
|---|---|---|---|---|
| 0.1 Fixar o commit do piloto | C | `develop` atualizada | commit identificado; CI do commit aprovado | hash do commit e número da execução do CI |
| 0.2 Conferir na CLI 3.5.0 a sintaxe real de `link`, `db push`, `functions deploy`, `secrets set` e `db dump` (`--help`) | C | máquina do operador | comandos do roteiro confirmados ou corrigidos, sem acessar o remoto | trecho da ajuda de cada comando, sem saída de rede |
| 0.3 Resolver D1, D2, D3 e D4 | R (decisão), C (eventual código, com autorização própria) | decisões do responsável | decisões registradas; código novo, se houver, testado no isolado e revisado | registro de continuidade e relatório |

**Resultado da 0.2 (11/12/2026, CLI 3.5.0; a 3.6.0 já existe, mas o roteiro fica fixado na 3.5.0):** os comandos das fases 2, 3 e 8 foram conferidos com `--help`, e o dump com `--dry-run` no isolado. Os passos 2.1–2.3, 3.1, 3.2 e 8.1.2 trazem a sintaxe conferida. Atenção: `db push`, `db dump` e `migration list` atuam no banco **local** sem `--remote`. Nenhum desses comandos foi executado contra o piloto.

### Fase 1 — Projeto Cloud

| Passo | Quem | Precisa de | Resultado esperado | Evidência |
|---|---|---|---|---|
| 1.1 Criar o projeto do piloto | R | P1 | projeto ativo, região escolhida | ref e região, guardadas em configuração administrativa não pública (não no repositório) |
| 1.2 Desligar o Realtime e conferir os esquemas expostos pela API (só `public`; nunca `app_private`) e a exposição do GraphQL | R | 1.1 | Realtime desligado; `app_private` fora da API | capturas do painel sem chaves |

### Fase 2 — Migrações

| Passo | Quem | Precisa de | Resultado esperado | Evidência |
|---|---|---|---|---|
| 2.1 `npx supabase login` (abre o navegador; o token fica na máquina do responsável) e `npx supabase link --project-ref <ref>` (a senha do banco é digitada pelo responsável quando pedida) | R+C | autorização da operação; 1.1 | CLI vinculada ao piloto; ref conferida | saída do `link` sem segredo |
| 2.2 `npx supabase db push --remote --dry-run`. **Sem `--remote`, a CLI 3.5.0 atua no banco local** (a demonstração), não no piloto. Não usar `--include-seed` nem `--include-all` | C | autorização; 2.1 | lista com as 16 migrações de `supabase/migrations` (de `20261204000100_foundation.sql` a `20261211000300_b27_adoption_list_order.sql`), nenhuma aplicada | saída do dry-run |
| 2.3 `npx supabase db push --remote`, com a confirmação digitada pelo responsável (sem `--yes`) | C | autorização própria, separada da 2.2 | 16 migrações aplicadas, sem erro; `npx supabase migration list --remote` mostra as 16 nos dois lados | saída e histórico de migrações do painel |
| 2.4 Conferência somente leitura (editor SQL) | R+C | 2.3 | se o projeto foi criado com o RLS automático ligado, a função `public.rls_auto_enable()` existe e fica executável por `anon` e `authenticated`: revogar com `revoke execute on function public.rls_auto_enable() from public, anon, authenticated;` (observado no piloto; o gatilho continua ligando a RLS) e conferir que `anon` executa só 4 funções e `authenticated` 66; buckets `animal-photos`, `financial-attachments` e `institution-brand` privados e **sem políticas para clientes**; nenhuma tabela do domínio em publicação Realtime; `anon` e `authenticated` sem DML nas tabelas; segredos da instalação (`app_private.installation_secrets`) gerados | consultas e contagens, sem valores de segredo |

Nunca usar `db reset` remoto nem enviar `supabase/seed.sql` sem decisão.

### Fase 3 — Edge Functions e variáveis

| Passo | Quem | Precisa de | Resultado esperado | Evidência |
|---|---|---|---|---|
| 3.1 Deploy das 6 funções, uma por vez: `npx supabase functions deploy <nome> --use-api --remote=<ref do piloto>` para `team-admin`, `animal-photos` e `financial-attachments`; com `--no-verify-jwt` acrescentado **só** para `portal-interest`, `portal-photos` e `institution-brand`. O `--use-api` empacota no servidor, sem Docker. Nunca usar `--prune` Antes, `npx supabase projects list` para conferir a ref do piloto | C | autorização; 2.3 | funções ativas; `verify_jwt` desligado **só** nas três públicas (como no `supabase/config.jsonc`) | lista de funções no painel com o estado de verificação de JWT |
| 3.2 Definir as variáveis das funções | R (valores), C (nomes) | 3.1; origem HTTPS da hospedagem (P3) | `APP_ALLOWED_ORIGINS` = origem exata da hospedagem; `TEAM_ADMIN_SITE_URL` = mesma origem; `APP_TRUSTED_PROXY_HOPS` = **2** no Supabase Cloud (no piloto, com 1, o 7.8 falhou: a última entrada do `X-Forwarded-For` é um proxy interno que se reveza), confirmado no passo 7.8; `APP_PUBLIC_API_URL` não definido (a função usa o próprio `SUPABASE_URL`, que no Cloud é o endereço HTTPS público). As chaves do projeto (`SUPABASE_URL`, chave publicável e chave de servidor) são fornecidas pela plataforma; conferir no painel Comando: `npx supabase secrets set NOME=valor --remote=<ref do piloto>` (essas variáveis não são segredos); conferência com `npx supabase secrets list --remote=<ref do piloto>`, que mostra só nomes e resumos | nomes das variáveis definidas, sem valores |
| 3.3 Teste de CORS | C | 3.2 | chamada de uma origem fora da allowlist recusada; da hospedagem, aceita | resposta de cada caso |

### Fase 4 — Auth, SMTP, limites de e-mail e hook

| Passo | Quem | Precisa de | Resultado esperado | Evidência |
|---|---|---|---|---|
| 4.1 Cadastro público desligado; Site URL = origem da hospedagem; redirecionamentos só para `<origem>/convite` e `<origem>/redefinir-senha` | R | 1.1, P3 | iguais ao `supabase/config.jsonc`, com a origem do piloto | captura do painel |
| 4.2 Expiração do JWT em 900 s e senha mínima de 10 caracteres | R | 1.1 | iguais ao `supabase/config.jsonc` | captura do painel |
| 4.3 **Custom Access Token Hook:** Auth Hooks → Postgres function `app_private.auth_access_token_hook`, **antes de liberar qualquer acesso** | R | 2.3 (a migração concede execução a `supabase_auth_admin`) | hook ativo | captura do painel |
| 4.4 SMTP próprio | R | P4 | host, porta, TLS, usuário, senha e remetente configurados; envio de teste recebido em P5 | captura do painel sem a senha; e-mail recebido (cabeçalho do remetente) |
| 4.5 Limites de e-mail do Auth | R | 4.4 | limite de e-mails por hora definido no painel. Ponto de partida: 20 por hora, como no stack local, abaixo do teto do provedor; os limites de login, renovação e verificação conferidos com os do `config.jsonc` | captura do painel; decisão do valor registrada |

### Fase 5 — Hospedagem da aplicação

| Passo | Quem | Precisa de | Resultado esperado | Evidência |
|---|---|---|---|---|
| 5.1 Build com **só** as variáveis públicas `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` do piloto, num terminal sem outras variáveis do projeto | C | 0.1, 1.1 | build sem erros | saída do build e lista das variáveis `VITE_*` usadas (nomes, sem valores) |
| 5.1a Inspeção do artefato exato que será publicado (`dist/`), antes de 5.2. O `tests/integration/bundle.test.ts` só procura os segredos do stack local e **não serve de evidência para o piloto** | R+C | 5.1 | exatamente uma chave publicável no formato `sb_publishable_…`, e essa chave exata (lida do `dist/`) aceita pela API (`/auth/v1/settings` e uma RPC pública com 200), com um controle negativo (a mesma chave alterada recebe 401); no piloto, uma chave colada com `<`, `>` e um ponto passou pela primeira inspeção (B-38). Nenhuma ocorrência de: prefixo `sb_secret_`; JWT cujo conteúdo tenha `service_role`; a chave de servidor e a senha do banco do piloto. As duas últimas buscas são feitas pelo responsável, no próprio terminal, com o valor lido do gerenciador de senhas e saída só da contagem (por exemplo, `grep -rcF`), sem imprimir o valor | contagens (todas zero) e hash do `dist/` inspecionado; se alguma for diferente de zero, não publicar |
| 5.2 Publicação na hospedagem do mesmo `dist/` inspecionado em 5.1a | R (conta), C (arquivos) | P3, D1, 5.1a | site em HTTPS; hash do `dist/` publicado igual ao de 5.1a; rota SPA (abrir `/app/animais` direto) funciona | URL, hash e captura |
| 5.3 Cabeçalhos | C | 5.2 | `Cache-Control` conforme 08 §2.7: manifest e `sw.js` revalidados; o JS e o CSS emitidos pelo build imutáveis; um caminho inexistente sob `/assets/` devolve o shell com `no-cache` (nunca imutável); rotas como `/app/animais` com `no-cache`. `Content-Type` do manifest; cabeçalhos de segurança e CSP conforme D1 em todas as respostas | saída de `curl -I` de cada caminho, inclusive o JS e o CSS do build e um `/assets/inexistente.js` |
| 5.4 Manifest e service worker | C | 5.2 | sem erros de instalabilidade no Chromium; `sw.js` registrado só no build | relatório da ferramenta do navegador |

### Fase 6 — Primeiro gestor e configuração inicial

| Passo | Quem | Precisa de | Resultado esperado | Evidência |
|---|---|---|---|---|
| 6.1 `npm run admin:bootstrap -- --email <gestor em P5> --name "<nome fictício>"`, sem `--local`, com `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` e `SITE_URL` definidos pelo responsável no próprio terminal (08 §4) | R+C | autorização; 4.3, 4.4, 5.2 | `status: "bootstrapped"`; convite recebido; repetir devolve `already_bootstrapped`. No piloto, a repetição reenviou o convite (`invite_sent: true`) e invalidou o link anterior; corrigido depois (B-40): a repetição não reenvia, salvo com `--reenviar-convite` | saída JSON sem chave; e-mail recebido |
| 6.2 Definir a senha pelo convite e entrar | R | 6.1 | painel abre como gestor | captura |
| 6.3 Identidade institucional fictícia, fuso, categorias; portal **desligado** | R | 6.2 | configurações salvas; portal desligado | captura |
| 6.4 Dados sintéticos (D2) | R pela interface, ou C pelo script novo, com autorização | 6.3 | no mínimo: 2 voluntários convidados por e-mail de P5; 5 animais com foto; eventos de saúde; 1 publicação; lançamentos com 1 comprovante (imagem ou PDF sintético); 1 proposta de voluntário. Para a medição do T12 no aparelho, 1 ficha com centenas de eventos (só pelo script) | contagens por tabela, sem conteúdo |

### Fase 7 — Testes de aceite no piloto

Os testes automatizados do repositório não rodam contra o piloto: eles resetam o banco e usam `docker exec`. No piloto, a conferência é manual ou por chamadas HTTP preparadas, com resultado registrado.

| Passo | Critério | Quem | Resultado esperado | Evidência |
|---|---|---|---|---|
| 7.1 Convite e recuperação por SMTP real | T01 (A-09) | R | e-mails chegam; o link de convite e o de recuperação funcionam uma vez; link usado ou vencido não libera troca de senha; resposta da recuperação não revela se a conta existe | e-mails recebidos (cabeçalhos) e capturas |
| 7.2 Conta desativada | T01 | R+C | desativada durante o uso: a sessão aberta perde o acesso; não renova e não entra de novo (hook); reativação restaura | sequência de respostas (401/403), sem tokens |
| 7.3 Expiração do token | T01 | C | depois de 15 min sem renovação, RPC e funções recusam; a renovação volta a funcionar | respostas, sem tokens |
| 7.4 Realtime | T01 | C | inscrição em canal recusada | resposta |
| 7.5 Ligar o portal só depois de 7.1–7.4, dos testes negativos de 7.6 **e de 7.8.1–7.8.6 aprovados** (08 §2.5). Até lá, as seções públicas ficam desligadas: os três limites públicos são aplicados antes de as funções consultarem as flags e os recursos do portal, então 7.8 roda com o portal desligado, pela mesma hospedagem e pela mesma cadeia de proxy dos visitantes | T09 | R | seções públicas ligadas pelo gestor | captura com horário posterior ao de 7.8 |
| 7.6 Acessos negados por papel (anônimo, voluntário, desativado) em RPC, REST, Storage e funções | T10 | C | as mesmas recusas do stack local (docs/17, T10) | tabela de chamada e status |
| 7.7 Fotos do portal em HTTPS | T04, T09 | C | URLs assinadas em `https://<ref>.supabase.co`, validade de 300 s, sem cache; nenhuma mistura de conteúdo HTTP na página HTTPS; foto despublicada não gera URL nova | URLs com o token cortado; console do navegador sem aviso de conteúdo misto |
| 7.8 Proxy e origem dos três limites públicos, **com o portal ainda desligado** | T05 (A-08) | R+C | ver a tabela 7.8 abaixo | ver a tabela 7.8 |
| 7.9 Reenvio do formulário com troca de rede, depois de 7.5 e numa janela de 10 min nova em relação a 7.8 (cotas das duas redes livres) | T05 | R+C | 1º envio pela rede A **aceito**; a mesma chave e o mesmo conteúdo, pela rede B, **em menos de 24 h**: mesma resposta genérica e uma única solicitação; a mesma chave com outro conteúdo, recusada | horários dos envios (intervalo < 24 h), respostas e contagem de solicitações do animal |
| 7.10 Navegação depois da ativação (B-19) | T05, T09 | R+C | com o portal ligado, uso normal no Wi-Fi da instituição e por dados móveis sem 429; registrar se algum visitante legítimo recebeu 429 | relato e contagem de 429 nos logs |
| 7.11 Comprovantes | T06 | R | gestor e autor abrem; outro voluntário é recusado; arquivo sempre como anexo | capturas e status |
| 7.12 Android: instalação, uso sem conexão e TalkBack | T11 | R | instala pelo HTTPS real; sem rede, abre o shell com "Sem conexão" e nenhum dado; **com o TalkBack, depois de um envio, a confirmação é falada** (registrar evento de saúde, salvar lançamento e enviar o formulário de interesse no portal) | relato do responsável com as palavras dele, como na E6 |
| 7.13 Medição no celular pela rede do piloto | T12 | R+C | mesmas telas da medição no isolado (docs/16, P10.3 e P11.6), no aparelho real, por Wi-Fi e por dados móveis | tempos e condições (aparelho, rede, horário) |

**7.8 Proxy e origem do rate limit (A-08, T05):**

| Passo | Quem | Precisa de | Resultado esperado | Evidência |
|---|---|---|---|---|
| 7.8.1 Da rede A, com o portal desligado, 11 tentativas do formulário com corpo válido (animal sintético, chave nova) na janela de 10 min | R+C | 7.6 concluído; portal desligado | as 10 primeiras recebem 404 `portal_unavailable`; a 11ª recebe 429 | respostas |
| 7.8.2 Logo em seguida, da rede B | R+C | 7.8.1 | recusa de portal indisponível, e não 429: a origem é contada por rede | resposta |
| 7.8.3 Da rede A, com `X-Forwarded-For` forjado pelo cliente | C | 7.8.1 | continua 429: o cabeçalho do cliente não muda a origem | resposta |
| 7.8.4 Fotos, com o portal desligado: 121 chamadas a `portal-photos` da rede A na janela, depois 1 da rede B | C | 7.6 concluído; portal desligado | as 120 primeiras recebem 200 com fotos vazias (com o portal desligado, `portal_photo_paths` não devolve nada, por desenho; corrigido depois do piloto, que esperava "recurso indisponível"); a 121ª recebe 429; a da rede B não recebe 429 | respostas |
| 7.8.5 Logotipo, com o portal desligado: 61 chamadas públicas a `institution-brand` da rede A na janela, depois 1 da rede B | C | 7.8.4 | as 60 primeiras sem 429; a 61ª recebe 429; a da rede B não recebe 429 | respostas |
| 7.8.6 Origem ausente | R+C | 7.8.1–7.8.5 | **formulário:** a evidência são as respostas de 7.8.1–7.8.3 (o `portal-interest` não registra aviso de origem ausente). **Fotos e logotipo:** frequência de `origin unavailable` nos logs de `portal-photos` e `institution-brand` (sem dado pessoal). Se a rede B receber 429 em qualquer caso, a origem está ausente ou compartilhada: rever `APP_TRUSTED_PROXY_HOPS` e não ligar o portal | respostas e contagem no log |

**T12 — o que já foi medido e o que falta (7.13):**

**Atualização (12/12/2026):** a coluna "pendente" abaixo foi feita: semente executada no piloto e medição no aparelho, por Wi-Fi e dados móveis, com o volume de D2 b (docs/16, P15.16). Nenhuma tela passou de 1 s.

| Medida | Isolado (feito) | Piloto, aparelho e rede reais (pendente) |
|---|---|---|
| Listas do Financeiro e da Auditoria em volume | feito pela API, antes e depois da correção (docs/16, P11.3), com o volume de P10.2 | tempo de abertura no aparelho, com o volume, os filtros e as páginas definidos em D2 (b); as contagens entram na evidência. Com só a carga mínima, a medição em volume continua pendente |
| Abas Saúde e Histórico da ficha pesada | navegador de mesa e **celular emulado** (Pixel 5, CPU 4×, rede próxima de 4G): 2,6 s e 1,4 s na ficha pesada (docs/16, P11.6) | o mesmo no aparelho real; precisa da ficha pesada no piloto (D2, opção b) |
| Ficha típica, Visão geral, portal | emulação e API | aparelho real, Wi-Fi e dados móveis |
| Relatórios em volume | pela API, no volume de P10.2: animais, categorias em 5 anos e despesas por animal em 1 ano (990 linhas), de 15 a 115 ms; 5 anos de despesas por animal recusado acima de 1.000 linhas (docs/16, P10.3) | geração e download do CSV no aparelho, com a quantidade de linhas e o tempo, no volume de D2 (b) |
| Rede | local, sem latência real; 4G só emulado | latência real até a região do projeto |

### Fase 8 — Backup e restauração

**8.1 Backup:**

| Passo | Quem | Precisa de | Resultado esperado | Evidência |
|---|---|---|---|---|
| 8.1.1 **Corte comum de banco e Storage:** anunciar a janela; desligar as seções públicas do portal; garantir que ninguém use o app (só o operador conectado); conferir no banco que não há outra sessão com transação em andamento (`pg_stat_activity`). Registrar commit, histórico de migrações do piloto (`npx supabase migration list --remote=<ref do piloto>`), configuração (sem segredos) e horário; registrar as contagens das tabelas do domínio, de `auth.users` e de `storage.objects` por bucket | R+C | piloto com dados de 6.4 | gravações do domínio, das contas e do Storage suspensas durante 8.1.2 e 8.1.3 | horário do corte; contagens antes do dump |
| 8.1.2 Dump lógico do banco pela CLI, com `--remote`, **com o Docker aberto** (a CLI roda o `pg_dump` em contêiner; no piloto, a primeira tentativa falhou por isso), em três arquivos: `npx supabase db dump --remote=<ref do piloto> --role-only -f <pasta D5>/roles.sql`; `npx supabase db dump --remote=<ref do piloto> -f <pasta D5>/schema.sql`; `npx supabase db dump --remote=<ref do piloto> --data-only --use-copy -f <pasta D5>/data.sql`, sempre com **caminho absoluto** da pasta D5 (nunca relativo: o diretório corrente é o repositório). Conferido com `--dry-run` no isolado (11/12/2026): o dump de dados inclui `auth` (contas sintéticas), `storage` (metadados dos objetos) e `app_private` (com os segredos da instalação) e exclui esquemas internos como `vault`, `realtime` e `supabase_migrations`; o de papéis sai sem senhas. Antes de executar, repetir cada comando com `--dry-run` contra o piloto O histórico de migrações (`supabase_migrations`) fica fora dos dumps; ele é recomposto na restauração a partir do registro de 8.1.1 (8.2.2) | R+C | autorização própria; D5; senha do banco digitada pelo responsável | arquivos de dump fora do repositório, em local de acesso restrito (o dump contém os segredos de `app_private`; 08 §7). Pelo método de D5, ficam **em claro** nessa pasta até a compactação com senha em 8.1.4; com dado pessoal real, gravar direto em volume criptografado (D5) | tamanho e hash dos arquivos; contagens de referência por tabela |
| 8.1.3 Cópia dos bytes do Storage dos 3 buckets (D3) | R+C | autorização; D3; mesmo corte de 8.1.1 | todos os objetos copiados, com os mesmos caminhos; manifesto com o hash SHA-256 de cada arquivo, por bucket e caminho | contagem e tamanho por bucket; cópia de acesso restrito, como o dump: **em claro** até a compactação com senha em 8.1.4, salvo volume criptografado (D5) |
| 8.1.4 Fim do corte: repetir as contagens de 8.1.1; conferir que todo caminho em `storage.objects` do dump tem arquivo copiado e vice-versa; recalcular os hashes da cópia e comparar com o manifesto; só então religar o portal | C | 8.1.3 | contagens iguais às de 8.1.1; correspondência completa de caminhos; todos os hashes iguais | tabela comparativa e manifesto (sem conteúdo); se algo mudou, repetir o backup |

**Limite do corte:** chamadas diretas às funções públicas não podem ser bloqueadas sem mudança de código. Com o portal desligado, elas ainda gravam os contadores do limite de abuso (`app_private.public_rate_limits`), e as tentativas recusadas não chegam ao domínio. Esses contadores são transitórios, não referenciam o Storage e ficam fora da conferência do corte. Qualquer diferença nas tabelas do domínio, em `auth.users` ou em `storage.objects` invalida o backup.

**8.2 Restauração em ambiente separado (D4):**

| Passo | Quem | Precisa de | Resultado esperado | Evidência |
|---|---|---|---|---|
| 8.2.1 Preparar o stack local de restauração (D4) numa pasta própria, fora do repositório: cópia de `supabase/config.jsonc` e de `supabase/functions` do commit do piloto, com `project_id` e portas diferentes da demonstração (54321/54322) e do isolado (55321/55322), e com `supabase/migrations` **vazia**. Essa pasta **nunca é vinculada** (`link`) a projeto remoto; todos os comandos usam `--workdir <pasta>` e nenhum usa `--remote`. **Antes do primeiro `start`**, definir na configuração `edge_runtime` da pasta (como no isolado) todas as variáveis das funções: `APP_ALLOWED_ORIGINS` com a origem local da restauração, `TEAM_ADMIN_SITE_URL`, `APP_TRUSTED_PROXY_HOPS` e `APP_PUBLIC_API_URL` com a URL da API do stack de restauração. Na mesma configuração, ligar `storage.s3_protocol.enabled` (vem desligado no `config.jsonc` do projeto), para o rclone ter destino em 8.2.3. Então subir com `npx supabase start --workdir <pasta>` | R+C | D4 | stack vazio, separado do piloto, da demonstração e do isolado; nenhuma migração aplicada | identificação do stack (project_id e portas) |
| 8.2.2 Restaurar o banco: importar, nesta ordem, `roles.sql`, `schema.sql` e `data.sql` com `psql` no contêiner do banco do stack de restauração, sendo o de dados numa sessão com `session_replication_role = replica` (sem gatilhos durante a carga). Depois de confirmada a carga, copiar para `<pasta>/supabase/migrations` os 16 arquivos de migração do commit registrado em 8.1.1 (o `migration repair` da CLI 3.5.0 exige o arquivo de cada versão), recompor o histórico com `npx supabase migration repair --status applied <as 16 versões> --workdir <pasta>` e comparar `npx supabase migration list --workdir <pasta>` com o registro de 8.1.1. A partir daí, nunca `db reset` nesse stack: ele apagaria a restauração e reaplicaria as migrações. **Ensaiado no piloto (12/12/2026), com dois passos manuais:** (1) depois de `roles.sql` e antes de `schema.sql`, `grant app_api_owner to postgres; create schema app_private; grant usage, create on schema app_private to app_api_owner; grant usage, create on schema public to app_api_owner;`, porque o dump de papéis não leva a concessão e o de schema só concede as permissões no fim, depois de transferir a posse das funções; sem isso, 165 comandos falharam; (2) `data.sql` importado como superusuário local `supabase_admin`, porque começa com `SET session_replication_role = replica`, que o `postgres` local não pode definir. Com os dois, a importação não teve erros. Se a importação falhar no stack vazio, recriá-lo com `stop --no-backup` e `start` antes de tentar de novo | R+C | autorização própria; 8.2.1 | importação sem erro não explicado; histórico igual ao de 8.1.1 | saída da importação e do `migration list` |
| 8.2.3 Restaurar os bytes do Storage nos mesmos caminhos, sem duplicar os metadados de `storage.objects` (restaurá-los do dump ou deixar que o envio os recrie; a ordem é definida com D3) Antes de enviar, conferir que o destino do rclone aponta para o endpoint S3 e as credenciais do stack local de restauração, e não para o piloto. **No piloto:** os metadados vieram do dump e o envio com `rclone copy … --ignore-times --no-update-modtime` gravou os bytes mantendo o identificador de cada objeto (com versão nova); sem essas opções, o rclone considera os arquivos presentes e não envia nada. Conferir baixando de volta e comparando com o manifesto | R+C | 8.2.2 | contagens por bucket iguais às de 8.1.3 | contagens |
| 8.2.4 Configurar o stack restaurado **localmente**, sem nenhum comando de 3.1–3.2: as funções são servidas da pasta copiada em 8.2.1; as variáveis já definidas em 8.2.1 são conferidas (sem `APP_PUBLIC_API_URL`, a função `portal-photos` assinaria URLs para a porta da demonstração, 54321). Se alguma configuração mudar depois da importação, reaplicá-la com `npx supabase stop --workdir <pasta>` e `npx supabase start --workdir <pasta>`, sem `--no-backup`, para preservar o banco restaurado, e nunca com `db reset` ficam na configuração `edge_runtime` dessa pasta, como no isolado; Auth e hook (4.1–4.3) pela mesma configuração local. Nunca `secrets set` nem `functions deploy` nesse passo | R+C | 8.2.3 | stack funcional; piloto intocado; uma URL assinada do portal usa a base do stack de restauração e entrega a foto restaurada | lista do que foi configurado e confirmação de que nenhum comando usou `--remote` |
| 8.2.5 Conferências: contagens por tabela iguais às de 8.1.2; nenhum objeto sem registro nem registro sem objeto; buckets sem políticas para clientes ; hash de **todos** os objetos restaurados igual ao do manifesto de 8.1.3 (o ensaio é invalidado se algum divergir) | C | 8.2.4 | todas as contagens batem | tabela comparativa |
| 8.2.6 **Conferência prática:** entrar como gestor restaurado; abrir uma ficha restaurada; **ver a foto**; **baixar um comprovante** com o perfil autorizado (gestor ou autor); outro voluntário é recusado no mesmo comprovante | R | 8.2.5 | ficha, foto e comprovante iguais aos do piloto; recusa mantida | capturas sem dados pessoais |
| 8.2.7 Registrar tempo total, perdas (o que não voltou) e passos manuais | C | 8.2.6 | procedimento de recuperação documentado em 08 §7 | relatório |

**8.3 Limpeza de órfãos (opcional, depois do backup):** simulação no piloto (`admin:storage-cleanup ... plan`, sem `--local`, chave de servidor no terminal do responsável) e, se aprovada, execução controlada (08 §5.1). Só com autorização própria. **No piloto (12/12/2026):** simulação com carência de 24 h (a mínima), rodada pelo responsável no próprio terminal: zero itens, nada a remover; a execução não pôde ser exercitada. Segunda simulação depois da semente do T12, no mesmo dia: também zero itens (docs/16, P15.14). 8.3 encerrado no piloto.

### Fase 9 — Encerramento

| Passo | Quem | Precisa de | Resultado esperado | Evidência |
|---|---|---|---|---|
| 9.1 Atualizar a matriz (docs/17), o relatório da E7 e o guia (08 §3 e §7) com os comandos realmente executados | C | fases 1–8 | evidências registradas; o que falhou ou não foi feito, declarado | PR de documentação |
| 9.2 Decidir o destino dos ambientes (manter, pausar ou excluir) e girar segredos se algum tiver sido exposto | R | 9.1 | decisão registrada; custos sob controle | registro |

## 3. O que cada fase fecha na matriz

| Critério | Hoje (docs/17) | Fecha no piloto com | Continua pendente depois do piloto |
|---|---|---|---|
| T01 | parcial | 7.1, 7.2 e 7.4 (o 7.3 é confirmação adicional no Cloud; no piloto ficou parcial, aceito pelo responsável, sem entrar na cobertura, porque a expiração natural conta pelo teste automatizado; docs/17, T01) | — |
| T05 | parcial (corrigido de "coberto"; ver docs/16, P12.2) | 7.8, 7.9 | — |
| T09 | coberto | 7.5, 7.7 (confirmação no ambiente real) | — |
| T10 | parcial | 7.6 (confirmação no ambiente real) | anonimização, adiada para este piloto sintético; decisão a retomar antes do uso com dados reais |
| T11 | parcial | 7.12 (confirmação falada após o envio) | — |
| T12 | parcial | 7.13 **com o volume definido em D2 (b)** (listas, ficha pesada e relatórios), 8.1, 8.2. **No piloto (12/12/2026):** 8.1 e 8.2 aprovados; 7.13 feito só com a carga mínima (D2 a), o que **não fecha** o T12; depois, 7.13 com o volume de D2 b, feito no mesmo dia (docs/16, P15.16), com desvios de método | a medição das listas, da ficha pesada e dos relatórios em volume, no aparelho real (pendente, porque o piloto usou só a carga mínima) |
| T13 | parcial | — | confirmação de titularidade e autorização da MIT |

**Resultado do piloto (12/12/2026):** T09 confirmado; T01, T05 e T11 cobertos por verificação manual registrada no piloto (regra acrescentada à matriz por decisão do responsável; docs/16, P15.8); T10, T12 e T13 continuam parciais. **Atualização (12/12/2026):** depois da medição em volume no aparelho (7.13 com D2 b), o T12 passou a coberto por decisão do responsável (docs/16, P15.16); continuam parciais T10 e T13.

## 4. Modelo de registro de evidência

| Campo | Exemplo |
|---|---|
| Passo | 7.9 |
| Data e hora | 18/12/2026 10:40 (America/Fortaleza) |
| Ambiente | piloto (ref guardada fora do repositório) |
| Quem executou | responsável / Claude |
| Autorização | mensagem do responsável no chat, com data |
| Resultado | aprovado / falhou / não executado |
| Evidência | resposta, contagem ou captura, sem segredo, token ou dado pessoal |
| Observação | condições (rede, aparelho), desvios do roteiro |
