# Modelagem de Dados

**Projeto:** CampusPet (nome provisório) · **Versão:** 0.3 — consolidada após segunda revisão documental  
**Data:** 03/12/2026 · **Marco:** 20/12/2026  
**Dependências:** [Visão e escopo](01-visao-e-escopo.md), [SRS](02-requisitos.md), [Regras de negócio](03-regras-de-negocio.md).

## 1. Objetivo e limites

Definir o modelo lógico relacional para PostgreSQL/Supabase, sua correspondência com RF e RN e as restrições que deverão ser materializadas em migrações. Não é um script executável nem comprovação de implementação. O modelo físico final dependerá da revisão e dos testes. Uma instalação corresponde a uma instituição; não há tabela de tenants nem banco central. Nomes de tabelas e atributos em inglês, interface em português. UUIDs para entidades, `timestamptz` para instantes, `date` para datas de domínio e `numeric(14,2)` para valores BRL; evitar `float` para dinheiro. Campos marcados `?` são opcionais. Chaves primárias e referências não autorizam acesso por si só.

## 2. Modelo entidade-relacionamento

```mermaid
erDiagram
    PROFILES ||--o{ ANIMALS : registers
    ANIMALS ||--o{ ANIMAL_PHOTOS : has
    ANIMALS ||--o{ HEALTH_EVENTS : has
    ANIMALS ||--o{ ANIMAL_HISTORY : has
    ANIMALS ||--o| ANIMAL_PUBLICATIONS : has
    ANIMAL_PUBLICATIONS ||--o{ PUBLICATION_PHOTOS : includes
    ANIMAL_PHOTOS ||--o{ PUBLICATION_PHOTOS : referenced
    ANIMALS ||--o{ ADOPTION_REQUESTS : receives
    ANIMALS ||--o{ ADOPTIONS : history
    ADOPTION_REQUESTS o|--o| ADOPTIONS : originates
    FINANCIAL_CATEGORIES ||--o{ FINANCIAL_ENTRIES : classifies
    ANIMALS o|--o{ FINANCIAL_ENTRIES : costs
    FINANCIAL_ENTRIES ||--o{ FINANCIAL_ATTACHMENTS : has
    FINANCIAL_ENTRIES ||--o| FINANCIAL_REVERSALS : reversed_by
    PROFILES ||--o{ APPROVALS : submits
    PROFILES o|--o{ APPROVALS : decides
    ANIMALS o|--o{ APPROVALS : concerns
    APPROVALS ||--o{ APPROVAL_ATTACHMENTS : has
    PROFILES o|--o{ AUDIT_EVENTS : actor
```

`idempotency_keys` e `public_rate_limits` são tabelas técnicas sem FK de domínio (omitidas no DER por legibilidade). `institution_settings` é um singleton, independente dos demais relacionamentos; `profiles` referencia `auth.users`. FKs de autoria omitidas no desenho para legibilidade, mas obrigatórias conforme dicionário. Não usar cascatas que destruam histórico. Não criar tabelas próprias de senha, sessão, estoque, notificações ou pagamentos.

## 3. Dicionário de dados lógico

Campos comuns, quando pertinentes: `id uuid PK`, `created_at timestamptz`, `created_by uuid FK profiles`, `updated_at timestamptz`, `version bigint` para controle otimista. Identidade de autoria obtida no backend, nunca aceita como confiável a partir do formulário. O papel de cada usuário vem de `profiles`, não de metadados editáveis. A indicação de tipo abaixo é uma proposta de implementação.

