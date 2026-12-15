# Registro de consolidação — v0.3

**Data:** 03/12/2026 · **Marco:** 20/12/2026 (sujeito à confirmação da professora)  
**Base:** pacote v0.2 e parecer “Revisão Técnica e de Segurança — Documentação CampusPet-next (v0.2)”, 03/12/2026.

## Alterações pontuais

| Apontamento | Tratamento | Documentos |
|---|---|---|
| Disponibilidade em estados finais | Invariante no banco: indisponibilidade de adotados, falecidos e arquivados; despublicação e revalidação; sem reativação automática. | 04 §4.1, 07 T03/T04 |
| Autoria e confirmação | Autor original e gestor confirmador distintos; autorização de comprovantes próprios preservada. | 03 RN-15, 04 §3/5, 05, 07 T05/T06 |
| Versionamento de solicitação | Versão explícita, incremento e detecção de conflito antes de efetivar adoção. | 04 §3/4, 07 T05 |
| Faixa etária | Domínio fechado: juvenile, young, adult, senior, unknown; classificação manual no snapshot. | 02 RF-17, 04 §3/4, 06, 07 T04 |
| Idempotência | Escopo público fixo por instalação, UUID por intenção, janela 24 h, fingerprint protegido, resposta genérica; escopo autenticado por usuário e proteção durável dos efeitos críticos; rate limit independente. | 02 RF-07, 04 §4.1, 05, 06, 07 T05/T06 |
| Logo | Portal ativo é condição suficiente para marca pública do cabeçalho, independentemente da seção institucional. | 03 RN-17, 05 §6, 07 T09 |
| Bootstrap | Comando administrativo real e documentação verificados durante E1, sem inventar comando executável. | 08 §4 |
| Arquivos auxiliares | README e registro v0.2 já presentes no pacote original; histórico preservado; cabeçalhos e referências atuais sincronizados. | README, CLAUDE, docs, prompt |

## Ajustes em relação à sugestão do Gemini

- `juvenile` e `young` preservam as faixas Filhote e Jovem, sem terminologia exclusiva de cães; `unknown` evita inferir informações.
- O invariante de disponibilidade cobre inserções e atualizações, não apenas alterações de estado. As regras de saúde crítica e suspensão seguem RN-04/06/07.
- A retenção de 24 horas aplica-se ao formulário público, não aos efeitos financeiros ou à adoção efetivada. A resposta idempotente não contém dados pessoais nem identificador consultável. Rate limit não é mecanismo de deduplicação.
- O bootstrap permanece pendência técnica de E1, não é comando já implementado.

## Decisão do responsável — credenciais de ambientes não produtivos (03/12/2026)

**Contradição:** 07 §3 proibia "credenciais reais" durante o desenvolvimento, enquanto 08 §3 exige autenticação da CLI e SMTP para o piloto Cloud de E7. Identificada na revisão independente do Codex sobre `CLAUDE.md`/`AGENTS.md`.

**Decisão:** autorizado o uso de credenciais válidas e exclusivas para desenvolvimento, testes e piloto Supabase Cloud, desde que: (1) os ambientes sejam isolados da produção; (2) sejam usados exclusivamente dados sintéticos; (3) as credenciais sejam armazenadas de forma segura, nunca versionadas ou expostas; (4) operações remotas continuem condicionadas à autorização explícita do responsável pelo projeto.

**Aplicação:** 07 §3, 08 §1 e `CLAUDE.md`. A exigência de armazenamento seguro se aplica aos segredos (CLI, banco, SMTP, HMAC, chaves administrativas); URL do projeto e chave publicável são configuração do cliente (08 §2). Na mesma data, o responsável aprovou o fluxo de colaboração Claude Code × Codex (`CLAUDE.md`, `AGENTS.md`), ciente de que o último ajuste não passou por nova revisão do Codex, e autorizou o início de E0.

## Encerramento da E0 (04/12/2026)

Aprovados pelo responsável, após avaliação do diagnóstico (doc 09): stack de 09 §6 com npm; reconstrução sem cópia de código dos legados; Supabase CLI como dependência de desenvolvimento local e dependências da E1, com versões estáveis e Node.js LTS; diretrizes de 04 §4.1 (serialização por animal, lock dedicado do último gestor, triggers defensivos, idempotência, rate limit persistente, limpeza do cache do TanStack Query); Vitest, pgTAP seletivo e Playwright. Problemas de segurança dos legados tratados separadamente. E0 encerrada com a última correção sem nova revisão do Codex; E1 autorizada. Registro em 04 §4.1, 05 §1, 07 §5 e 09 §9.

## Encerramento da E1 (04/12/2026)

