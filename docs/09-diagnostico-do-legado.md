# Diagnóstico do Legado e Recomendação de Stack (E0)

**Projeto:** CampusPet-next · **Versão:** 0.3 — E0, sujeito à aprovação do responsável  
**Data:** 03/12/2026 · **Referências:** [Visão e escopo](01-visao-e-escopo.md), [Arquitetura e segurança](05-arquitetura-e-seguranca.md), [Plano](07-plano-de-implementacao.md) §2, [Instalação](08-guia-instalacao.md)

## 1. Método e limites

- Inspeção **somente leitura** de `../CampusPet` e `../CampusPet-mobile` por `git log`, `git ls-files`, `git show`, `git grep` e leitura de arquivos. Nenhum arquivo, commit, branch, remoto, ambiente ou banco foi alterado. Não houve checkout: o branch `origin/develop` do `CampusPet` foi lido diretamente do histórico local. Nenhum `git fetch` foi executado, portanto o retrato corresponde ao estado local dos clones em 03/12/2026.
- Nenhuma dependência foi instalada, nenhum build ou teste legado foi executado e nenhum projeto Firebase, EmailJS ou outro serviço externo foi acessado. As conclusões sobre comportamento são de leitura de código, não de execução.
- Valores de configuração e identificadores de serviços encontrados no código **não são reproduzidos** neste documento.
- A visibilidade dos repositórios no GitHub não foi verificada (CLI `gh` indisponível nesta máquina).

Estado de referência dos legados no início da inspeção (para conferência de não alteração):

| Repositório | Branch local | HEAD | Árvore de trabalho |
|---|---|---|---|
| `CampusPet` | `master` (remoto também tem `develop`) | `249529d` | limpa |
| `CampusPet-mobile` | `main` | `e2ec7bf` | limpa |

## 2. `CampusPet` (web)

### 2.1 Visão geral

- **`master`** (8 commits, 01–02/06/2026, autor Flavioaxf): scaffold `create-next-app` sem funcionalidade — página e layout padrão, tema Tailwind e `lucide-react`, além de `BEST_PRACTICES.md` e `CONTRIBUTING.md`.
- **`origin/develop`** (+5 commits, 05–08/06/2026, autor mateusnriy): camada de dados e serviços. Next.js 16.2.7, React 19.2.4, TypeScript, Tailwind 4, Firebase JS SDK 12 (Firestore), `jsonwebtoken`, `bcryptjs`, Jest 30 + ts-jest. Não há telas além da página inicial; existem apenas uma Server Action de login e `src/proxy.ts` (controle de rotas).
- Domínio (`src/types/enums.ts`, `domain.ts`): perfis GESTOR/VOLUNTARIO; status de animal (`EM_CUIDADO`, `EM_TRATAMENTO_GRAVE`, `PARA_ADOCAO`, `ADOTADO`, `OBITO`); aprovação PENDENTE/APROVADO/REJEITADO; doações com tipos material/monetário e status PENDENTE/CONFIRMADO/ESTORNADO; despesas, categorias, contas financeiras, estorno; e também Smart Tags, pontos de alimentação, vistorias, ocorrências, campanhas, follow-up, notificações, webhooks e legislação.
- 26 repositórios Firestore com interfaces, 7 serviços (Auth, User, Animal, Prontuario, Approval, Financeiro, PontoAlimentacao) e 112 casos de teste unitário com mocks.

### 2.2 Achados técnicos

| # | Achado | Evidência | Gravidade para reaproveitamento |
|---|---|---|---|
| W1 | Autenticação própria: hash de senha, tentativas e tokens de redefinição gravados em documento Firestore acessado pelo **SDK cliente** (`firebase/firestore`, config `NEXT_PUBLIC_*`), sem regras Firestore versionadas. A segurança dependeria de regras inexistentes no repositório. | `src/lib/firebase/config.ts`, `src/services/AuthService.ts`, ausência de `firestore.rules` | Alta — não reutilizar |
| W2 | Segredo JWT com valor padrão embutido quando a variável de ambiente falta. | `src/lib/auth/jwt.ts` | Alta — não reutilizar |
| W3 | Redefinição de senha retorna o token ao chamador e não envia e-mail (TODO). | `AuthService.requestPasswordReset` | Média |
| W4 | Aprovação sem transação: efeito, auditoria, atualização da pendência e notificação são gravações separadas; o perfil do decisor é checado a partir de objeto recebido, não revalidado. Não há `runTransaction`/`writeBatch` no código. | `src/services/ApprovalService.ts` | Alta — contraria RN-14 e 05 §5 |
| W5 | Controle de rotas apenas por JWT em cookie; o estado ativo do usuário não é revalidado a cada operação. | `src/proxy.ts` | Média |
| W6 | Dependência `tool@21` sem uso aparente (provável instalação acidental), trazendo `@babel/preset-env` como transitiva. | `package.json`, `package-lock.json` | Baixa — não replicar |
| W7 | Modelo inclui módulos fora do escopo do MVP (Smart Tags, pontos de alimentação, ocorrências, campanhas, follow-up, notificações, webhooks). | `src/types`, `src/services/interfaces` | — |