| Entidade | Atributos específicos (além dos campos comuns aplicáveis) | Restrições principais | RF / RN |
|---|---|---|---|
| `profiles` | `id uuid PK/FK auth.users`, `display_name text`, `role text`, `active boolean` | role gestor/voluntário; preservar conta e referência histórica; proteger último gestor ativo | RF-01/02; RN-01/02 |
| `institution_settings` | `id smallint PK=1`, `name`, `logo_path?`, `primary_color`, `secondary_color`, `description?`, `general_contacts jsonb`, `whatsapp_number text?`, `social_links`, `donation_info?`, `timezone`, `portal_enabled`, `institution_enabled`, `donations_enabled`, `showcase_enabled`, `form_enabled`, `whatsapp_enabled`, `transparency_enabled`, `public_indicators_enabled` | uma linha; validar links, cores, dependências e texto; seções públicas desligadas por padrão (proposta) | RF-16/17/18; RN-17/18 |
| `portal_appearance` (B-23) | `id smallint PK=1`, `model` (classic/photo/compact), `headline text?`, `cover_mode` (default/none/photo), `cover_publication_id? FK animal_publications`, `cover_publication_version?`, `cover_photo_id? FK animal_photos`, `focus_y` 0–100, `version`, `updated_by FK profiles` | uma linha, separada de `institution_settings` (versão própria); frase de 1 a 60 caracteres; campos da foto presentes só com capa por foto; escolha validada contra a versão atual da publicação e a foto ainda pertencente a ela; capa efetiva calculada na leitura pública (portal e vitrine ativos, publicação na mesma versão, publicada e elegível), sem alterar a escolha registrada | RF-16/17; RN-17/18 |
| `animals` | `name`, `species`, `sex?`, `coat?`, `estimated_birth_date?`, `age_precision?`, `intake_date?`, `care_status`, `care_mode`, `health_condition`, `adoption_available boolean`, `archived_at?`, `location_notes?`, `internal_notes?`, `publication_suspended boolean`, `version` | identificação estável; estados conforme seção 4; sem remoção física ordinária | RF-03/05/06; RN-03/04/06/07 |
| `animal_photos` | `animal_id FK`, `object_path unique`, `mime_type`, `size_bytes`, `retired_at?`, `retired_by? FK profiles`, `retire_reason?` (B-36) | arquivo privado validado; não implica publicação; sem exclusão; a única alteração aceita é marcar a retirada (os três campos juntos, uma vez), pela RPC `animal_photo_retire` | RF-03/06; RN-18; B-36 |
| `health_events` | `animal_id FK`, `event_type`, `occurred_on?`, `description?`, `details jsonb`, `supersedes_id? FK health_events`, `reason text?` | validação tipada por evento; revisão append-only; anterior e revisão do mesmo animal/tipo; impedir bifurcação de revisão por índice único parcial; motivo obrigatório em revisão | RF-04; RN-05 |
| `animal_history` | `animal_id FK`, `event_type`, `effective_on?`, `reason?`, `before_state jsonb`, `after_state jsonb` | eventos de estado/arquivamento/óbito e retificação; causa de óbito informada ou desconhecida em payload validado | RF-05/08; RN-04/06/09 |
| `animal_publications` | `animal_id unique FK`, `public_name`, `species`, `sex?`, `age_group text`, `coat?`, `description`, `published boolean`, `approved_at`, `approved_by FK profiles`, `version` | snapshot aprovado separado; age_group obrigatório com default unknown; domínio fechado conforme §4; elegibilidade consultada dinamicamente; sem dados privados | RF-06/17; RN-07 |
| `publication_photos` | `publication_id FK`, `photo_id FK`, `sort_order` | par único; foto do mesmo animal; ao menos uma foto para publicar | RF-06/17; RN-07/18 |
| `adoption_requests` | `animal_id FK`, `contact_name?`, `email?`, `phone?`, `message?`, `status`, `decision_reason?`, `reviewed_by?`, `reviewed_at?`, `privacy_notice_version`, `version bigint NOT NULL DEFAULT 1` | versão positiva; incrementada nas alterações relevantes; ao receber, nome e ao menos um contato válido; permitir posterior minimização; sem listagem pública; status inicial recebida | RF-07; RN-08 |
| `adoptions` | `animal_id FK`, `request_id? unique FK`, `adopter_name?`, `adopter_contact?`, `effective_on date`, `status`, `closed_on?`, `closure_reason?`, `created_by FK profiles`, `confirmed_by FK profiles`, `source_approval_id? unique` | na confirmação, nome e contato necessários; posteriores anonimizações controladas; uma adoção ativa por animal; solicitação do mesmo animal; preservar eventos encerrados | RF-08; RN-09 |
| `financial_categories` | `name`, `kind`, `active` | `kind`: `donation` (doação material) ou `expense` (despesa); tipo compatível com lançamento; nome único por tipo (normalizado); sem exclusão de categoria referenciada | RF-09; RN-10 |
| `financial_entries` | `kind`, `category_id? FK`, `animal_id? FK`, `effective_on date`, `description`, `amount? numeric(14,2)`, `method?`, `material_quantity? numeric`, `material_unit?`, `estimated_value? numeric(14,2)`, `donor_name?`, `confirmed_at`, `created_by FK profiles`, `confirmed_by FK profiles`, `source_approval_id? unique` | somente registros oficiais; categoria obrigatória em doação material e despesa e proibida em nova doação monetária (B-34; registros anteriores conservam a sua); doação monetária/despesa: valor positivo e meio; material: descrição, quantidade/unidade quando aplicável e estimativa separada; animal apenas em despesa; identificação de doador privada | RF-10/11; RN-10/11/12 |
| `financial_attachments` | `entry_id FK`, `object_path unique`, `mime_type`, `size_bytes` | comprovante privado; acesso gestor ativo e voluntário ativo autor original do lançamento, conforme RN-10/11/13 e autorização atual; autoria não muda na confirmação | RF-11; RN-18 |
| `financial_reversals` | `entry_id unique FK`, `effective_on date`, `reason`, `created_by FK` | integral, uma por original; data não anterior ao lançamento; material não afeta caixa; sem estorno de pendência | RF-11; RN-11/12 |
| `approvals` | `operation_type`, `animal_id? FK`, `payload jsonb`, `expected_versions jsonb`, `status`, `submitted_by FK`, `submitted_at`, `decided_by? FK`, `decided_at?`, `decision_reason?`, `result_entity_id? uuid`, `request_key uuid` | tipos permitidos; payload validado por tipo; decisão terminal; idempotência única por autor/chave; acesso a projeções distintas | RF-12; RN-13/14 |
| `approval_attachments` | `approval_id FK`, `object_path`, `mime_type`, `size_bytes` | anexos privados da submissão, não publicação automática | RF-12; RN-14/18 |
| `idempotency_keys` | `actor_scope text`, `request_key uuid`, `operation text`, `request_fingerprint text`, `response_payload jsonb`, `created_at timestamptz` | PK (`actor_scope`, `request_key`); fingerprint protegido sem PII bruta, resposta mínima; sem acesso direto do cliente | RF-07/08/10/11/12; RN-14 |
| `public_rate_limits` | `scope_key text`, `window_start timestamptz`, `hits integer` | PK (`scope_key`, `window_start`); `hits > 0`; atualização atômica, retenção limitada | RF-07; RNF-04 |
| `audit_events` | `actor_id? FK`, `action`, `entity_type`, `entity_id? uuid`, `occurred_at`, `outcome`, `changes jsonb`, `reason?`, `correlation_id? uuid` | inserção por backend; leitura gestor; sem UPDATE/DELETE ordinário; conteúdo mínimo e redigido | RF-13; RN-15 |

