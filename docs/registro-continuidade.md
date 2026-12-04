# Registro de continuidade do projeto

Documento vivo, atualizado ao fim de cada etapa. Reúne o que precisa chegar aos futuros integrantes e à consolidação final da documentação de Engenharia de Software (arquivos DOCX editáveis, ainda não produzidos). Não substitui os documentos 01–08 nem os relatórios de etapa; aponta para eles.

Última atualização: 04/12/2026 (encerramento da E2 e início da E3).

## 1. Melhorias de interface para avaliação na E6/E7

Observadas pelo responsável na exploração manual da E2 (04/12/2026). Não fazem parte do escopo atual; não promover reformulação visual ampla antes da E6.

| # | Observação | Onde | Ideia inicial (a validar) |
|---|---|---|---|
| UI-01 | Falta miniatura do animal na listagem e no cabeçalho do detalhe. | `AnimalListPage`, `AnimalDetailPage` | Usar a foto interna mais recente pelo proxy autenticado, com carregamento preguiçoso. |
| UI-02 | Indicadores de situação (situação, acolhimento, saúde, disponibilidade, arquivado) pouco hierarquizados. | Listagem e detalhe | Agrupar e diferenciar por cor/ícone, mantendo a separação exigida por 06 §4 e o contraste acessível. |
| UI-03 | Campos técnicos da auditoria aparecem com nomes internos (`fields`, `history_ids`, `care_mode`…). | `AuditPage` | Tradutor de chaves e valores para rótulos em português; ocultar identificadores técnicos atrás de "detalhes". |
| UI-04 | Organização dos cartões (informações densas, alinhamentos). | Listagem, saúde, histórico, auditoria | Revisar grade, espaçamento e hierarquia tipográfica. |
| UI-05 | Mensagens de confirmação pouco visíveis ou persistentes. | Ações de cadastro, edição, correção, arquivamento | Avaliar notificações temporárias (toast) acessíveis, com `aria-live`. |
| UI-06 | Aproveitamento do espaço em telas largas. | Layout geral | Revisar largura máxima e colunas no desktop, sem prejudicar o móvel. |

## 2. Limitações técnicas acumuladas (avaliação na E7)

| # | Limitação | Origem | Situação |
|---|---|---|---|
| LT-01 | Validação de imagens estrutural: confere assinatura, tamanho, dimensões e o contêiner inteiro com lista de permissão de segmentos, mas não decodifica os pixels nem recodifica. Imagens com perfil de cor diferente do sRGB enviadas diretamente à API são recusadas. | E2 (relatório 11 §4/§5) | Aceita pelo responsável; documentar no guia de operação. |
| LT-02 | `animal_create` sem chave de idempotência: reenvio após falha de rede pode duplicar o cadastro. | E2 | Aceita no MVP; melhoria futura. |
| LT-03 | Auditoria da E1 (`team_set_active`) copia o motivo livre; as operações da E2 referenciam o histórico. | E2 | Revisar na E7 com atenção à exposição de dados pessoais. |
| LT-04 | JWT já emitido continua criptograficamente válido por até 15 min após a desativação; toda RPC e o proxy de fotos o recusam. | E1 | Comportamento esperado; registrar no guia. |
| LT-05 | Sem teste determinístico do login concorrente durante o lock da desativação. | E1 | Verificado por análise. |
| LT-06 | Limpeza de objetos órfãos do Storage não automatizada (08 §5). | E2 | Rotina a definir; órfãos nunca são servidos. |
| LT-07 | Bundle único de ~790 kB, sem divisão de código. | E2 | Avaliar com a PWA. |
| LT-08 | Testes só em Chromium e no stack local; CI não executado; nada testado em Cloud. | E1–E2 | E7. |
| LT-09 | Componentes no padrão shadcn/ui escritos à mão, sem o CLI. | E1 | Manter ou migrar na E6. |
| LT-10 | Rate limit de e-mail do Auth local elevado para 20/h para os testes. | E1 | Definir para o piloto na E7. |
| LT-11 | Fuso institucional fixo `America/Sao_Paulo` até a configuração da E5. | E2 | Confirmado até a E5. |
| LT-12 | Layout móvel das telas novas sem E2E nem verificação manual de acessibilidade. | E2 | E6. |

## 3. Registros para a consolidação da documentação (DOCX)

Fontes a consolidar ao final da edição, sem produzir os arquivos Word agora:

- **Visão, requisitos, regras, dados, arquitetura, interface, plano e instalação:** `docs/01` a `docs/08` (versão 0.3, com ajustes registrados em `REVISAO-v0.3.md`).
- **Diagnóstico do legado:** `docs/09`.
- **Relatórios de etapa** (funcionalidades, testes, revisões, decisões): `docs/10` (E1), `docs/11` (E2), `docs/12` (E3) e seguintes.
- **Decisões do responsável:** `REVISAO-v0.3.md` (seções de encerramento por etapa).
- **Fluxo de colaboração e regras de trabalho:** `CLAUDE.md`, `AGENTS.md`.
- **Pendências e melhorias:** este documento.
- **Código e testes como evidência:** migrações em `supabase/migrations`, testes pgTAP em `supabase/tests`, integração e E2E em `tests/`.
