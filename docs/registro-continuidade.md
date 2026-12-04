# Registro de continuidade do projeto

Documento vivo, atualizado ao fim de cada etapa. Reúne o que precisa chegar aos futuros integrantes e à consolidação final da documentação de Engenharia de Software (arquivos DOCX editáveis, ainda não produzidos). Não substitui os documentos 01–08 nem os relatórios de etapa; aponta para eles.

Última atualização: 04/12/2026 (implementação da E4, antes da revisão do Codex e da validação do responsável; itens da E4 marcados como propostos).

## 1. Critérios

- **Nenhuma pendência é considerada resolvida sem a implementação e a validação correspondentes** (teste executado ou verificação registrada em relatório de etapa). A situação só muda para "Resolvida" com referência à evidência.
- **Classes:**
  - **A — Obrigatória no cronograma:** requisito, teste de aceite (07 §5) ou entregável de etapa (07 §3) ainda previsto até 20/12/2026.
  - **B — Melhoria opcional:** não exigida pelos documentos 01–08; aplicar se houver tempo, sem ampliar o escopo.
  - **C — Limitação aceita:** comportamento conhecido e documentado; pode ser transferido para a edição de 2027.
- **Prioridade:**
  - **Alta:** afeta segurança, integridade ou um requisito do MVP.
  - **Média:** afeta operação ou qualidade perceptível.
  - **Baixa:** conforto, manutenção ou refinamento.
- **Situação:**
  - **Pendente:** ainda não tratada.
  - **Proposta (Ex):** registrada durante a etapa indicada, aguardando validação do responsável no encerramento dela.
  - **Adiamento confirmado:** decisão do responsável registrada.
  - **Aceita:** limitação aprovada e documentada.
  - **Resolvida:** com evidência.
- Os identificadores antigos (`UI-xx`, `LT-xx`), citados nos relatórios 11 e 12, aparecem entre parênteses para rastreabilidade.

## 2. Classe A — Funcionalidades e verificações obrigatórias ainda previstas

| ID | Origem | Descrição | Justificativa do adiamento | Prioridade | Impacto no sistema | Etapa prevista | Situação |
|---|---|---|---|---|---|---|---|
| A-01 | E3 | Retificação excepcional de óbito pelo gestor (RN-06) e retorno/correção de adoção (RN-09), com transição auditada que preserve o registro original. | Exceção adiável (07 §4; CLAUDE.md) para proteger o prazo; adiamento confirmado pelo responsável no encerramento da E3. Nenhuma operação parcial foi oferecida. | **Alta** (prioritária para avaliação na E7, conforme a disponibilidade de tempo) | Erros de registro de óbito ou adoção não podem ser corrigidos pelo sistema; a tabela de adoções recusa alterações. | E7 ou versão posterior (2027) | Adiamento confirmado |
| A-02 | E3 | Endpoint público de interesse (RF-07): honeypot, rate limit persistente, idempotência pública de 24 h, resposta sem PII. (LT-13) | Pertence à E5 (portal) por 07 §3; a E3 entregou a regra interna (`adoption_request_receive`). | Alta | Sem ele, visitantes não registram interesse pelo sistema. | E5 | Pendente |
| A-03 | E3 | Vitrine pública (RF-06/RF-17) com flags de portal e URLs assinadas de 300 s para fotos elegíveis (T04). (LT-13) | Pertence à E5; a E3 entregou a projeção interna `public_showcase`. | Alta | Animais publicados ainda não aparecem ao público. | E5 | Pendente |
| A-04 | E2 | Configuração institucional (`institution_settings`) e fuso configurável; hoje o fuso fixo é `America/Sao_Paulo`. (LT-11) | Configuração institucional é escopo da E5; fuso provisório confirmado no encerramento da E2. | Média | Datas de efeito usam o fuso fixo; instalação em outro fuso exigiria ajuste. | E5 | Pendente |
| A-05 | E2–E4 | Responsividade e acessibilidade das telas da E2, E3 e E4 (inclusive Financeiro, diálogo de lançamento com envio de comprovantes e aba Custos; teclado, zoom, contraste, leitores de tela) e E2E em viewport móvel (T11, RNF-05). (LT-12) | Revisão de interface e responsividade planejada para a E6. | Média | Uso em celular e por pessoas com deficiência não verificado nas telas novas. | E6 | Pendente |
| A-06 | E1 | PWA: manifest fora do precache, service worker, cache seguro de sessão, instalação, CSP e headers de segurança (T11, RNF-06). | Entregável da E6 e da implantação (07 §3). | Alta | Sem PWA instalável; headers ainda dependem do servidor de desenvolvimento. | E6/E7 | Pendente |
| A-07 | E2–E4 | Rotina de limpeza de objetos órfãos do Storage, com dry-run e execução controlada (08 §5, T12), nos buckets `animal-photos` e `financial-attachments`; inclui comprovantes enviados e nunca vinculados a lançamento ou pendência (ver C-08). (LT-06) | Rotina operacional, prevista para a fase de integração. Órfãos nunca são servidos. | Média | Acúmulo de arquivos sem registro no bucket privado. | E7 | Pendente |
| A-08 | E1–E3 | Execução do CI, testes em ambiente piloto Cloud com dados sintéticos, backup/restauração coerente de banco e Storage, outros navegadores (T12). (LT-08) | Operações remotas exigem autorização própria (CLAUDE.md, 07 §3); planejadas para a E7. | Alta | Nada foi validado fora do stack local; o comportamento no Cloud não está comprovado. | E7 | Pendente |
| A-09 | E1 | Configuração do piloto: SMTP, rate limit de e-mail do Auth (hoje 20/h para testes) e ativação do *Custom Access Token Hook* no projeto Cloud (08 §3, item 4). (LT-10) | Depende do ambiente piloto (E7). | Alta | Sem o hook ativo no Cloud, a desativação de contas não bloqueia novos tokens. | E7 | Pendente |
| A-10 | E1–E4 | Testes de paginação das listas (inclusive lançamentos financeiros): a navegação e a volta automática de página (`useClampPage`, corrigida no ciclo 3 da E3 sem revisão do Codex) não têm teste automatizado. (LT-18) | Correção feita no último ciclo da E3; cobertura planejada junto com a revisão de interface. | Média | Regressão de navegação poderia passar despercebida. | E6 | Pendente |
| A-11 | Todas | Validação de usabilidade com pessoas reais e com uma ONG (07 §3). | Pode ocorrer depois do marco; não afirmar usabilidade comprovada. | Média | Usabilidade não comprovada. | Após a E7 (2027) | Pendente |

