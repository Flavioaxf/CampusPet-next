# Regras de Negócio

**Projeto:** CampusPet (nome provisório)  
**Versão:** 0.3 — consolidada após segunda revisão documental  
**Data:** 03/12/2026  
**Marco de entrega:** 20/12/2026  
**Documentos de referência:** [01-visao-e-escopo.md](01-visao-e-escopo.md) e [02-requisitos.md](02-requisitos.md)

## 1. Propósito e abrangência

Este documento estabelece as regras operacionais e os invariantes que devem ser respeitados no MVP. Complementa os requisitos funcionais (RF) e não funcionais (RNF), sem definir tabelas, endpoints, frameworks ou telas. Os identificadores RN desta versão são novos. A abordagem de permissões fixas, auditoria e aprovação seletiva foi acordada na discussão do produto; os detalhamentos abaixo consolidam as decisões v0.3 e propostas técnicas restantes, não fatos sobre a implementação anterior.

O CampusPet atende uma instituição por instalação. O painel e o portal público pertencem à mesma aplicação web responsiva e instalável (PWA). Não existe cadastro central de instituições. A operação depende de internet. As regras devem ser garantidas no backend, independentemente das ações disponibilizadas na interface.

## 2. Acesso e equipe

### RN-01 — Identidade e autorização

**Referências:** RF-01, RF-02; RNF-01, RNF-02.

- Cada integrante utiliza uma conta individual; não se compartilham credenciais.
- Os perfis internos são Gestor e Voluntário; Público é o visitante não autenticado, não um perfil com conta obrigatória.
- Permissões são fixas por perfil, com privilégio mínimo e negação por padrão. Não haverá editor de permissões individuais no MVP.
- O perfil efetivo e a situação da conta devem ser verificados em todas as operações protegidas, inclusive acesso direto aos dados e arquivos.
- O primeiro gestor é criado por procedimento seguro de implantação; credenciais administrativas não integram o cliente.
- Um voluntário não pode alterar seu perfil, habilitar outras contas ou executar ações exclusivas do gestor.

### RN-02 — Ciclo de vida dos integrantes

**Referências:** RF-01, RF-02, RF-13.

O gestor cadastra ou convida voluntários e pode atualizar e desativar seus acessos. A desativação deve bloquear novas operações protegidas, inclusive com sessão anteriormente aberta, e preservar a autoria dos registros. Não se permite eliminar o último acesso administrativo ativo por uma operação ordinária. Uma conta desativada não perde o histórico de ações; eventual reativação é exclusiva do gestor e deve ser auditada. O método de convite, recuperação, revogação de sessões e recuperação do acesso administrativo será detalhado na arquitetura.

### 2.1 Matriz de permissões proposta

D = executar diretamente; A = submeter para aprovação; C = consultar; — = não autorizado. A autorização de leitura é limitada aos dados necessários à atividade; não implica acesso a todos os campos ou arquivos da entidade. A autorização do gestor também não inclui alteração arbitrária de auditoria ou exclusão de histórico.

| Operação | Gestor | Voluntário | Público |
|---|---|---|---|
| Autenticar-se e recuperar senha própria | D | D | — |
| Gerenciar equipe e configurações | D | — | — |
| Cadastrar, consultar e editar dados internos de animais | D | D | — |
| Adicionar fotografias internas | D | D | — |
| Registrar e consultar eventos de saúde | D | D | — |
| Corrigir registro de saúde | D | D, próprios registros | — |
| Alterar acolhimento ordinário e localização descritiva | D | D | — |
| Confirmar óbito | D | A | — |
| Arquivar, restaurar ou corrigir excepcionalmente estado final | D | — | — |
| Definir disponibilidade e publicar/alterar/retirar dados públicos | D | A | — |
| Consultar animais autorizados na vitrine | C | C | C |
| Enviar interesse pelo formulário habilitado | D | D | D |
| Consultar e analisar solicitações de adoção | D | D, `contact_name`, `email`, `phone`, `message` necessários à análise | — |
| Consultar adoções efetivadas | C, completo | C, operacional, sem `adopter_name`/`adopter_contact` | — |
| Confirmar adoção | D | A | — |
| Remover suspensão preventiva | D | — | — |
| Anonimizar PII de registros encerrados (procedimento autorizado) | D | — | — |
| Registrar doação ou despesa | D | A | — |
| Consultar lançamentos e comprovantes | C | C, próprias submissões e seus resultados | — |
| Gerenciar categorias financeiras, estornar ou cancelar | D | — | — |
| Decidir pendências | D | — | — |
| Consultar pendências e decisões | C, todas | C, próprias | — |
| Consultar auditoria geral | C | — | — |
| Consultar dashboard | C, completo | C, operacional e próprias pendências | — |
| Consultar e exportar relatórios internos | D | — | — |
| Consultar transparência e informações autorizadas | C | C | C |