`general_contacts`, `social_links` e `donation_info` são estruturas pequenas com esquema validado; `whatsapp_number` é texto opcional normalizado, só com dígitos e DDI. O telefone de `general_contacts` conserva o `+` do código do país (B-53); os salvos antes, sem `+`, continuam válidos. A projeção pública aplica as flags de RN-17; não armazenar segredos nelas. `details` e `payload` são JSONB apenas para dados variáveis por tipo, não substitutos para FKs, valores monetários, status ou campos de consulta. `audit_events.entity_id` e `approvals.result_entity_id` são referências polimórficas de rastreabilidade, não FKs genéricas; operações tipadas verificam a entidade real. Índices nas FKs e colunas de filtro: `animals(care_status, archived_at)`, `animals(species)`, `health_events(animal_id, occurred_on)`, `adoption_requests(animal_id,status)`, `adoptions(effective_on)`, `financial_entries(effective_on,kind)`, `financial_entries(animal_id,effective_on)`, `financial_reversals(effective_on)`, `approvals(status,submitted_at)`, `approvals(submitted_by,submitted_at)`, `audit_events(occurred_at)` e ator/entidade conforme consulta. Medir antes de adicionar índices não essenciais.

Em `financial_entries` e `adoptions`, `created_by` é obrigatório e preserva o autor original: `approvals.submitted_by` quando houver aprovação, ou o gestor ativo que executou diretamente a operação. `confirmed_by` identifica exclusivamente o gestor responsável pela efetivação. Ambos são preenchidos pelo backend, preservados nas consultas e na auditoria e não editáveis ordinariamente. O voluntário mantém acesso às suas submissões/comprovantes autorizados após aprovação; isso não amplia acesso aos custos gerais ou à PII dos adotantes.