## 3. `CampusPet-mobile`

### 3.1 Visão geral

15 commits (09–18/06/2026; autores Flavioaxf e Mateus Neri/mateusnriy). Contém **três aplicações Vite + React 18 independentes**, sem testes:

| Pasta | Finalidade | Destaques |
|---|---|---|
| `CampusPet/` | Portal público | Seções Hero, Sobre, Adoção, Doações, Transparência, Legislação, Header/Footer/MobileNav; Firestore cliente |
| `CampusPet-adm/` | Back-office do gestor | Páginas Login, Dashboard, AnimalList, MedicalRecord, Approvals, Donations, Expenses, Reports, Volunteers, FieldMap; MUI + Radix/shadcn, Recharts, jsPDF, Leaflet, EmailJS, Firebase Auth/Firestore |
| `CampusPet-Voluntário/` | App de campo do voluntário | PWA (`vite-plugin-pwa`) e Capacitor; Home, Login, AnimalList/Profile/Register, Inspection, ReportOccurrence, Notifications, Profile |

- O código-base foi gerado em Figma Make (`ATTRIBUTIONS.md`, `guidelines/`); cada app tem cópia própria de 48 componentes shadcn/ui (Radix 1.x).
- Coleções Firestore usadas: `animais`, `voluntarios`, `aprovacoes`, `pendencias`, `doacoes`, `despesas`, `formularios_adocao`, `denuncias`, `ocorrencias`, `pontos_alimentacao`, `notificacoes`.
- Há `pnpm-workspace.yaml` e `package-lock.json` simultaneamente; `dist/` e `dev-dist/` do app voluntário estão versionados.

### 3.2 Achados técnicos

| # | Achado | Evidência | Gravidade |
|---|---|---|---|
| M1 | Configuração do projeto Firebase escrita no código dos três apps e também no bundle versionado em `dist/`. A chave web do Firebase não é segredo por si só, mas o projeto fica identificado e não há regras Firestore/Storage versionadas para avaliar a exposição. | `*/src/lib/firebase.ts`, `CampusPet-Voluntário/dist/assets/*.js` | Alta (depende das regras do projeto, não verificadas) |
| M2 | Identificadores e chave pública do EmailJS embutidos no cliente. | `CampusPet-adm/src/app/pages/Volunteers.tsx`, `AnimalList.tsx` | Média |
| M3 | Senha provisória **previsível** (derivada do primeiro nome e dos últimos dígitos do telefone). A conta é criada no navegador do gestor por instância secundária do Firebase Auth e, depois, o fluxo tenta enviar a senha em texto por e-mail; se o envio falhar, a conta permanece com a senha previsível. A entrega efetiva não foi verificada. | `Volunteers.tsx` | Alta — não reutilizar |
| M4 | Autorização por papel (strings como "Gestor Principal", "Tratador / Cuidador") e permissões gravadas no documento do voluntário e checadas só no cliente. | `Volunteers.tsx`, `Login.tsx`, `Layout.tsx` | Alta — não reutilizar |
| M5 | Fotos convertidas em base64 e gravadas em documentos Firestore; não há armazenamento privado nem URLs temporárias. | `readAsDataURL`/base64 nos apps | Alta — contraria RN-18 e 05 §6 |
| M6 | Nenhuma transação no código-fonte (o único `runTransaction` encontrado está no bundle da biblioteca). | `git grep` | Alta — contraria RN-14 |
| M7 | Commit "Implementação de dados reais" indica que o projeto Firebase pode conter dados pessoais reais (equipe, interessados, denúncias). Não foi acessado. | histórico (`8779964`) | Alta para privacidade; ver 01 §11 |
| M8 | Dependências duplicadas e divergentes: MUI + Radix, `react-router` + `react-router-dom` 6/7, `lucide-react` 0.487 vs 1.x no web; PWA com `devOptions.enabled` e precache padrão (o manifest entraria no precache). | `package.json`, `vite.config.ts` | Média |
| M9 | Fora do escopo do MVP: Capacitor (app nativo), mapa/pontos de alimentação, vistorias, ocorrências/denúncias, notificações, PDF. | pastas e dependências | — |