A consulta e análise de solicitações por voluntários usa os campos mínimos já existentes em `adoption_requests`, sem tabela paralela, nunca exposição pública. Na consulta de adoções efetivadas, a projeção operacional omite nome e contato do adotante. Custos vinculados a animais são exclusivos do gestor; voluntário consulta apenas próprias submissões e resultados autorizados. Dados pessoais adicionais do adotante e comprovantes de terceiros ficam restritos ao gestor, salvo autorização operacional expressamente definida em revisão futura. O envio de formulário por integrantes segue as mesmas restrições públicas quando utilizado como visitante. Não haverá permissão customizável por usuário nem mecanismo complexo de atribuição de casos no MVP.

## 3. Animais e saúde

### RN-03 — Identificação e cadastro

**Referências:** RF-03, RF-13; RNF-03, RNF-04.

O animal possui identidade interna única e estável. Para o cadastro mínimo, propõe-se exigir nome ou identificação provisória, espécie (inclusive outra/desconhecida quando aplicável), situação de acolhimento e autoria. Sexo, pelagem, idade estimada, fotografia, data de entrada e localização descritiva devem ser registrados quando conhecidos; ausência de informação não deve ser substituída por dados fictícios. Nomes podem se repetir. O cadastro interno não publica o animal automaticamente. Campos necessários à publicação são definidos em RN-07. Não há rastreamento por Smart Tags.

### RN-04 — Dimensões de estado e transições

**Referências:** RF-03, RF-05, RF-06, RF-08, RF-12.

As dimensões abaixo são independentes, embora determinadas combinações sejam incompatíveis. Os nomes são propostas de domínio, não nomes de colunas ou enums definitivos.

| Dimensão | Valores iniciais propostos | Finalidade |
|---|---|---|
| Acolhimento/situação | Em acompanhamento, adotado, falecido | Identificar se permanece sob acompanhamento ativo. |
| Modalidade de acolhimento | Comunitário, abrigo, lar temporário, outro/não informado | Descrever a forma de cuidado, sem exigir endereço geográfico. |
| Condição de saúde | Não informada, estável, em tratamento, condição grave | Registrar condição operacional, não diagnóstico automático. |
| Disponibilidade para adoção | Disponível, indisponível | Expressar decisão da instituição, distinta da publicação. |
| Publicação | Não publicado, publicado | Controlar conteúdo público autorizado. |
| Arquivamento | Ativo, arquivado | Retirar o registro do fluxo operacional sem apagá-lo. |

- Um animal em acompanhamento pode estar em tratamento e disponível para adoção se não houver impedimento clínico definido pela equipe responsável; a condição grave impede a divulgação.
- A transição ordinária de acompanhamento para adotado ocorre apenas pela efetivação da adoção (RN-09); para falecido, pela confirmação de óbito (RN-06). Não se altera esses estados diretamente por edição genérica do cadastro.
- Animais adotados, falecidos ou arquivados não permanecem disponíveis nem publicados. A retirada pública deve ocorrer na fonte dos dados.
- Mudanças efetivadas de situação preservam instante, autoria e motivo quando pertinente.
- O retorno de uma adoção ou correção de estado final é uma exceção, não uma transição ordinária. A política proposta está em RN-06 e RN-09.

### RN-05 — Histórico de saúde

**Referências:** RF-04, RF-13; RNF-03, RNF-04.

Cada evento de saúde deve possuir animal, tipo, data de ocorrência, descrição ou campos próprios e autoria. O instante de registro é distinto da data do evento. A proposta de conteúdo mínimo é:

