# Plano de Implementação e Validação

**Projeto:** CampusPet-next · **Versão:** 0.3 — consolidada após segunda revisão documental  
**Data:** 03/12/2026 · **Marco de entrega:** 20/12/2026

## 1. Estratégia

Construir nova versão web/PWA em repositório privado `CampusPet-next`, reaproveitando seletivamente os repositórios irmãos `CampusPet` e `CampusPet-mobile` (somente leitura). A implementação será conduzida pelo Claude Code a partir dos oito documentos. O marco de entrega é um MVP demonstrável, não garantia de todos os requisitos implementados nem autorização para uso de dados reais ou publicação. Não ampliar escopo para app nativo, offline, estoque, Smart Tags, campanhas, ocorrências, notificações de negócio ou follow-up.

## 2. Pré-condição: revisão e auditoria do legado

1. Revisar em conjunto os documentos 01–08; resolver inconsistências e decisões pendentes, registrar mudanças com versão e responsável. O documento 01 fixa escopo, 02 comportamento/aceite, 03 regras, 04 modelo, 05 arquitetura, 06 interface, 07 execução e 08 instalação/operação. Contradições não devem ser resolvidas silenciosamente pelo agente.
2. Inspecionar `../CampusPet` e `../CampusPet-mobile` sem modificar arquivos, commits, branches, ambientes ou bancos. Levantar stack, dependências, telas, serviços Firebase, modelos, testes, licenças, possíveis segredos e componentes reutilizáveis. Não acessar projetos de produção nem exibir segredos encontrados.
3. Produzir relatório breve: caminho do arquivo, finalidade, decisão (reutilizar/adaptar/descartar), justificativa, impacto e licença/titularidade. Não copiar módulos inteiros automaticamente. Se os projetos não estiverem acessíveis ao Claude, solicitar acesso de leitura local.
4. Registrar ADR de stack e autorização de reaproveitamento. Antes de E1, confirmar materialização dos invariantes, autoria, versões, age_group e idempotência de 04 §4.1; não reabrir decisões consolidadas sem justificativa. Verificar documentação interna e titularidade com UERN/colaboradores antes de publicar licença MIT. Se houver credenciais antigas expostas, revogar/rotacionar com autorização e não replicá-las.

## 3. Etapas incrementais

Estimativas por janela de calendário são metas indicativas; ajustar após inspeção. Cada etapa termina em teste/commit pequeno no novo repositório. Durante o desenvolvimento, não usar credenciais nem dados de produção e não aplicar migrations em produção. São permitidas credenciais válidas e exclusivas de ambientes de desenvolvimento, teste e piloto Supabase Cloud, desde que esses ambientes sejam isolados da produção, usem somente dados sintéticos e as credenciais secretas fiquem armazenadas com segurança, nunca versionadas ou expostas (URL e chave publicável são configuração do cliente); operações remotas continuam condicionadas à autorização explícita do responsável pelo projeto (ver 08 §1 e §3).

| Etapa | Janela-alvo | Entregáveis | Dependências / RF |
|---|---|---|---|
| E0 — Revisão documental e diagnóstico | 03–05/12 | Documentos v0.3 revisados + guia 08, relatório legado, stack aprovada, backlog de decisões e registro de cortes se houver | Todas |
| E1 — Fundação e identidade | 05–07/12 | Scaffold, Supabase local, migrations iniciais, perfil/conta ativa, Auth, bootstrap gestor, layout, CI e testes de autorização | E0; RF-01/02, RNF-01/02/09/10 |
| E2 — Domínio animal e saúde | 07–10/12 | Cadastro, lista, filtros, fotos privadas, eventos e histórico, estados, auditoria-base | E1; RF-03/04/05/13 |
| E3 — Aprovações e adoções | 10–12/12 | Central, funções transacionais, snapshot público, solicitação, efetivação, óbito, testes de concorrência | E2; RF-05/06/07/08/12/13 |
| E4 — Finanças | 12–13/12 | Categorias, doações monetárias/materiais, despesas gerais/por animal, aprovação, estorno e consultas oficiais | E3; RF-09/10/11/12/13 |
| E5 — Portal e personalização | 13–15/12 | Configurações, identidade, vitrine, mídia autorizada, formulário protegido, WhatsApp, transparência | E3/E4; RF-06/07/16/17/18 |
| E6 — Indicadores, relatórios e PWA | 15–17/12 | Dashboard, CSV seguro, responsividade, manifest/cache seguro, instalação em ambiente compatível | E2–E5; RF-14/15, RNF-05/06 |
| E7 — Integração, correções e entrega | 17–20/12 | Ambiente piloto com dados sintéticos, testes negativos, guia validado, evidências, release privada/tag opcional | E1–E6; todos |

A fundação de auditoria, regras e permissões começa em E1/E2, não após os módulos. A estrutura do portal é necessária em E3 para testar elegibilidade mesmo que a UI pública seja finalizada em E5. Reservar 17–19/12 para testes técnicos e correções, 20/12 para entrega. Marco sujeito à confirmação da professora. Avaliação de usabilidade e validação com ONG real podem ocorrer posteriormente.