## 4. Licenças e titularidade

- **Nenhuma licença de projeto foi encontrada nas árvores examinadas** (`CampusPet` `master` e `origin/develop`; `CampusPet-mobile` `main`). A ausência de licença não concede direito de reuso a terceiros; quem detém os direitos não foi determinado neste diagnóstico.
- Contribuições identificadas no Git: Flavioaxf (master do web; maior parte do mobile) e Mateus Neri/mateusnriy (`develop` do web inteiro e partes do mobile). Autoria de commits é evidência de contribuição, não prova de titularidade. O projeto de extensão é da UERN (README do mobile); a titularidade, inclusive institucional, deve ser confirmada (07 §2.4).
- Componentes shadcn/ui: MIT (declarado em `ATTRIBUTIONS.md`). Fotos de Unsplash: licença Unsplash, que permite uso, mas não convém incluí-las no novo repositório sem necessidade. Logo e capturas (`image/`, `public/logo.png`): titularidade a confirmar.
- Código gerado pelo Figma Make: verificar os termos aplicáveis antes de copiar trechos.
- Recomendação: **não copiar código-fonte** dos legados. O reaproveitamento proposto é conceitual (vocabulário, fluxos, layout) ou por regeneração a partir de fontes MIT (shadcn CLI), o que reduz a dependência de autorização de terceiros. Qualquer cópia literal ou distribuição fica condicionada à autorização registrada dos titulares efetivamente confirmados, incluindo a UERN quando aplicável.

## 5. Matriz de reaproveitamento

Decisões: **reutilizar** (copiar com ajustes mínimos), **adaptar** (usar como referência e reescrever), **descartar**.

| Caminho | Finalidade | Decisão | Justificativa | Impacto | Licença/titularidade |
|---|---|---|---|---|---|
| web `develop:src/types/enums.ts`, `domain.ts` | Vocabulário do domínio | Adaptar (conceitual) | Ajuda a conferir termos e estados, mas o modelo de 04 é diferente (dimensões independentes, `age_group`, sem módulos fora de escopo) | Checagem de cobertura em E2–E4 | mateusnriy; sem licença |
| web `develop:src/services/**`, `repositories/**` | Regras e acesso a dados | Descartar | Firestore cliente, sem transação nem RLS, autorização no chamador (W1, W4) | Nenhum; regras irão para RPC SQL | idem |
| web `develop:src/lib/auth/*`, `proxy.ts`, `actions/auth.ts` | Autenticação própria | Descartar | Substituídos por Supabase Auth; W1–W3, W5 | Nenhum | idem |
| web `develop:**/__tests__/*` | Testes com mocks | Adaptar (ideias de casos) | Os casos negativos (conta inativa, decisão já processada, justificativa) inspiram testes; o código depende de mocks do Firestore | Lista de cenários para T01/T07 | idem |
| web `master:BEST_PRACTICES.md`, `CONTRIBUTING.md` | Convenções de código, commits e branches | Adaptar | Escritos pelo responsável; úteis para padronizar commits e revisão | Base para o guia de contribuição de E1 | Flavioaxf |
| web `master:src/app/globals.css` | Tema Tailwind | Adaptar (paleta, se desejada) | Pouco conteúdo; a identidade será configurável (RN-18) | Baixo | Flavioaxf |
| mobile `*/src/app/components/ui/*` | Componentes shadcn/ui | Adaptar por **regeneração** | Três cópias antigas (Radix 1.x, React 18); gerar só os necessários pelo shadcn CLI | Acelera a UI acessível | MIT (shadcn) |
| mobile `CampusPet/src/app/components/*` | Seções do portal | Adaptar (layout e conteúdo-modelo) | Estrutura alinhada a RF-16/17; dados devem vir da projeção pública e das flags de seção | Referência visual para E5 | Flavioaxf/Figma Make; confirmar |
| mobile `CampusPet-adm/src/app/pages/*` (exceto FieldMap) | Telas do gestor | Adaptar (fluxos e UX) | Bom mapa de telas para 06; lógica Firestore e de papéis descartada (M4–M6) | Referência para E2–E6 | idem |
| mobile `CampusPet-Voluntário` (AnimalList/Profile/Register, Login, Home) | Telas do voluntário | Adaptar (UX móvel) | Interface responsiva útil para o papel voluntário | Referência para E2/E3 | idem |
| mobile `CampusPet-Voluntário/vite.config.ts` (PWA) | Manifest e service worker | Adaptar | Reaproveitar estrutura, mas remover `devOptions`, tirar o manifest do precache e não cachear dados autenticados | Base para E6 | idem |
| mobile `*/src/lib/firebase.ts`, `dist/`, `dev-dist/` | Configuração e builds | Descartar | M1; artefatos gerados não pertencem ao repositório | Nenhum | — |
| mobile `FieldMap`, `Inspection`, `ReportOccurrence`, `Notifications`, Capacitor, Leaflet, jsPDF, EmailJS, MUI | Funcionalidades/deps fora do escopo | Descartar | 01 §8 e 03 §8; e-mail passa a ser do Supabase Auth com SMTP próprio | Reduz superfície | — |
| mobile `image/*`, `public/logo.png`, ícones PWA | Marca e capturas | Descartar no código (identidade é configurável) | Logo institucional vira dado de configuração (RN-18) | Seeds usam marca fictícia | titularidade a confirmar |
| Dados do projeto Firebase | Dados operacionais | Fora de E0 | Migração não definida (01 §11); possível PII real (M7) | Nenhum no MVP | UERN/instituição |