### 3.1 Conteúdo dos eventos de saúde

| Tipo | Dados e validações do payload |
|---|---|
| vaccination | `vaccine_name`, `next_dose_on?`; data de aplicação conhecida |
| deworming | `product_or_procedure`, `next_application_on?`; data conhecida |
| weight | `weight_kg numeric > 0`; data conhecida |
| neutering | `performed boolean`, `notes?`; data quando conhecida |
| consultation | `reason`, `professional?`; data conhecida |
| treatment | `description`, `occurred_on` obrigatório como início, `end_on?` não anterior a `occurred_on`; detalhes registrados |

Usar funções/restrições de validação; datas desconhecidas somente quando RN-05 permitir. Corrigir criando evento sucessor, mesma cadeia; relatório usa versão vigente e histórico pode mostrar versões anteriores. Não inferir diagnóstico nem definir elegibilidade somente pela ocorrência de uma consulta.

## 4. Estados e invariantes

| Domínio | Valores lógicos |
|---|---|
| Acolhimento (`care_status`) | `in_care`, `adopted`, `deceased` |
| Modalidade (`care_mode`) | `community`, `shelter`, `foster`, `other`, `unknown` |
| Saúde | `unknown`, `stable`, `treatment`, `critical` |
| Faixa etária pública (`age_group`) | `juvenile` (Filhote), `young` (Jovem), `adult` (Adulto), `senior` (Idoso), `unknown` (Não informado) |
| Solicitação | `received`, `in_review`, `approved`, `rejected`, `closed` |
| Adoção | `active`, `returned`, `corrected` |
| Aprovação | `pending`, `approved`, `rejected`, `cancelled` |
| Lançamento | `cash_donation`, `material_donation`, `expense` |

- Disponibilidade, snapshot publicado, suspensão e arquivamento são separados. Animal adotado, falecido ou arquivado não pode permanecer disponível/publicado. Saúde grave e pendência de óbito bloqueiam publicação e novos interesses. Retirada preventiva deve deixar trilha; não republicar automaticamente após correção/rejeição.
- A consulta pública filtra em tempo real o singleton, flags, estado oficial e snapshot aprovado. Identificador público pode ser UUID não sequencial, mas não é mecanismo de autorização.
- Adoção ativa: índice único parcial por animal (`WHERE status='active'`). O procedimento de confirmação exige compatibilidade do animal, associação opcional com solicitação aprovada e fecha as demais abertas. Proposta: validar que a solicitação selecionada esteja aprovada; adoção externa pode ser registrada sem solicitação. Retorno/correção mantém histórico e desativa disponibilidade/publicação.
- `version` muda em edições relevantes. Em `adoption_requests`, iniciar em 1 e incrementar atomicamente em toda alteração de status, decisão, dados de contato ou outros dados utilizados para efetivação; operações de adoção verificam a versão esperada antes de produzir efeitos. Usar bloqueio e validação no mesmo comando transacional; em conflito, reanalisar, nunca sobrescrever silenciosamente. Aprovação guarda versões pertinentes (animal, publicação e solicitação, se houver), verifica estado novamente e bloqueia registros em ordem estável. Mudança que torne a proposta obsoleta retorna conflito sem aplicar efeito.
- FKs com `RESTRICT`/`NO ACTION` quando histórico é necessário; sem deleção de `auth.users` no fluxo ordinário. `CHECK` para enums, valor e datas da mesma linha; regras entre tabelas em funções/transações e índices únicos. Constraints não substituem grants e RLS.