Aprovado pelo responsável, após o relatório 10 e parecer independente do Gemini: (1) encerramento da E1, ciente de que as correções c' e d' não passaram por novo ciclo do Codex; (2) atualização de 05 §3 para a arquitetura implementada — convite por função server-side, desativação/reativação por RPC e *Custom Access Token Hook* com corte de sessões; (3) interpretações técnicas: edição atômica de nome e papel e exigência de primeiro acesso concluído pelo gestor substituto (RN-02); (4) commit local da E1, sem push. Ativação do hook incluída no checklist Cloud (08 §3, item 4) de E7. E2 autorizada, com os cuidados: corte de sessão e conta ativa também no Storage e em novas superfícies; sem URL assinada para acesso privado que exija revogação imediata; URLs de 300 s para fotos públicas na etapa correspondente; validação de arquivos no servidor; integridade de estados, histórico de saúde, autoria e correções auditadas; regressão da E1.

## Encerramento da E2 (04/12/2026)

Aprovado pelo responsável, após o relatório 11 e pareceres independentes do ChatGPT e do Gemini: (1) manter a validação estrutural de imagens, com limitações documentadas; (2) fuso provisório `America/Sao_Paulo` até a E5; (3) funcionalidades adiadas mantidas nas etapas correspondentes; (4) ausência de chave de idempotência em `animal_create` aceita no MVP, com o risco de duplicidade registrado como melhoria futura; (5) confirmados o comportamento de animais arquivados, o domínio de espécies e as permissões de correção do histórico de saúde; (6) confirmada a remoção do perfil ICC no cliente, inclusive sem necessidade de redimensionamento; (7) diferença entre a auditoria da E1 (motivo copiado) e da E2 (referência ao histórico) mantida provisoriamente, com revisão na E7 atenta à exposição de dados pessoais. E2 encerrada, ciente de que as correções do ciclo 3 não passaram por nova revisão do Codex; commit local autorizado, sem push. E3 autorizada, com os cuidados: atomicidade, idempotência, concorrência e autoria original nas operações críticas; pendências incompatíveis impedidas; arquivamento bloqueado com adoção ativa; suspensão preventiva preservada após cancelamento/rejeição de óbito até revisão do gestor; permissões sobre dados pessoais de interessados e adotantes; central de aprovações reutilizável pelo módulo financeiro; Storage privado preservado (URLs de 300 s só no portal); avaliar padronizar `APP_ALLOWED_ORIGINS`; regressão E1/E2. Melhorias de interface e limitações acumuladas registradas em `docs/registro-continuidade.md`.

## Encerramento da E3 (04/12/2026)

Aprovado pelo responsável, após o relatório 12 e pareceres independentes do ChatGPT e do Gemini: (1) interpretações técnicas dos itens 1 a 10 da §5 do relatório 12; (2) adiamento confirmado da retificação excepcional de óbito (RN-06) e do retorno/correção de adoção (RN-09), mantidos como prioritários para avaliação na E7 ou em versão posterior; (3) participação dos voluntários na análise de interesses mantida (RN-08), com a inferência contextual sobre adotantes documentada como limitação; (4) encerramento da E3, ciente de que as correções do ciclo 3 não passaram por nova revisão do Codex; (5) commit local autorizado após conferência de arquivos e segredos, sem push. Pendências de E1–E3 consolidadas em `docs/registro-continuidade.md` (classes A, B e C), sem considerar nenhuma resolvida sem implementação e validação. E4 autorizada, com os cuidados: reutilizar a central de pendências e a idempotência da E3; mesma função de efetivação para comando direto e aprovação; autoria original e gestor confirmador distintos; representação monetária exata; pendências e doações materiais fora do saldo; sem saldo inicial, contas múltiplas ou integração de pagamentos; datas de efeito validadas na submissão e na confirmação no fuso institucional; estorno integral único por lançamento confirmado, preservando o original e as regras de datas; comprovantes em Storage privado com proxy autenticado e revalidação de sessão; tipos e limites validados no servidor, PDFs servidos como anexo; comprovantes restritos ao gestor e ao autor original; compatibilidade das pendências financeiras com as regras de concorrência e estados dos animais, sem restrições de negócio não previstas; testes de concorrência, duplicidade, estornos, permissões, precisão monetária e regressão.

## Encerramento da E4 (05/12/2026)