## 6. Recomendação de stack

### 6.1 Proposta

| Camada | Recomendação | Fundamento |
|---|---|---|
| Linguagem | TypeScript (modo estrito) | Comum aos dois legados; tipos gerados do banco (07 §7) |
| Frontend | React + Vite, SPA | Proposta de 05 §1; mesmo modelo do mobile (Vite + React + Tailwind); hospedagem estática simples para auto-hospedagem |
| Roteamento | React Router | Já usado no mobile; suficiente para SPA |
| UI | Tailwind CSS 4 + shadcn/ui (Radix) regenerado, `lucide-react` | Presentes nos dois legados; componentes acessíveis e MIT; sem MUI |
| Formulários e validação | React Hook Form + Zod | RHF já usado no mobile; Zod para validar formulários no cliente sem substituir a validação no servidor |
| Dados no cliente | `@supabase/supabase-js` + TanStack Query | Cache e invalidação explícitos; nenhum estado autenticado persistido no service worker |
| Backend | Supabase: PostgreSQL com schemas privados, RLS, grants revogados e RPC `SECURITY DEFINER` tipadas; Auth (e-mail/senha, convite, recuperação); Storage privado; Edge Functions só para Admin Auth, ingestão pública e URLs de 300 s | 05 §1, §3–§6; elimina W1–W5 e M3–M6 |
| PWA | `vite-plugin-pwa` com manifest fora do precache e sem cache de respostas autenticadas | `CLAUDE.md`; 05 §8; RNF-05/06 |
| Testes | Vitest + Testing Library (unidade e componentes); pgTAP via `supabase test db` (RLS, grants, RPC, concorrência); Playwright (E2E e acesso direto por papel) | 07 §5 exige testes negativos por papel e de banco |
| Qualidade e CI | ESLint, Prettier, `tsc --noEmit`, GitHub Actions (lint, tipos, build, testes) | 05 §2 e 07 §6 |
| Ferramentas | Node.js LTS e **npm** com `package-lock.json`; Supabase CLI e Docker para ambiente local | npm já disponível (11.20.0) e usado nos lockfiles legados; pnpm não instalado |

As versões exatas serão fixadas em E1 pelo lockfile, após confirmar releases estáveis e compatibilidade; este documento não as fixa (05 §1).

### 6.2 Alternativa considerada: Next.js (como no `CampusPet` web)

Descartada para o MVP. Server Actions e Route Handlers criariam uma segunda camada de regras e um servidor de aplicação a hospedar, contrariando 05 §1 ("evitar servidor de aplicação complexo e duplicação de regras no frontend"); o código Next existente não é reaproveitável (W1–W5). A única vantagem relevante, SSR para o portal, não é requisito do MVP. Reavaliar por ADR se SEO do portal virar requisito.

### 6.3 Estado do ambiente local (verificado em 03/12/2026)

| Ferramenta | Situação |
|---|---|
| Node.js | v26.13.0 instalado (confirmar em E1 se é a linha LTS a fixar) |
| npm | 11.20.0 instalado |
| Docker | 29.9.3 instalado (daemon não testado) |
| Supabase CLI | **não instalado** — instalação depende de autorização em E1 |
| GitHub CLI (`gh`) | não instalado |