| Tipo | Dados específicos |
|---|---|
| Vacinação | Vacina, data de aplicação, próxima dose se conhecida. |
| Vermifugação | Produto/procedimento, data, próxima aplicação se conhecida. |
| Pesagem | Data e peso positivo, unidade padronizada em kg. |
| Castração | Informação de realização, data quando conhecida e observações. |
| Consulta | Data, motivo/registro do atendimento e profissional quando conhecido. |
| Tratamento | Descrição, início, término se aplicável e informações registradas pela equipe. |

O sistema registra informações de cuidados e procedimentos realizados; não diagnostica nem prescreve. Voluntários registram informações operacionais autorizadas, respeitando atribuições profissionais. Correções preservam o registro original por revisão rastreável, com justificativa (`reason`) obrigatória não vazia e autoria. Voluntário corrige somente evento de sua autoria; gestor pode corrigir eventos de terceiros. Não se permite mais de um sucessor imediato do mesmo evento; para tratamento, `occurred_on` representa a data de início. O prontuário é interno e não é publicado automaticamente. A condição grave pode ser registrada diretamente por usuário autorizado para suspender uma publicação, sem converter isso em aprovação de óbito ou alteração de conteúdo público.

### RN-06 — Óbito, arquivamento e correções excepcionais

**Referências:** RF-05, RF-06, RF-12, RF-13.

O registro de óbito contém data (ou indicação de data desconhecida, quando necessário), causa informada ou desconhecida, observações e responsável. O voluntário submete a confirmação ao gestor; o estado oficial permanece inalterado até a decisão. Para evitar divulgação de um animal possivelmente falecido, deve-se suspender preventivamente a vitrine e novos interesses durante uma pendência de óbito. Essa suspensão não equivale à confirmação e deve ser auditada. Se rejeitada ou cancelada (inclusive pelo próprio voluntário), `publication_suspended` permanece ativa. Somente o gestor pode executar ação explícita de remover suspensão, após verificar ausência de pendência de óbito e elegibilidade atual. Remover suspensão não republica automaticamente; publicação segue RN-07.

O gestor pode arquivar e restaurar registros com motivo, mas não pode arquivar animal com adoção ativa. Restaurar não altera situação de óbito/adoção nem republica automaticamente. Não se realiza exclusão física de animais como operação normal. Para corrigir um óbito registrado erroneamente, propõe-se permitir exclusivamente ao gestor uma correção justificada, preservando o evento original e sua retificação. A irreversibilidade absoluta prevista no SRS antigo não é mantida nesta proposta. Não se permite reverter silenciosamente um óbito real. A exceção permanece prevista; pode ser adiada se houver risco ao marco de 20/12/2026, com corte registrado e sem oferecer operação de retificação incompleta.

## 4. Adoções e publicação

### RN-07 — Elegibilidade para publicação

**Referências:** RF-06, RF-07, RF-16, RF-17; RNF-04.

A vitrine só apresenta animal em acompanhamento ativo, não arquivado, com disponibilidade autorizada, publicação aprovada, sem condição grave nem suspensão preventiva vigente. O portal e a vitrine devem estar habilitados. Para publicar, propõe-se exigir nome público, espécie, ao menos uma fotografia pública válida e descrição suficiente para identificação; campos como idade e sexo podem indicar desconhecido. O gestor valida a elegibilidade e o conteúdo. O voluntário submete publicação e alterações públicas para aprovação.

A versão pública deve conter apenas os campos expressamente autorizados: identificação pública, espécie, sexo, faixa etária estimada, pelagem, descrição aprovada e fotografias aprovadas. Não inclui prontuário, localização sensível, identificadores pessoais, anexos privados ou informações financeiras individuais. Alterar dados internos não modifica a versão pública aprovada. Perda de elegibilidade, desabilitação da vitrine, confirmação de adoção ou óbito impedem a consulta pública e novos interesses imediatamente após a efetivação da regra, inclusive por acesso direto. A retirada por segurança não depende de nova aprovação do conteúdo.

### RN-08 — Solicitação de interesse em adoção

**Referências:** RF-07, RF-08, RF-16, RF-17; RNF-04.