### 4.1 Restrições e concorrência consolidadas

- `sex`: `male`, `female`, `unknown`; `age_precision`: `exact`, `estimated`, `unknown` (permitir NULL se não informado ou normalizar para unknown, sem inventar data). `CHECK` limita valores. Datas futuras de nascimento não são aceitas.
- Correções de saúde: `CHECK (supersedes_id IS NULL OR (reason IS NOT NULL AND length(btrim(reason)) > 0))` e índice único parcial em `supersedes_id WHERE supersedes_id IS NOT NULL`. Validar mesma entidade/tipo, autoria e ausência de ciclos; bloquear evento vigente antes de criar revisão. Não aceitar NULL como justificativa.
- Invariante RN-04: trigger `BEFORE INSERT OR UPDATE ON animals` força `NEW.adoption_available := false` quando `NEW.care_status IN ('adopted', 'deceased')` ou `NEW.archived_at IS NOT NULL`; `CHECK` defensivo impede disponibilidade verdadeira nesses estados (care_status e adoption_available NOT NULL). Em atualizações, trigger `AFTER UPDATE OF care_status, archived_at, health_condition ON animals` despublica o snapshot quando adotado, falecido, arquivado ou crítico, incrementando a versão da publicação se alterada. Saúde grave e suspensão preventiva bloqueiam exposição e novos interesses; não equivalem automaticamente a retirar a intenção de disponibilizar animal em cuidado. RPCs de publicação/disponibilidade bloqueiam a mesma linha do animal, revalidam todas as condições; projeção pública verifica elegibilidade em cada consulta. Não republicar nem reativar disponibilidade automaticamente após correção/retorno. Bloquear arquivamento com adoção ativa.
- `animal_publications.age_group`: `NOT NULL DEFAULT 'unknown'` e CHECK para o domínio da seção 4. A equipe classifica no preparo do snapshot aprovado; não inferir idade nem impor faixas cronológicas por espécie. Usar os mesmos valores em filtros, projeções e validações do backend.
- Serializar comandos do mesmo animal com lock da linha `animals` antes de validar pendências/estado. Submissão e confirmação direta verificam incompatibilidades (óbito × adoção, publicação incompatível com óbito etc.); pendência de óbito cancelada/rejeitada conserva suspensão. Definir ordem global de locks: perfil/controle administrativo quando necessário, animal, publicação/solicitações/adoção, pendências e outros registros; nenhuma RPC adquire na ordem inversa. Testar deadlocks/retry.
- Último gestor: toda alteração de papel/ativação/desativação ou exclusão passa por serialização em lock dedicado/singleton administrativo adquirido **antes** de verificar contagem de gestores ativos, inclusive bootstrap/reconciliação. Trigger defensivo impede UPDATE/DELETE que deixe zero gestores ativos, mas não confiar apenas em contagem sem serialização ou em lock tardio das linhas; usar snapshot/isolamento compatível ou retry de serialização. Testar duas desativações simultâneas. Não excluir `auth.users` pelo fluxo normal.
- `financial_entries.effective_on` e `financial_reversals.effective_on` não futuros: validar na RPC de submissão e de confirmação/estorno pela data `(now() AT TIME ZONE timezone_institucional)::date`; fuso IANA validado. Estorno >= data original. Não usar `CHECK` dependente de relógio ou de outra tabela para essa regra dinâmica.
- `idempotency_keys`: reserva atômica pela PK e operação dentro da mesma transação. Escopos definidos exclusivamente pelo servidor: `user:` concatenado ao UUID de `auth.uid()` para comandos autenticados, `public:adoption_interest` fixo por instalação para formulário público (independente de IP, rede ou sessão). Cliente gera UUID aleatório de alta entropia para cada intenção de envio e preserva a mesma chave e payload em retries; nunca deriva a chave de PII. Comparar operação e fingerprint do payload canônico (HMAC com segredo do servidor quando houver dados pessoais), rejeitar genericamente chave reaproveitada com payload diferente; retornar resultado mínimo anterior após revalidar autorização quando autenticado. No formulário, resposta genérica sem PII, identificador consultável ou acesso a registros de terceiros; não disponibilizar endpoint de consulta por chave. Reenvio concorrente aguarda commit ou recebe conflito recuperável, nunca duplica efeito durante retenção. Chaves públicas expiram após 24 horas do commit; limpeza administrativa exclui somente registros expirados e não em processamento. Após esse prazo não há garantia de deduplicação pública pela mesma chave. Para adoção efetivada, lançamentos e estornos, manter chave/registro mínimo ou unicidade durável equivalente sem expiração que permita repetir efeitos, preservando política de minimização de dados e sem PII bruta. Rate limit é independente da idempotência: usa origem confiável pseudonimizada com segredo do servidor + limite por instalação; incrementar atomicamente antes de processar envio, inclusive tentativas inválidas; persistir contagem mesmo se validação falhar (transação própria); expurgar janelas vencidas conforme política. Mudança de rede não altera escopo da chave, embora limites antiabuso continuem aplicáveis.
- **Diretrizes de implementação aprovadas em E0 (04/12/2026):** serializar operações críticas por animal com ordem consistente de locks; bloqueio transacional dedicado para proteção do último gestor ativo; restrições e triggers defensivos para disponibilidade e publicação; reserva atômica das chaves de idempotência, recusa de reutilização incompatível e proteção contra efeitos duplicados; rate limit persistente inclusive quando o envio público for rejeitado. Cada mecanismo é implementado na etapa em que a entidade correspondente surge (07 §3).