## 4. Prioridade em caso de atraso

Os 18 RF são objetivos do MVP, não uma obrigação de declarar tudo pronto. Se o prazo não permitir todos, apresentar uma entrega vertical consistente: autenticação e permissões → cadastro e saúde → publicação/adoção → doação/despesa confirmada → portal. Não abrir acesso indevido para compensar atraso. Priorizar backend e segurança, fluxo completo e evidências. Cortes possíveis com registro de impacto: refinamento visual, gráficos complexos, filtros adicionais, exportação/relatórios mais abrangentes, customizações secundárias e correção excepcional de óbito/retorno de adoção (RN-06/09; opção confirmada de adiamento se risco ao prazo), sem representar RF incompleto como atendido. Se não houver antispam ou proteção de mídia e RLS testados, manter portal/formulário desativados em uso real. Se não houver SMTP funcional, registrar RF-01/02 parcial e demonstrar apenas ambiente local autorizado. Não habilitar operação financeira/adoção sem transação e auditoria.

Decisões confirmadas: sem saldo inicial; URLs públicas de 300 segundos; formulário com validação, honeypot e rate limit SQL, sem CAPTCHA externo obrigatório; entrega privada em 20/12, publicação MIT e guia self-hosted completo após revisão. Não reduzir testes de autorização, transações, privacidade ou integridade para compensar atraso. Se validação com pessoas reais não ocorrer, registrar como continuidade e não afirmar usabilidade comprovada.

## 5. Matriz de testes de aceite

| ID | Rastreabilidade | Cenário e resultado esperado |
|---|---|---|
| T01 | RF-01/02; RNF-01/02 | login válido, inválido, convite, recuperação, logout e expiração; perfil desativado com token existente não acessa dados; tentar promover voluntário falha. Testar Realtime desativado e bloqueio de download autenticado com JWT de conta desativada; duas desativações concorrentes preservam ao menos um gestor ativo. |
| T02 | RF-03/04; RN-03/05 | cadastro mínimo sem inventar idade, edição interna, foto inválida rejeitada, todos tipos de saúde, peso negativo rejeitado, revisão auditada. Rejeitar revisão sem reason ou motivo vazio, sucessores concorrentes, revisão de registro de terceiro por voluntário; tratamento exige início. |
| T03 | RF-05/06; RN-04/06/07 | estado grave suspende vitrine; óbito pendente não confirma óbito; rejeição não republica; arquivar/retificar (quando implementado) preserva história. Impedir pendências incompatíveis (óbito/adoção), preservar suspensão em cancelamento/rejeição e bloquear arquivamento com adoção ativa; gestor remove suspensão sem republicar. Verificar que INSERT/UPDATE de animal adotado, falecido ou arquivado nunca conserva disponibilidade verdadeira (inclusive edição direta por papel administrativo de teste). |
| T04 | RF-06/17 | snapshot público não muda após edição interna; campos privados não retornam; perfil e emissão de novas URLs indisponíveis após retirada ou seção desligada. Verificar invariante de disponibilidade e trigger que despublica ao adotar, falecer, arquivar ou tornar crítico; testar domínio fechado de age_group, filtro consistente e rejeição de valor inválido; nenhum novo link após retirada; URL anterior expira em 300 s. |
| T05 | RF-07/08 | formulário sem conta, dados mínimos, spam/entrada direta bloqueados; interesse aprovado não é adoção; adoção externa e por solicitação; duas adoções concorrentes só uma efetiva. Repetir request_key com payload igual e diferente em formulário e adoção direta; não duplicar; testar reenvio público dentro de 24 h com troca de rede, concorrência, expiração/limpeza, resposta sem PII e ausência de consulta por chave; confirmar proteção persistente contra abuso. Alterar versão da solicitação após submissão de efetivação e exigir conflito sem efeito; verificar autoria original e confirmador distintos na adoção. |
| T06 | RF-09/10/11 | categoria inativa bloqueia novo uso; doação material e pendência fora do saldo; despesa geral e por animal; estorno único com motivo e data correta. Testar retry idempotente de doação, despesa e estorno direto, datas futuras e estorno anterior ao original, limite de fuso e doação material estornada fora de total vigente; saldo inicial ausente. Preservar autor voluntário após aprovação, gestor confirmador distinto e acesso autorizado ao próprio comprovante; negar comprovantes de terceiros; repetir operação financeira após janela pública de 24 h sem duplicar. |
| T07 | RF-12/13; RN-13/14/15 | voluntário só lê próprias propostas; aprovação/rejeição/cancelamento; conflito de versão; dupla decisão; falha de auditoria reverte efeito; gestor não altera auditoria. Testar submissões críticas concorrentes incompatíveis e cancelamento de óbito sem desbloqueio; DML direto de domínio proibido. |
| T08 | RF-14/15/18 | exemplo RN-12 (350 em novembro, 150 em dezembro, 500 acumulado); recorte e CSV coincidentes; célula com fórmula neutralizada; voluntário não lê totais; público só agregados |
| T09 | RF-16/17/18 | personalização persistida, contraste, flags e dependências; portal desligado não bloqueia login; chamadas diretas públicas negadas. Validar separação WhatsApp de adoção/contatos gerais; logo no cabeçalho com portal ativo e seção institucional desativada; impedir novo acesso público ao logo com portal desativado. |
| T10 | RNF-01/04 | matriz de testes anon/voluntário/gestor/desativado para REST/RPC/Storage e outros endpoints habilitados; verificar vazamento de campos e arquivos, grants e RLS. Testar projeções de adoção sem PII do adotante para voluntário, custos exclusivos do gestor, anonimização autorizada sem duplicar PII em auditoria/idempotência, tentativa não autorizada recusada. |
| T11 | RNF-05/06 | telas desktop/mobile, teclado, zoom, instalação PWA, atualização, offline sem dados e logout/troca de conta sem cache privado. Testar manifest fora do precache, cabeçalho de revalidação e identidade atualizada na resposta de rede, sem exigir mudança imediata do ícone instalado. |
| T12 | RNF-07/08/09/10 | migrações do zero, seed sintético, build, erros de rede, medir listas/relatórios em volume documentado, backup/restauração em ambiente piloto. Testar limpeza de órfãos em dry-run e execução controlada sem remover arquivos referenciados; validar backup/restauração coerente de banco e Storage. |
| T13 | RNF-11 | revisão de histórico/segredos, licenças de dependências e titularidade, sem PII em exemplos; publicação só após autorização |