O visitante pode utilizar WhatsApp ou formulário, de acordo com os canais habilitados. O formulário registra o animal, nome do interessado, ao menos um meio de contato válido, data de envio e mensagem opcional. Não exige conta, CPF, documentos, endereço residencial ou informações sensíveis como condição inicial. Deve informar a finalidade da coleta e aplicar medidas contra abuso. O visitante não pode consultar a lista de solicitações nem alterar o estado de análise. Reenvios da mesma intenção e payload com a mesma chave em até 24 horas não geram duplicação, independentemente de mudança de rede; a resposta é genérica, sem PII ou identificador consultável. Limitação antiabuso permanece independente.

| Estado | Transição permitida |
|---|---|
| Recebida | Em análise, recusada ou encerrada. |
| Em análise | Aprovada, recusada ou encerrada. |
| Aprovada | Encerrada após adoção efetivada ou desistência; correção justificada pelo gestor quando necessária. |
| Recusada/encerrada | Final; reabertura excepcional justificada pelo gestor. |

A equipe autorizada pode conduzir a análise e registrar motivo de recusa/encerramento quando aplicável. Aprovação da solicitação não reserva automaticamente o animal nem confirma adoção. Contatos por WhatsApp são externos; não há sincronização de mensagens. Se um animal deixa de estar disponível, novos interesses são bloqueados. Solicitações já recebidas permanecem internas; quando a adoção é confirmada, a solicitação associada, se houver, e as demais abertas são encerradas com motivo apropriado. Em caso de suspensão temporária, as solicitações existentes podem permanecer em análise, sem efetivação incompatível.

### RN-09 — Efetivação e correção de adoção

**Referências:** RF-05, RF-06, RF-07, RF-08, RF-12, RF-13; RNF-03.

Uma adoção efetivada deve identificar animal, adotante, data e responsável. O vínculo com solicitação integrada é opcional; a adoção pode decorrer de atendimento externo. O registro do adotante é privado e limitado às informações necessárias, como nome e contato. Termos contratuais, anexos de documentos pessoais e acompanhamento pós-adoção sistemático não são exigidos no MVP.

Somente o gestor efetiva diretamente ou aprova proposta do voluntário. A operação exige animal em situação compatível e elegível, sem adoção ativa incompatível, e atualiza conjuntamente a situação, a disponibilidade, a publicação e os interesses pertinentes. A retirada da vitrine não exige que o animal tenha sido previamente publicado para que uma adoção possa ser registrada. A efetivação deve ser atômica e impedir duplicação concorrente.

Propõe-se que o gestor possa registrar uma correção ou retorno excepcional do animal com motivo, data e autoria, encerrando o vínculo ativo sem apagar a adoção histórica. O animal retorna ao acompanhamento, indisponível e não publicado até reavaliação. Isso não introduz módulo de acompanhamento pós-adoção. A exceção permanece prevista, com possibilidade de adiamento registrado se houver risco ao prazo; se adiada, não permitir transição direta alternativa.

## 5. Finanças

### RN-10 — Classificação dos lançamentos

**Referências:** RF-09, RF-10, RF-11; RNF-03.

| Tipo | Dados mínimos propostos | Efeito monetário após confirmação |
|---|---|---|
| Doação monetária | Data, valor positivo, meio de recebimento, descrição e autoria; **sem categoria** (B-34). | Entrada. |
| Doação material | Data, categoria, descrição do item, quantidade/unidade quando aplicável, autoria; estimativa opcional. | Nenhum. |
| Despesa | Data, categoria, valor positivo, meio de pagamento, descrição e autoria; animal e comprovante quando aplicáveis. | Saída. |