## 7. Riscos e ações recomendadas

| Risco | Ação proposta | Quem decide |
|---|---|---|
| Projeto Firebase identificado em código possivelmente público, sem regras versionadas, possivelmente com PII real (M1, M7) | Revisar regras Firestore/Storage, restringir a chave web por domínio e, se houver exposição, rotacionar; avaliar desativação do projeto. Não acessar nem migrar dados no MVP | Responsável (operação externa, 07 §2.4) |
| Segredo JWT com valor padrão no `develop` do web (W2); `proxy.ts` confia no perfil do token. Não se sabe se alguma instalação rodou com o fallback | Sob autorização, verificar se houve instalação/deploy desse branch; se confirmado o uso do fallback, rotacionar o segredo e invalidar tokens emitidos. O CampusPet-next não reutiliza esse código | Responsável |
| Chave e templates EmailJS no cliente; o fluxo cria contas com senha provisória previsível e tenta enviá-la por e-mail (M2, M3); a entrega efetiva não foi verificada | Primeiro confirmar se o legado ainda está em uso; se estiver, suspender o cadastro de voluntários por esse fluxo antes de qualquer rotação. Depois, rotacionar a chave EmailJS e, sob autorização específica, identificar no Firebase Auth todas as contas criadas pelo fluxo (inclusive as que ficaram sem perfil ou sem e-mail entregue) e exigir troca de senha | Responsável |
| Titularidade sem licença (seção 4) | Manter reaproveitamento conceitual; antes de qualquer cópia literal ou da publicação MIT, confirmar a titularidade e obter autorização registrada dos titulares aplicáveis (seção 4; 07 §2.4). Anuência de contribuidores identificados no Git não basta por si só | Responsável, com contribuidores e UERN conforme a titularidade confirmada |
| Prazo curto (20/12) com stack nova | Reaproveitar UX do mobile e shadcn regenerado; seguir a prioridade vertical de 07 §4 | — |
| Supabase CLI ausente | Instalar a versão fixada em E1, com autorização | Responsável |

## 8. Pendências técnicas de E0 (07 §2.4) e materialização em E1

Sem reabrir as decisões confirmadas, os pontos abaixo devem ser confirmados antes de congelar o modelo:

- **Invariantes de 04 §4.1:** materializar com `CHECK`, índices únicos parciais (adoção ativa por animal, estorno único), triggers de disponibilidade em INSERT/UPDATE de estados finais e locks em ordem global. Proposta: implementar já em E1/E2 como migrações, com testes pgTAP.
- **Autoria e confirmação (04 §3, RN-15):** na aprovação, `created_by` vem de `approvals.submitted_by` e `confirmed_by` da identidade validada (`auth.uid()`) do gestor ativo que efetiva; na operação direta, ambos recebem o gestor ativo. Nunca a partir do payload ou de valor enviado pelo cliente.
- **Versões de solicitação:** coluna `version` incrementada por RPC e conferida na efetivação da adoção.
- **`age_group`:** enum fechado `juvenile`, `young`, `adult`, `senior`, `unknown`.
- **Idempotência:** tabela `idempotency_keys` com reserva e efetivação na mesma transação; escopos `user:<uid>` e `public:adoption_interest`; fingerprint HMAC com segredo só no servidor.
- **Cortes:** nenhum corte de escopo proposto nesta etapa. Correção excepcional de óbito/retorno de adoção continua prevista e poderá ser adiada com registro se houver risco ao prazo.

## 9. Decisões que dependem de aprovação

**Situação em 04/12/2026:** o responsável aprovou os itens 1, 2, 4 e 5 (diretrizes registradas em 04 §4.1, 05 §1 e 07 §5), encerrou a E0 ciente de que a última correção não foi revisada pelo Codex e autorizou a E1. O item 3 (problemas de segurança dos legados) será tratado separadamente, sem acesso a serviços remotos nem alteração dos projetos anteriores.

1. Aprovar a stack da seção 6 (ADR-001) e o uso de npm.
2. Aprovar a matriz de reaproveitamento da seção 5 (somente conceitual/regeneração, sem cópia literal).
3. Decidir sobre as ações externas da seção 7 (regras do Firebase, segredo JWT do `develop`, rotação de chaves, contas criadas com senha previsível), que não serão executadas pelo agente sem autorização.
4. Autorizar a instalação do Supabase CLI e das dependências em E1.
5. Confirmar a abordagem de materialização da seção 8.
6. Autorizar o início de E1.