## 5. Operações transacionais

| Operação | Efeitos na mesma transação PostgreSQL |
|---|---|
| Cadastro/edição interna | validar permissão e campos, aplicar dados permitidos, registrar histórico quando pertinente e auditoria; não escrever snapshot público |
| Submeter operação crítica | validar payload e autor, gravar pendência; se óbito, suspender exposição preventivamente; auditar |
| Aprovar pendência | bloquear pendência e entidades; checar gestor ativo e versões; executar ação tipada; vincular resultado; marcar decisão e registrar auditoria. Falha reverte tudo |
| Rejeitar/cancelar | validar ator e estado pendente, registrar motivo/decisão; nenhuma movimentação oficial. Rejeição ou cancelamento de óbito mantém suspensão até ação explícita do gestor após revalidar elegibilidade |
| Confirmar adoção | registrar adoção com autor original e gestor confirmador, validar versão da solicitação vinculada quando houver, alterar situação do animal, desativar publicação/disponibilidade, fechar interesses e auditar |
| Confirmar óbito/arquivar/retificar | atualizar estado, retirar divulgação, preservar eventos e motivo. Para interesses em aberto, proposta: encerrar com motivo no óbito/arquivamento definitivos; não encerrar na suspensão temporária |
| Confirmar lançamento/estornar | inserir registro oficial ou compensação, checar valor/categoria/vínculos e unicidade, registrar autoria original, confirmação do gestor e auditoria |
| Enviar interesse público | validar flags e elegibilidade atual sob bloqueio coerente com adoção, validar dados e abuso no endpoint, criar recebida e retornar confirmação mínima |