A identificação do doador é opcional e privada. Despesas gerais não precisam de vínculo com animal. Uma despesa vinculada integra o custo do animal e a movimentação geral, sem duplicação. Categorias são administradas pelo gestor e existem em dois grupos: doação material e despesa. Desativação impede novos usos, preservando vínculos históricos. Não se exclui uma categoria referenciada. A doação monetária não tem categoria (B-34, decisão do responsável em 13/12/2026): é recurso geral da instituição, e a finalidade ou origem (por exemplo, bazar ou campanha), quando houver, fica na descrição. Lançamentos oficiais não mudam (RN-11): doações monetárias confirmadas antes da B-34 conservam a categoria registrada; nos relatórios por categoria, todas as doações monetárias, antigas e novas, formam uma única linha, para que os períodos sejam comparáveis. Uma doação monetária pendente enviada antes da B-34 com categoria não pode ser aprovada, porque a decisão revalida a categoria (RN-11); o gestor a rejeita com justificativa e o autor reenvia sem categoria. A pendência não é apagada. O modelo inicial é consolidado, em reais (BRL), sem múltiplas contas, transferências, integração Pix, conciliação bancária, estoque ou processamento de pagamentos. Meios de pagamento/recebimento são informações descritivas, não contas bancárias. Não há saldo inicial no MVP. A data de efeito (`effective_on`) de doações e despesas não pode ser posterior à data corrente no fuso institucional; validar na submissão e novamente na confirmação.

### RN-11 — Confirmação, cancelamento e estorno

**Referências:** RF-10, RF-11, RF-12, RF-13; RNF-03.

Lançamentos propostos pelo voluntário permanecem pendentes e não compõem os totais oficiais. O gestor pode registrar diretamente ou aprovar. A decisão deve validar novamente categoria, valor, vínculos, datas e dados obrigatórios. Uma proposta rejeitada ou retirada antes da efetivação nunca gera movimentação oficial.

Lançamentos confirmados não podem ter valor, natureza ou data alterados silenciosamente. Correção monetária é feita mediante estorno total justificado e, quando necessário, novo lançamento correto. Propõe-se não implementar estorno parcial no MVP. O estorno é exclusivo do gestor e referencia o lançamento original; deve guardar data de efeito, justificativa, autoria e instante. Não se pode estornar duas vezes o mesmo lançamento integral nem estornar uma pendência. Um cancelamento de lançamento já confirmado deve produzir efeito compensatório equivalente, sem apagamento. A data de efeito do estorno deve ser igual ou posterior à original e não futura no fuso institucional. Doação material estornada/cancelada mantém o histórico e não gera efeito em caixa; fica fora dos totalizadores de bens vigentes a partir da data de efeito do estorno. Relatórios históricos identificam o recorte temporal e a situação do registro. Comprovantes privados não podem ser acessados pelo público.

### RN-12 — Totais e períodos

**Referências:** RF-11, RF-14, RF-15, RF-18; RNF-03.

Valores monetários devem usar representação decimal exata com duas casas em BRL. A data da movimentação determina seu período financeiro; a data de confirmação é registrada separadamente. Apenas movimentações confirmadas entram no cálculo; ao confirmar lançamento retroativo, o relatório do período correspondente pode mudar. O estorno entra pela sua própria data de efeito, sem eliminar o lançamento original do histórico. Data de estorno não antecede a do original.

- Receitas líquidas do período = doações monetárias confirmadas no período menos estornos dessas entradas com efeito no período.
- Despesas líquidas do período = despesas confirmadas no período menos estornos dessas saídas com efeito no período.
- Resultado do período = receitas líquidas menos despesas líquidas.
- Saldo acumulado até uma data = soma dos resultados de todos os períodos anteriores e do recorte até essa data. Como não há lançamento de saldo inicial no MVP, representa somente as movimentações conhecidas pelo sistema, não o saldo bancário real.

Exemplo: doação de R$ 500 e despesa de R$ 150 confirmadas em novembro geram resultado de R$ 350 nesse mês. Estorno integral da despesa em dezembro gera efeito positivo de R$ 150 em dezembro; não altera o resultado de novembro, desde que a data de efeito esteja em dezembro. Uma doação material estimada em R$ 200 e uma despesa pendente de R$ 70 não alteram o saldo monetário.

Relatórios e dashboard devem usar os mesmos critérios de cálculo, limites de período e fuso institucional (proposta: configuração inicial America/Fortaleza, ajustável na implantação). Custos por animal consideram os lançamentos e estornos vinculados, sem distribuir despesas gerais artificialmente. Doações materiais são relatadas separadamente. Não existe conciliação com conta bancária; não se deve apresentar o resultado do período como se fosse saldo acumulado.

## 6. Aprovações e auditoria

### RN-13 — Operações críticas e fluxo de decisão