Executar testes unitários (validações/cálculos), SQL/integração (constraints, RLS, transações), E2E (fluxos por perfil) e inspeção manual (instalação PWA, acessibilidade, configuração). Para testes negativos, chamar API com token real de cada papel e tentar acesso por identificador conhecido; não usar exclusivamente role administrativa, que pode bypassar RLS. Guardar resultados e versões de ambiente no relatório de entrega, não screenshots com dados reais.

**Ferramentas de teste (decisão E0, 04/12/2026):** Vitest para testes unitários e de integração (inclusive chamadas REST/RPC com token real de cada papel), pgTAP seletivamente para invariantes e segurança do banco e Playwright para os fluxos E2E essenciais, sem duplicar desnecessariamente o mesmo cenário em camadas diferentes.

## 6. Definition of Done por etapa

- Requisito e critérios de aceite vinculados, mudanças justificadas, sem expansão não autorizada.
- Migrações versionadas, reproduzíveis localmente, políticas/grants testados; sem reset remoto, credenciais no cliente ou segredos no Git.
- Funcionalidade passa por teste positivo e negativo conforme atores; falhas tratadas sem efeitos parciais. Build, lint e verificação de tipos passam no ambiente documentado.
- Interface responsiva e estado vazio/erro/carregamento; documentação e configuração de implantação atualizadas.
- Commit pequeno e verificável no novo repositório; nenhuma alteração nos legados.
- Seção "Andamento do projeto" do `README.md` atualizada a cada entrega e quando as mudanças entram na `main`, com data e situação de cada etapa. É o único resumo de andamento; não se cria outro arquivo para isso.

## 7. Instruções para execução pelo Claude Code

Antes de escrever código, ler os documentos 01–08 e `.claude/CLAUDE.md`; confirmar pasta de trabalho e estado Git; auditar legado. Elaborar plano da etapa e dependências. Implementar uma etapa de cada vez; executar testes; apresentar arquivos alterados, comandos executados, resultado real, limitações e próxima etapa. Se identificar contradição, propor correção documental; não escolher silenciosamente entre regras incompatíveis. Não instalar dependências desnecessárias, não executar comandos destrutivos ou acessar infraestrutura externa sem autorização, não publicar nem alterar visibilidade de repositórios. Não escrever código para funcionalidades adiadas. Usar tipos do banco, validações server-side e padrão de autorização centralizado; não transformar esta documentação em pseudocódigo literal sem verificar viabilidade.

## 8. Entrega de 20/12

| Evidência | Condição |
|---|---|
| Documentação | 8 documentos revisados + README e CLAUDE.md coerentes |
| Código | branch principal ou de entrega no novo repositório, com lockfile e migrações |
| Demonstração | dados fictícios, gestor/voluntário, animal/saúde, aprovação, adoção, financeiro, portal e PWA conforme implementado |
| Testes | matriz T01–T13 com passou/falhou/não executado, ambiente e evidência; lacunas identificadas |
| Implantação | instruções realmente executadas em instalação limpa, ambiente piloto HTTPS; self-hosted declarado não testado se for o caso |
| Limitações | lista de RF parciais, riscos, tarefas futuras e decisões ainda pendentes |

Release pública MIT depende de autorização, revisão de segurança e titularidade, revisão de dados e segredos, licença e validação de implantação. Não é condição automática da entrega acadêmica. Se a etapa de teste não for concluída, manter uso restrito a demonstração e dados sintéticos.