Operações críticas diretas do gestor usam a mesma função de domínio que aprova propostas. Proibir DML direto nas tabelas de domínio por anon/authenticated; mutações via RPCs tipadas, transacionais e auditadas. Idempotência transversal conforme 4.1. Arquivos são enviados previamente a caminhos privados; vincular metadados somente após verificar o objeto. Storage não participa da transação SQL: em falhas, remover órfãos por processo documentado, sem remover arquivos ainda referenciados. Para retirada de exposição pública, a emissão de novas URLs assinadas exige elegibilidade atual; URLs emitidas duram 300 segundos (ver arquitetura).

## 6. Consultas e indicadores

Não manter saldos mutáveis duplicados. Definir projeção interna de fatos financeiros: lançamentos confirmados com sinal positivo (entrada) ou negativo (saída); estornos com sinal inverso e data própria. `financial_reversals` deriva valor e natureza do original; não copiar campos editáveis. Doações materiais ficam em consulta separada; excluir dos totalizadores vigentes as estornadas/canceladas com efeito até a data de corte, preservar histórico e status. Não há saldo inicial. Calcular receitas líquidas, despesas líquidas, resultado do período e saldo acumulado conhecido até data conforme RN-12. Exemplo de teste: entrada 500 e saída 150 em novembro, estorno da saída em dezembro, doação material estimada em 200 e pendência 70: novembro=350, dezembro=150, acumulado=500; valores materiais/pendentes não entram.

Relatórios: animais por situação/espécie (estado atual), adoções por data de efetivação com indicação de encerramento/retificação, custos líquidos por animal, receitas e despesas por período, doações materiais separadas. Dashboard gestor usa as mesmas consultas; voluntário recebe somente indicadores operacionais e próprias pendências. Transparência retorna agregados explicitamente liberados, sem IDs pessoais, comprovantes ou linhas financeiras. Relatórios históricos não reconstituem arbitrariamente a posição de cada animal em datas anteriores; se necessário, consultar eventos e declarar a definição do indicador.

## 7. Autorização e dados pessoais

As entidades internas residem obrigatoriamente em schema privado não exposto pela API; funções/projeções autorizadas em schema exposto, conforme arquitetura. Usar RLS onde há acesso por papéis de aplicação, proteção de colunas por projeção e grants mínimos; proibir acesso direto às tabelas sensíveis. Voluntários consultam seus pedidos/lançamentos, registros operacionais e contatos mínimos das solicitações; adotantes, comprovantes de terceiros, relatórios e auditoria geral restritos. Cópia pública explicitamente selecionada; não retornar `SELECT *`. Remoção/anonimização controlada de PII deve preservar fatos de domínio e autoria quando pertinente; regras de retenção dependem de validação institucional.

## 8. Migração, teste e pontos a validar

Separar migrações em fundação, animais/saúde, adoção/publicação, financeiro, aprovações/auditoria e políticas/projeções; respeitar dependências reais (criar auditoria/funções comuns antes dos módulos que as utilizam). Cada migração deve reproduzir banco local limpo. Seeds apenas sintéticas. Não migrar Firebase automaticamente; primeiro inventariar coleções, arquivos, usuários e autorização. Não exportar senhas ou presumir portabilidade dos hashes.

Validar antes de congelar modelo: representação final de estados e datas desconhecidas, decisão de eventual corte de exceções de óbito/retorno, nomes e tipos físicos, limites de arquivos, demais políticas de retenção e implementação dos locks (janela de idempotência pública de 24 horas já definida). Suspensão, projeções de contatos, caixa sem saldo inicial, estorno integral e schema privado seguem regras v0.3. As propostas novas (JSONB tipado, revisões de saúde, encerramento de interesses em estado final, flags específicas, nomes/tipos de colunas) são decisões de projeto para revisão, não requisitos adicionais aprovados. Referência técnica: [restrições do PostgreSQL](https://www.postgresql.org/docs/current/ddl-constraints.html).