**Referências:** RF-05, RF-06, RF-08, RF-10, RF-11, RF-12, RF-13; RNF-03.

O voluntário pode atuar diretamente nas operações ordinárias autorizadas. São críticas: publicação/alteração de conteúdo público e disponibilidade, confirmação de adoção, confirmação de óbito, registro de doações e despesas. Arquivamento, estorno, gestão de equipe e configurações são exclusivos do gestor, não pedidos genéricos de aprovação.

| Estado da proposta | Regra |
|---|---|
| Pendente | Guarda dados propostos, autor, data e referência à entidade ou criação pretendida. Não altera o registro oficial. |
| Aprovada | Gestor valida e efetiva exatamente uma vez, registrando decisão e evento correspondente. |
| Rejeitada | Gestor registra justificativa; estado oficial permanece. Nova tentativa exige nova proposta. |
| Cancelada | Proposta ainda pendente retirada pelo próprio autor ou pelo gestor, com motivo registrado; sem efeito oficial. |

A suspensão preventiva de publicação em RN-06 é uma exceção de segurança, não efetivação da proposta. Gestor pode executar diretamente operações autorizadas, sem autoaprovação. A central de pendências é suficiente; notificações internas e e-mails de eventos de negócio estão fora do MVP. Voluntário consulta suas próprias submissões e decisões. Não deve ser permitido alterar uma proposta enquanto outro usuário a aprova; propõe-se cancelar e reenviar quando houver mudança necessária.

### RN-14 — Consistência da decisão

**Referências:** RF-12, RF-13; RNF-01, RNF-03.

Antes de aprovar, o sistema verifica perfil e conta ativa do decisor, estado pendente, validade dos dados e compatibilidade com o estado atual do registro afetado. Propostas desatualizadas ou incompatíveis não podem sobrescrever dados mais recentes; devem permanecer para análise ou ser rejeitadas justificadamente. Uma decisão concorrente não pode efetivar duas vezes a mesma proposta. Submissões críticas incompatíveis (por exemplo, adoção e óbito) para o mesmo animal são mutuamente exclusivas enquanto pendentes; comandos diretos do gestor também verificam incompatibilidades. Reenvio da mesma chave idempotente e conteúdo não gera novo efeito; reutilização com conteúdo diferente é recusada. Para efeitos financeiros e adoção efetivada a proteção é durável; para interesse público vale a janela de RN-08. Atualização oficial, decisão e auditoria devem ser atômicas; falha não pode deixar uma aprovação registrada sem a operação correspondente. A interface não confirma sucesso antes da efetivação. Arquivos privados anexados a pendências ficam protegidos e não se tornam públicos automaticamente.

### RN-15 — Histórico de auditoria

**Referências:** RF-02, RF-03, RF-04, RF-05, RF-08, RF-11, RF-12, RF-13, RF-16; RNF-01, RNF-04.

Devem ser rastreáveis: criação e edição de dados relevantes de animais; registros e correções de saúde; alterações de estados e publicação; análise e efetivação de adoções; submissão e decisão de pendências; confirmações, cancelamentos e estornos financeiros; gestão de equipe e mudanças de configurações. Cada evento identifica ação, entidade afetada, responsável, instante, resultado e diferenças necessárias à rastreabilidade. Justificativas são exigidas nas rejeições, estornos, cancelamentos, arquivamentos, correções de saúde e correções excepcionais. Anonimização administrativa de registros encerrados, quando autorizada pela política de retenção, preserva IDs, fatos e trilha de ação sem copiar PII para auditoria.

Nas adoções e movimentações financeiras efetivadas, preservar separadamente autoria original da submissão e gestor confirmador; em operação direta, o gestor é ambos. A aprovação não retira do voluntário ativo o direito de consulta às suas próprias submissões e comprovantes autorizados, sem conceder acesso a dados de terceiros ou a PII do adotante.

O histórico não deve conter senhas, tokens, segredos, conteúdo de documentos privados nem cópias integrais de dados pessoais quando desnecessárias. A auditoria é gerada por mecanismo confiável do backend, não apenas pelo cliente. Gestores consultam por período, ator e entidade, mas não podem editar ou excluir eventos pelo painel. Voluntários consultam o resultado de suas próprias submissões, não a auditoria geral. Desativar usuários preserva a referência histórica; retenção e eventual anonimização de dados pessoais seguem política própria, sem prometer imutabilidade absoluta perante administradores de infraestrutura.