## 3. Classe B — Melhorias opcionais

| ID | Origem | Descrição | Justificativa do adiamento | Prioridade | Impacto no sistema | Etapa prevista | Situação |
|---|---|---|---|---|---|---|---|
| B-01 | E2 | Miniatura do animal na listagem e no cabeçalho do detalhe. (UI-01) | Observação da avaliação manual; sem reformulação visual antes da E6. | Baixa | Identificação visual mais lenta. | E6 | Pendente |
| B-02 | E2 | Indicadores de situação mais hierarquizados (cor/ícone), mantendo a separação de 06 §4. (UI-02) | Idem. | Baixa | Leitura menos imediata da situação. | E6 | Pendente |
| B-03 | E2 | Tradução de chaves e valores técnicos na auditoria (`fields`, `history_ids`…). (UI-03) | Idem. | Média | Auditoria pouco legível para o gestor. | E6 | Pendente |
| B-04 | E2 | Organização de cartões, grade e espaçamento. (UI-04) | Idem. | Baixa | Densidade visual. | E6 | Pendente |
| B-05 | E2 | Mensagens de confirmação mais visíveis (toast acessível com `aria-live`). (UI-05) | Idem. | Baixa | Confirmações pouco perceptíveis. | E6 | Pendente |
| B-06 | E2 | Aproveitamento do espaço em telas largas. (UI-06) | Idem. | Baixa | Layout estreito no desktop. | E6 | Pendente |
| B-07 | E3 | Apresentação de pendências obsoletas: hoje a central só informa a obsolescência quando o gestor tenta aprovar (`approval_stale`); indicar antes, comparando as versões esperadas com as atuais. | Comportamento seguro já garantido no backend; refinamento de interface. | Média | O gestor descobre a obsolescência só ao decidir. | E6 | Pendente |
| B-08 | E3 | Arquivar o animal poderia cancelar, de forma auditada, as pendências abertas; hoje elas permanecem e a decisão retorna `approval_stale`. (LT-17) | Não exigido pelos documentos; exigiria uma transição automática nova. | Baixa | Pendências de animais arquivados ficam abertas até rejeição ou cancelamento. | E7 ou 2027 | Pendente |
| B-09 | E2 | Chave de idempotência em `animal_create`. (LT-02) | Aceito no MVP no encerramento da E2. | Baixa | Reenvio após falha de rede pode duplicar o cadastro. | 2027 | Aceita |
| B-10 | E2 | Divisão de código do bundle (~800 kB em chunk único). (LT-07) | Avaliar junto com a PWA. | Baixa | Carregamento inicial maior. | E6 | Pendente |
| B-11 | E1 | Migrar os componentes escritos à mão para o CLI do shadcn/ui, ou manter. (LT-09) | Evitou acesso remoto e dependências na E1. | Baixa | Manutenção manual dos componentes. | E6 ou 2027 | Pendente |
| B-12 | E3 | Remover o nome antigo `TEAM_ADMIN_ALLOWED_ORIGINS`, mantido por compatibilidade. (LT-19) | Compatibilidade enquanto não há ambiente configurado. | Baixa | Duas variáveis para a mesma configuração. | E7 | Pendente |
| B-13 | E1–E2 | Alinhar a auditoria da E1 (`team_set_active` copia o motivo) ao padrão da E2 (referência ao histórico). (LT-03) | Diferença mantida provisoriamente no encerramento da E2. | Média | Motivo livre copiado na auditoria pode conter dados pessoais. | E7 | Pendente |
| B-14 | E2 | Decodificar e recodificar imagens no servidor, em vez de só rejeitá-las estruturalmente. | Exigiria biblioteca de imagem nova no Edge Runtime; rejeição estrutural aprovada. | Baixa | Perfis de cor diferentes de sRGB enviados diretamente à API são recusados. | 2027 | Pendente |
| B-15 | E4 | Anexar comprovante a lançamento já confirmado; hoje os comprovantes entram somente na criação (direta ou proposta). | Fluxo mínimo da E4; anexar depois exigiria nova operação auditada. | Baixa | Comprovante esquecido exige estorno e novo lançamento. | E7 ou 2027 | Proposta (E4) |
| B-16 | E4 | Mostrar tipo, valor e categoria do lançamento já na lista da central de pendências (hoje só no detalhe). | Refinamento de interface. | Baixa | O gestor abre o detalhe para ver o valor. | E6 | Proposta (E4) |
| B-17 | E2 | O proxy `animal-photos` (E2) interpreta o multipart antes de `animal_photo_check`, porque o identificador do animal vem no formulário, e confia no `Content-Length` para o limite do corpo. A função `financial-attachments` (E4) já autoriza antes e lê com limite rígido (apontamento do ciclo 1 do Codex na E4). | Problema preexistente da E2, fora do escopo da E4; alinhar com o mesmo padrão. | Média | Conta desativada com token ainda aceito pelo gateway pode fazer o servidor processar um corpo grande antes da recusa. | E6 ou E7 | Pendente |
| B-18 | E3 | Diálogos de operações críticas da E3 (óbito, adoção, publicação) mantêm a chave de intenção no componente (`useIntentKey`). Fechar o diálogo ou enviar outro conteúdo antes de retomar perde a chave de uma tentativa incerta. A E4 resolveu isso para os lançamentos com um registro de intenções por aba (`src/features/finance/intents.ts`). | Mesmo padrão apontado pelo Codex na E4 (ciclos 1–3); fora do escopo da E4. No backend, as pendências críticas incompatíveis já não coexistem (RN-14), o que limita o efeito. | Média | Reenvio após resposta perdida pode criar uma segunda proposta ou confirmação compatível. | E6 | Pendente |