Aprovado pelo responsável, após o relatório 13: (1) validação estrutural mínima de PDFs aceita, mantidas as mitigações atuais e documentados os riscos residuais (C-07); (2) correção do ciclo 3 sobre o compartilhamento de envios de comprovantes em andamento aceita, ciente de que não recebeu nova revisão do Codex; (3) intenções financeiras mantidas em memória, sem persistir informações pessoais no armazenamento do navegador, com a possibilidade de duplicidade após recarga registrada como limitação a revisar (C-10); (4) B-17 e B-18 programados para a E6, antes de qualquer implantação externa; (5) todas as pendências acumuladas preservadas no registro de continuidade; (6) encerramento da E4 e commit local autorizados, sem push. E5 autorizada, com os cuidados: configuração institucional (nome, logotipo, contatos, cores, fuso e habilitação independente das seções públicas); fuso institucional configurável no lugar do provisório; visibilidade aplicada no backend; somente projeções públicas autorizadas, sem prontuários, observações internas ou dados de adotantes, doadores e voluntários; URLs assinadas de 300 s emitidas só após validar a elegibilidade atual, documentando que URLs já emitidas valem até expirar; buckets privados e chaves administrativas isolados; logotipo indisponível anonimamente com o portal desativado; formulário público com validação no servidor, honeypot, rate limit persistente que conta tentativas inválidas sem depender só de identificadores do cliente, e idempotência de 24 h sem dados pessoais na resposta; ativação independente de formulário e WhatsApp; transparência só com dados agregados e autorizados; testes de privacidade, elegibilidade, configurações, acesso anônimo, antiabuso e regressão. Ao final, aplicação local com dados sintéticos de demonstração para avaliar E3–E5. E6 não autorizada.

## Aparência do portal — B-23 (06/12/2026)

Implementação autorizada pelo responsável após a Fase A (modelo Clássico). Mudança de escopo proposta como B-23 no registro de continuidade (07 §7; a entrada está na branch `docs/registro-c13`, ainda não integrada a esta): só o gestor escolhe modelo, frase de abertura, capa e enquadramento, com prévia antes de publicar. Fora do escopo: editor livre, envio de capas próprias, reorganização de seções e tema escuro.

Decisões do responsável (06/12/2026), para a validação local: tabela própria para a aparência, frase de até 60 caracteres e preparo da capa com o portal desligado aprovados; correções do terceiro ciclo do Codex aceitas **sem nova revisão independente**. Numeração: proposta como B-21 e renumerada para B-23, porque B-21 e B-22 já identificam outras correções em `fix/validacao-imagens-servidor`. A exposição do identificador interno do animal no caminho dos links de fotos públicas fica registrada como C-14, para avaliação na E7.

Configurações em duas abas (06/12/2026, pedido do responsável, sem mudança no banco, nas permissões ou nas regras de publicação): "Configurações gerais" e "Modelo e capa", cada uma com o próprio botão de salvar, barra de alterações não salvas, marca de pendência por aba, confirmação ao desligar o portal e mensagens específicas após a confirmação do servidor. Codex: três ciclos. O responsável aceitou as correções do terceiro ciclo e o ajuste das abas no celular **sem nova revisão independente**. A bateria completa no Supabase isolado (pgTAP, integração e E2E) foi executada antes desse último ajuste visual; depois dele, foram repetidos os testes unitários e os E2E das abas e da aparência.

| Ponto | Tratamento | Documentos |
|---|---|---|
| Limite da personalização | Opções predefinidas na aparência do portal; estrutura, tipografia, componentes e ordem das seções continuam padronizados. | 01 §6.7/§10, 06 §4/§6 |
| Requisito | RF-16 inclui a aparência do portal e os critérios de portal desligado e capa válida. | 02 RF-16 |
| Regras | Aparência não ativa portal nem seção; capa ligada à versão da publicação; capa padrão quando a foto deixa de ser pública; nova escolha após nova publicação; auditoria sem a frase. | 03 RN-18 |
| Dados | Tabela de uma linha `portal_appearance`, com versão própria; capa efetiva calculada na leitura. | 04 §3 |
| Arquivos | Capa pelo mesmo endpoint de fotos públicas, sem caminho vindo do cliente, URL de 300 s revalidada. | 05 §6 |

## Situação e próximos passos

Mantidos os 18 RF, 11 RNF, 18 RN, 13 grupos de testes, as cinco decisões de produto confirmadas, as exceções adiáveis e o prazo de 20/12. Não se amplia o escopo. README e registro anterior preservados; revisão ampla encerrada. E0 pode iniciar: inventário somente leitura dos legados, escolha da stack, avaliação de dependências/licenças e relatório para aprovação. Não iniciar E1 sem validação de E0. A documentação não comprova implementação, testes, segurança em produção, direitos de licenciamento ou instalação executada. A publicação MIT depende de autorização e revisão; validar com dados sintéticos e manter uso restrito se testes mínimos falharem.