## 7. Indicadores, portal e personalização

### RN-16 — Consistência de indicadores e relatórios

**Referências:** RF-14, RF-15, RF-18.

Indicadores de situação atual refletem registros efetivos e não arquivados, conforme definição exibida; relatórios históricos podem incluir registros arquivados. Adoções realizadas no período contam eventos efetivados, identificando correções/cancelamentos; pendências são contadas separadamente. O dashboard de voluntário contém informações operacionais autorizadas e suas pendências, sem valores financeiros consolidados. Relatórios internos e exportações CSV são exclusivos do gestor; os filtros da exportação devem coincidir com os da consulta. Campos pessoais não necessários devem ser omitidos. Totais monetários seguem RN-12. O tratamento de CSV contra fórmulas indevidas é obrigatório conforme RF-15.

### RN-17 — Dependências do portal e transparência

**Referências:** RF-06, RF-07, RF-16, RF-17, RF-18; RNF-01, RNF-04.

- Desativar o portal bloqueia suas consultas e ações públicas, sem impedir login ou uso do painel. O logotipo e a identidade de cabeçalho públicos exigem apenas `portal_enabled = true`, independentemente de `institution_enabled`; desativar a página institucional não retira a marca de outras seções habilitadas. Com portal desativado, não emitir novos acessos públicos à marca; painel autenticado mantém identidade autorizada.
- Desativar a vitrine bloqueia consulta anônima de perfis e novas solicitações de adoção. As opções de formulário e WhatsApp na vitrine só têm efeito quando portal e vitrine estão ativos; o botão de WhatsApp de adoção usa `whatsapp_number` e exige `portal_enabled AND showcase_enabled AND whatsapp_enabled`, além de elegibilidade do animal. Contatos institucionais gerais (`general_contacts`) exigem `portal_enabled AND institution_enabled` e não dependem da vitrine.
- Formulário e WhatsApp podem ser habilitados independentemente entre si; se ambos desativados, a vitrine pode permanecer informativa, sem botões de interesse.
- Transparência pública é habilitada pelo gestor, separadamente da auditoria e da consulta financeira interna. Exibe apenas valores agregados e indicadores autorizados, com período e definição identificados. A desativação restringe a origem dos dados, não somente a interface.
- Dados pessoais de doadores, adotantes e interessados, registros clínicos privados, localizações sensíveis e comprovantes nunca são liberados pela ativação da transparência.

Propõe-se que o portal e seções sensíveis iniciem desativados até configuração deliberada pelo gestor. O sistema não consegue retirar de terceiros cópias anteriormente divulgadas; informações sensíveis não devem ser publicadas desde o início.

### RN-18 — Identidade institucional e arquivos

**Referências:** RF-03, RF-06, RF-16, RF-17; RNF-04, RNF-05, RNF-06.

O gestor configura nome, logotipo, cores, descrição, contatos, redes sociais e informações para doações. As cores e textos devem preservar legibilidade; links e arquivos devem ser validados. A personalização não implica construtor de páginas nem mudança irrestrita da interface. Identidade PWA deve refletir a instituição dentro das possibilidades do navegador. A instalação não deve revelar credenciais administrativas, nem armazenar dados autenticados sensíveis indevidamente no cache.

Aparência do portal (B-23): somente o gestor escolhe, entre opções predefinidas, o modelo da capa, a frase de abertura, a capa e o enquadramento vertical; fontes, cores dos componentes, contraste e ordem das seções seguem padronizados. A aparência vale apenas para o portal público e não ativa portal nem seção: com o portal desligado, a entrada continua neutra e nenhuma escolha é exposta. A foto de capa só pode ser uma foto já pública na vitrine e fica ligada à versão da publicação escolhida. Se o animal sair da vitrine, a foto deixar de ser pública, a vitrine for desligada ou a publicação perder a validade, usa-se a capa padrão, sem alterar a escolha registrada; retirar uma suspensão não republica o animal (RN-06, RN-07), e após nova publicação o gestor precisa escolher a foto de novo. Alterações são auditadas, sem copiar a frase para a auditoria.