## 4. Classe C — Limitações aceitas (transferíveis para 2027)

| ID | Origem | Descrição | Justificativa do adiamento | Prioridade | Impacto no sistema | Etapa prevista | Situação |
|---|---|---|---|---|---|---|---|
| C-01 | E2 | Validação estrutural de imagens: confere assinatura, tamanho, dimensões e segmentos permitidos, sem decodificar pixels. (LT-01) | Aprovada no encerramento da E2. | Média | Ver B-14; documentar no guia de operação. | E7 (documentar) | Aceita |
| C-02 | E1 | JWT já emitido permanece válido por até 15 min após a desativação; toda RPC e o proxy de fotos o recusam. (LT-04) | Comportamento do Supabase Auth; mitigado no backend. | Baixa | Nenhum acesso a dados de domínio nesse intervalo. | E7 (documentar) | Aceita |
| C-03 | E1 | Sem teste determinístico do login concorrente durante o lock da desativação; verificado por análise. (LT-05) | Difícil de reproduzir de forma determinística no stack local. | Baixa | Cobertura apenas por análise. | 2027 | Aceita |
| C-04 | E3 | Inferência contextual do adotante: voluntários participam da análise de interesses (RN-08) e podem deduzir quem adotou pelo contexto, embora as consultas não exponham nome, contato, vínculo nem origem da adoção. (LT-15) | Participação dos voluntários mantida pelo responsável no encerramento da E3. | Média | Risco residual de privacidade, mitigado pelo acesso restrito à equipe. | Reavaliar em 2027 | Aceita |
| C-05 | E3 | Token de concorrência da publicação é a versão do animal: qualquer edição do cadastro torna obsoletas as propostas de publicação pendentes. (LT-16) | Interpretação aprovada no encerramento da E3 (conservadora, RN-14). | Baixa | Reenvio de propostas após edições. | Reavaliar com uso real | Aceita |
| C-06 | E1 | Estado "convite pendente" derivado de `last_sign_in_at`; reexecutar o bootstrap reenvia o convite. | Simplicidade no MVP. | Baixa | Nenhum, além do reenvio. | 2027 | Aceita |
| C-07 | E4 | Validação de PDF sem interpretar o documento. Confere assinatura, estrutura mínima (`startxref` → tabela `xref` com `trailer`, ou fluxo `/Type /XRef` com `stream`/`endstream`; `/Root` apontando para um objeto `/Catalog` existente) e `%%EOF`. Recusa nomes de conteúdo ativo, anexos e cifragem no texto não comprimido, inclusive com escapes `#xx`. **Não** resolve `/Root` pela entrada efetiva da tabela/fluxo XRef (apontamento do ciclo 3 do Codex, não aplicado) e não inspeciona fluxos comprimidos (*object streams*). | Resolver pela entrada efetiva exige descompressão (FlateDecode) e leitura de *object streams*, isto é, um analisador de PDF. Isso ampliaria dependências e arriscaria recusar comprovantes legítimos, que costumam ser comprimidos. Mitigado pela entrega sempre como anexo, `nosniff`, CSP `sandbox` e acesso restrito a gestor e autor. | Média | Um arquivo com estrutura aparente, mas ilegível, ou com conteúdo ativo escondido em fluxo comprimido, pode chegar ao leitor de PDF de quem baixa. | Decisão do responsável (E4); E7 (documentar) | Proposta (E4) |
| C-08 | E4 | Comprovante enviado e não usado (formulário abandonado ou falha antes da confirmação) fica reservado ao autor e sem vínculo; nunca é servido a terceiros. | Envio antes da confirmação, como as fotos da E2. | Baixa | Ocupação de Storage até a limpeza de A-07. | E7 (com A-07) | Proposta (E4) |
| C-09 | E4 | Categoria inativada depois do envio de uma proposta impede a aprovação (`approval_stale`, a pendência fica aberta para rejeição ou cancelamento), como as demais precondições atuais (RN-11). | Revalidação na efetivação. | Baixa | O gestor precisa reativar a categoria ou rejeitar a proposta. | Reavaliar com uso real | Proposta (E4) |
| C-10 | E4 | Intenções de lançamento com resultado incerto ficam em memória na aba: sobrevivem ao fechamento do diálogo, a outros envios e à troca de rota, mas **recarregar a página as descarta**. Reenviar depois da recarga um lançamento cuja confirmação se perdeu pode duplicá-lo; a duplicidade é corrigível por estorno. | Não gravar no armazenamento do navegador conteúdos com dados de doadores (cache e sessões da PWA, CLAUDE.md). | Média | Duplicidade possível só no cenário resposta perdida + recarga + reenvio. | Reavaliar na E6 (PWA) | Proposta (E4) |

## 5. Registros para a consolidação da documentação (DOCX)

Fontes a consolidar ao final da edição, sem produzir os arquivos Word agora:

- **Visão, requisitos, regras, dados, arquitetura, interface, plano e instalação:** `docs/01` a `docs/08` (versão 0.3, com ajustes registrados em `REVISAO-v0.3.md`).
- **Diagnóstico do legado:** `docs/09`.
- **Relatórios de etapa** (funcionalidades, testes, revisões, decisões; seção didática a partir da E3): `docs/10` (E1), `docs/11` (E2), `docs/12` (E3), `docs/13` (E4) e seguintes.
- **Decisões do responsável:** `REVISAO-v0.3.md` (seções de encerramento por etapa).
- **Fluxo de colaboração e regras de trabalho:** `CLAUDE.md`, `AGENTS.md`.
- **Pendências, melhorias e limitações:** este documento.
- **Código e testes como evidência:** migrações em `supabase/migrations`, testes pgTAP em `supabase/tests`, integração e E2E em `tests/`.