Fotos internas, imagens aprovadas para divulgação e comprovantes têm permissões distintas. Propõe-se imagens JPEG/PNG (até 5 MB) para fotos e logotipo e JPEG/PNG/PDF (até 10 MB) para comprovantes, sujeitos a revisão na arquitetura. Validar conteúdo/tipo/tamanho no backend, sem confiar apenas na extensão. Arquivos privados não devem ficar em armazenamento público; imagens publicadas devem seguir elegibilidade e regras de retirada: novas URLs assinadas válidas por 5 minutos só para fotos aprovadas enquanto elegíveis. Links já emitidos podem funcionar até expirar. Não se apaga arquivo referenciado de forma a quebrar histórico necessário; exclusão e retenção devem respeitar a finalidade e a política de privacidade. **Retirada de foto interna (B-36, aprovada em 12/12/2026):** ação exclusiva do gestor ativo, com justificativa de 3 a 500 caracteres, que informa só o motivo, sem descrever a foto (exemplo: "foto enviada por engano"). Em uma única transação, o registro da foto recebe a marca de retirada (quando, por quem e por quê), nunca é apagado, e deixa de ser listado, servido, publicado e usado como capa; a foto sai da publicação que estiver fora da vitrine e a capa que a usava volta à padrão; a auditoria guarda o fato, sem a imagem. Foto em publicação vigente é recusada: o público nunca muda sem nova aprovação, então antes se retira a publicação ou se publica de novo sem ela. Pedido de publicação pendente com a foto continua registrado, mas sua aprovação é recusada. Repetir a retirada não muda nada. O arquivo é apagado do Storage logo depois; se falhar, a limpeza de órfãos o remove. Backups feitos antes da retirada continuam com o arquivo até serem descartados.

## 8. Validações pendentes e limites

As regras acima orientam a implementação v0.3. A tabela resume o modelo e os detalhes ainda sujeitos a validação técnica em E0/E1, sem reabrir as cinco decisões confirmadas na revisão:

| Tema | Proposta para o MVP |
|---|---|
| Cadastro e estados | Campos mínimos, dimensões e vocabulário de RN-03 a RN-05; tratamento de dados desconhecidos. |
| Óbito e adoção | Suspensão preventiva obrigatória; correção excepcional auditada e retorno previstos, com corte documentado se necessário; sem follow-up sistemático. |
| Permissões | Voluntário analisa interesses com dados mínimos; consulta apenas seus lançamentos/pendências e indicadores operacionais. |
| Finanças | BRL, saldo consolidado, sem múltiplas contas, estorno integral e período pela data de efeito; sem saldo inicial (decisão confirmada). |
| Aprovação | Cancelamento de pendência pelo autor/gestor, justificativa e controle de concorrência. |
| Portal | Início desativado, habilitação por seção, campos públicos e limites de arquivos propostos. |
| Implantação e privacidade | Fuso institucional, retenção, antispam, convite, revogação, cache e backup serão especificados na arquitetura. |

Não há expansão do escopo para estoque, campanhas, notificações de negócio, geolocalização automatizada, pontos de alimentação, ocorrências em campo, aplicativo nativo ou sincronização offline. Requisitos de segurança e privacidade indispensáveis não devem ser dispensados para cumprir o prazo. Caso uma proposta aprovada altere os requisitos anteriores, registrar a decisão e atualizar os documentos relacionados antes de implementar.

## 9. Referências e continuidade

- [Documento de Visão e Escopo](01-visao-e-escopo.md), versão 0.3.
- [Especificação de Requisitos de Software](02-requisitos.md), versão 0.3.
- SRS CampusPet v3.0 (abril de 2026), referência histórica interna; especialmente aprovação seletiva, integridade financeira, elegibilidade, proteção de doadores e óbito. A regra antiga de Smart Tags fica fora do MVP.

O próximo documento, `04-modelagem-de-dados.md`, deverá representar essas regras em entidades, relacionamentos, restrições e operações transacionais, sem ampliar o escopo. A modelagem deve aguardar validação das decisões pendentes que afetam os dados. O código legado ainda não foi auditado; este documento não afirma que as regras estejam implementadas, testadas ou prontas para produção.
