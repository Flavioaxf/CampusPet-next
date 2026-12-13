# Especificação de Requisitos de Software (SRS)

**Projeto:** CampusPet (nome provisório)  
**Versão:** 0.3 — consolidada após segunda revisão documental  
**Data:** 03/12/2026  
**Marco de entrega:** 20/12/2026  
**Documento de referência:** [01-visao-e-escopo.md](01-visao-e-escopo.md)

## 1. Introdução

### 1.1 Propósito

Especificar os requisitos funcionais (RF), não funcionais (RNF) e critérios de aceite do MVP do CampusPet. Este documento orienta a modelagem de dados, as regras de negócio, a arquitetura, o projeto de interface, a implementação e os testes. Os identificadores desta versão são novos; não representam a numeração do SRS v3.0 original.

### 1.2 Escopo

O CampusPet é uma plataforma web responsiva e instalável (PWA), destinada à gestão de animais sob responsabilidade de organizações de proteção animal e instituições. A aplicação contempla um painel interno e um portal público configurável. Cada instituição possui instalação e dados independentes, com backend Supabase/PostgreSQL. A distribuição sob licença MIT é pretendida, condicionada à verificação dos direitos sobre o código reaproveitado.

## 2. Descrição geral

| Ator | Responsabilidade |
|---|---|
| Gestor | Administrar equipe, animais, adoções, finanças, aprovações, auditoria, relatórios e configurações. |
| Voluntário | Executar registros operacionais autorizados e submeter operações críticas ao gestor. |
| Público | Consultar informações publicadas e manifestar interesse em adoção, sem conta obrigatória. |

O sistema deve atender tanto instituições com abrigos quanto projetos que acompanham animais comunitários. O acesso aos registros clínicos é interno; o software não realiza diagnóstico ou prescrição veterinária. A primeira versão opera com internet, sem sincronização offline ou aplicativo nativo separado. Todos os requisitos a seguir integram o escopo pretendido do MVP; o cumprimento será aferido por testes, não presumido a partir deste documento.

## 3. Requisitos funcionais

Cada requisito apresenta atores, comportamento esperado e critérios verificáveis de aceite. As permissões detalhadas serão consolidadas em `03-regras-de-negocio.md`; o acesso não explicitamente autorizado deve ser negado.

### 3.1 Gestão de acesso e equipe

#### RF-01 — Autenticar usuários e recuperar credenciais

**Atores:** Gestor, Voluntário.

Permitir entrada e saída do sistema por credenciais individuais e recuperação segura de senha. Identificar o perfil e a situação da conta antes de conceder acesso às funcionalidades internas.

**Critérios de aceite:**
- Credenciais válidas de conta ativa permitem acesso ao painel conforme o perfil.
- Credenciais inválidas, sessão expirada ou conta desativada não permitem acesso a dados internos.
- A recuperação de senha utiliza um fluxo seguro, sem revelar a existência de contas a terceiros.
- O encerramento da sessão remove o acesso local e impede a reutilização da sessão encerrada no cliente. A política de validade e revogação de tokens será especificada na arquitetura.

#### RF-02 — Gerenciar equipe e permissões

**Ator:** Gestor.

Permitir consultar, cadastrar ou convidar voluntários, atualizar seus dados cadastrais e desativar acessos. Aplicar permissões fixas por perfil. A instalação deve oferecer procedimento seguro para criação do primeiro gestor.

**Critérios de aceite:**
- O gestor pode habilitar o acesso de um voluntário, sem compartilhar credenciais pessoais.
- A desativação bloqueia operações protegidas, inclusive quando já houver sessão aberta, preservando a autoria histórica.
- Um voluntário não consegue atribuir a si próprio permissões de gestor, nem criar ou desativar contas.
- O procedimento de implantação não exige credenciais administrativas expostas no frontend.

### 3.2 Gestão de animais e saúde

#### RF-03 — Cadastrar e gerenciar animais

**Atores:** Gestor, Voluntário.

Permitir cadastrar, consultar, editar e filtrar animais, armazenando dados de identificação, fotografias e informações sobre acolhimento/localização descritiva. Manter a condição de saúde, a situação de acolhimento e a disponibilidade para adoção como informações distintas.

**Critérios de aceite:**
- Um animal pode ser criado com identificação e informações mínimas definidas nas regras de negócio; dados desconhecidos não precisam ser inventados.
- A lista permite pesquisa por nome/identificação e filtros básicos por espécie e situação.
- Fotografias válidas podem ser associadas ao cadastro; arquivos inválidos ou acima do limite configurado são recusados.
- Somente o gestor ativo retira uma fotografia interna, com justificativa obrigatória (B-36, aprovada em 12/12/2026): a foto sai da ficha, de publicação fora da vitrine e da capa do portal, e o arquivo é apagado; a auditoria preserva que a foto existiu, quem a retirou, quando e o motivo, sem a imagem. Foto em publicação vigente não é retirada: antes, retira-se a publicação ou publica-se de novo sem ela.
- Gestores e voluntários autorizados atualizam informações internas diretamente, com autoria registrada; alterações públicas seguem RF-06 e RF-12.
- Um animal em tratamento pode manter uma situação de acolhimento independente de seu estado de saúde.

#### RF-04 — Registrar histórico de saúde

**Atores:** Gestor, Voluntário.

Permitir registrar e consultar eventos de saúde relativos ao animal, incluindo vacinação, vermifugação, pesagem, castração, consultas e tratamentos. Manter data, descrição e autoria dos registros, além dos campos pertinentes a cada evento.

**Critérios de aceite:**
- Cada tipo de evento previsto pode ser registrado e consultado em ordem cronológica.
- Campos incompatíveis com o tipo de evento ou valores inválidos (por exemplo, peso negativo) são rejeitados.
- A correção autorizada exige justificativa não vazia e cria revisão rastreável, sem bifurcação concorrente; voluntário só corrige seus próprios registros. Para tratamento, a data do evento é a data de início.
- Um registro de saúde não publica informações privadas automaticamente nem permite diagnóstico ou prescrição pelo software.

#### RF-05 — Registrar alterações de situação, óbito e arquivamento

**Atores:** Gestor, Voluntário (operações autorizadas e submissão de óbito).

Manter o histórico de situação do animal. Permitir ao gestor confirmar óbito e arquivar registros, preservando o histórico e retirando animais inelegíveis da vitrine. Voluntários podem solicitar o registro de óbito, sujeito a aprovação.

**Critérios de aceite:**
- Mudanças efetivadas de situação são registradas com data e responsável.
- O óbito submetido pelo voluntário permanece pendente até decisão do gestor; suspende preventivamente exposição e novos interesses. Cancelamento ou rejeição não desbloqueiam automaticamente; somente gestor pode remover a suspensão após revalidar elegibilidade.
- A confirmação do óbito e o arquivamento impedem a exibição do animal como disponível para adoção, inclusive por acesso direto ao portal/API.
- O histórico permanece acessível aos usuários autorizados; o voluntário não pode arquivar registros.
- Correções excepcionais de situação seguem RN-06, sem apagar o evento original; podem ser adiadas com corte documentado.

### 3.3 Gestão de adoções

#### RF-06 — Gerenciar disponibilidade e publicação para adoção

**Atores:** Gestor, Voluntário.

Permitir definir a disponibilidade para adoção e manter os dados públicos de cada animal sob controle do gestor. A edição de informações internas não modifica automaticamente o conteúdo público aprovado. A elegibilidade depende da situação efetiva do animal e das regras de publicação.

**Critérios de aceite:**
- Gestor publica ou altera informações públicas de um animal elegível; voluntário submete a operação à aprovação.
- Uma alteração pendente ou rejeitada não altera os dados públicos vigentes.
- Animal adotado, falecido, arquivado ou clinicamente inelegível não é exibido como disponível.
- A retirada de publicação produz efeito na origem dos dados públicos, e não apenas no menu ou na interface.

#### RF-07 — Gerenciar solicitações de interesse

**Atores:** Público, Gestor, Voluntário autorizado.

Receber solicitações pelo formulário integrado associado a um animal publicado, quando habilitado, e oferecer contato pelo WhatsApp conforme configuração institucional. Permitir que a equipe consulte e registre a evolução das solicitações recebidas. O contato externo pelo WhatsApp não implica integração ou importação automática de mensagens.

**Critérios de aceite:**
- Um visitante envia interesse com os dados mínimos de contato, sem criar conta, e recebe confirmação de recebimento.
- O formulário está indisponível quando desativado ou quando o animal deixa de ser elegível; requisições diretas também são recusadas.
- A equipe autorizada consulta e atualiza solicitações recebidas (por exemplo, recebida, em análise, aprovada, recusada ou encerrada).
- O interessado não consegue listar solicitações, acessar dados de terceiros ou definir seu próprio status de análise.
- Aprovar uma solicitação não efetiva automaticamente uma adoção.
- Se habilitado, o WhatsApp de adoção aponta para o número específico configurado, distinto dos contatos gerais.
- Validação no servidor, honeypot e rate limit persistente impedem abuso e inserção direta; repetição da mesma chave idempotente e payload dentro de 24 horas não cria solicitação duplicada, inclusive após troca de rede; resposta pública não permite consultar solicitações de terceiros.

#### RF-08 — Registrar adoções efetivadas

**Atores:** Gestor, Voluntário (submissão).

Permitir registrar a adoção efetiva, associando o animal, data e dados necessários do adotante. A adoção pode decorrer de solicitação integrada ou de contato externo. O registro confirmado encerra a disponibilidade pública do animal; o acompanhamento periódico pós-adoção não integra o MVP.

**Critérios de aceite:**
- Gestor registra a adoção diretamente; registro proposto por voluntário depende de aprovação.
- A efetivação atualiza a situação do animal e retira sua disponibilidade pública de forma consistente.
- Não é possível confirmar duas adoções ativas incompatíveis para o mesmo animal.
- A adoção não exige solicitação prévia no formulário; dados do adotante permanecem privados. Voluntário consulta dados operacionais da adoção efetivada sem nome/contato do adotante.
- Reenvio do comando de confirmação com mesma chave e payload não duplica efeitos. Retorno/correção excepcional segue RN-09 e pode ser adiado com corte documentado.

### 3.4 Gestão financeira

#### RF-09 — Gerenciar categorias e estrutura financeira

**Ator:** Gestor.

Permitir manter categorias de doações materiais e de despesas e consultar a estrutura financeira da instituição. Para o MVP, propõe-se um controle monetário consolidado, com registro do meio de recebimento/pagamento, sem gestão de múltiplas contas e transferências entre elas.

**Critérios de aceite:**
- O gestor pode cadastrar e desativar categorias utilizadas nos lançamentos.
- Categorias desativadas não aparecem para novos registros; vínculos históricos permanecem consultáveis.
- Um voluntário não pode alterar a configuração financeira. Não existe lançamento de saldo inicial nem múltiplas contas no MVP.

#### RF-10 — Registrar doações

**Atores:** Gestor, Voluntário.

Permitir registrar manualmente doações monetárias e materiais, com data, descrição, responsável e dados opcionais do doador, conforme necessidade institucional. Doações monetárias possuem valor e meio de recebimento e não têm categoria: são recurso geral da instituição, identificado pela descrição e pelo meio de recebimento (B-34). Doações materiais têm categoria e podem possuir quantidade/unidade e valor estimado opcional, sem gestão de estoque.

**Critérios de aceite:**
- Uma doação monetária aceita somente valor monetário positivo e válido e não aceita categoria; doações monetárias confirmadas antes da B-34 conservam a categoria com que foram registradas.
- Uma doação material exige categoria ativa de doação material.
- Uma doação material pode ser registrada sem valor monetário estimado; eventual estimativa não compõe o saldo de caixa.
- Lançamento do voluntário permanece pendente até aprovação; lançamento confirmado entra nos relatórios pertinentes uma única vez.
- Identificação do doador e comprovantes não são publicados automaticamente.
- Data de efeito (`effective_on`) não pode ser futura na data corrente do fuso institucional, inclusive na aprovação; reenvio idempotente não duplica doação.

#### RF-11 — Registrar despesas e consultar movimentações

**Atores:** Gestor, Voluntário (submissão e consultas autorizadas).

Permitir registrar despesas gerais ou vinculadas a animais, com categoria, valor, data, descrição, responsável e comprovante quando aplicável. Permitir ao gestor consultar movimentações e realizar estornos ou cancelamentos justificados, preservando o registro original.

**Critérios de aceite:**
- Uma despesa pode ser registrada com ou sem vínculo a animal; o valor deve ser positivo.
- Despesa vinculada aparece no histórico de custos do animal e nos totais gerais, sem dupla contagem.
- Lançamentos propostos por voluntários não afetam valores oficiais antes de aprovados.
- Apenas gestor pode estornar ou cancelar lançamentos efetivados, com justificativa e preservação de autoria, data e valores originais.
- A consulta financeira oficial exclui pendências e considera os efeitos de estornos/cancelamentos. Doações materiais são apresentadas separadamente; as canceladas/estornadas não integram totalizadores de bens vigentes, preservando o histórico.
- Data de efeito de despesa e estorno não pode ser futura no fuso institucional; estorno não pode anteceder o lançamento. Reenvio idempotente não duplica despesa ou estorno.

### 3.5 Aprovações e auditoria

#### RF-12 — Submeter e decidir operações críticas

**Atores:** Gestor, Voluntário.

Permitir ao voluntário executar diretamente operações ordinárias autorizadas e submeter operações críticas ao gestor. O conjunto inicial abrange publicação/alteração de dados públicos, confirmação de adoção, registro de óbito, doações e despesas. Disponibilizar central de pendências com proposta, autor, data e informação vigente quando aplicável. Gestores efetivam operações permitidas diretamente ou decidem pendências.

**Critérios de aceite:**
- Submissão crítica registra pendência sem produzir efeitos definitivos.
- Gestor consulta a proposta e aprova ou rejeita; rejeição exige justificativa e preserva o estado vigente.
- Voluntário consulta o resultado das próprias submissões, mas não pode aprová-las.
- Aprovação valida novamente as precondições, efetiva a operação e registra decisão de forma atômica; propostas incompatíveis com alterações posteriores são recusadas ou encaminhadas para nova análise.
- Uma mesma pendência não pode ser efetivada duas vezes, inclusive sob requisições concorrentes.
- A central permite filtrar pendências e decisões, sem exigir módulo de notificações internas.

#### RF-13 — Registrar e consultar auditoria

**Ator:** Gestor (consulta); sistema (registro automático).

Registrar operações relevantes, decisões sobre pendências, alterações de situação, lançamentos financeiros, estornos, alterações de acesso e configurações. Identificar autor, instante, entidade afetada, ação e informações necessárias à rastreabilidade, sem registrar senhas, tokens ou conteúdo pessoal desnecessário.

**Critérios de aceite:**
- Operações críticas efetivadas, rejeitadas ou revertidas deixam trilha rastreável.
- Gestor consulta histórico por período, responsável ou entidade.
- Usuários comuns, inclusive gestores pelo painel, não alteram ou eliminam arbitrariamente os eventos de auditoria.
- Operações críticas não se completam sem o registro correspondente; a auditoria não depende exclusivamente de chamadas voluntárias do frontend.

### 3.6 Dashboard e relatórios

#### RF-14 — Apresentar dashboard administrativo

**Atores:** Gestor, Voluntário (indicadores autorizados).

Apresentar visão resumida de animais em acompanhamento, disponíveis para adoção, adoções efetivadas e pendências. Exibir indicadores financeiros aos perfis autorizados, respeitando períodos e situação dos registros.

**Critérios de aceite:**
- Os indicadores correspondem aos registros efetivos e distinguem pendências de operações concluídas.
- Totais financeiros consideram apenas valores monetários confirmados e efeitos de estornos/cancelamentos.
- Indicadores restritos não são entregues a usuários sem permissão, inclusive por chamadas diretas ao backend.

#### RF-15 — Consultar e exportar relatórios

**Ator:** Gestor.

Disponibilizar relatórios de animais por situação/espécie, adoções, receitas e despesas por período e despesas por animal, com filtros pertinentes e exportação CSV. Dados materiais podem ser consultados separadamente das movimentações monetárias.

**Critérios de aceite:**
- O gestor seleciona um relatório e filtros compatíveis, visualiza o resultado e exporta CSV com os mesmos critérios.
- Totais dos relatórios e do dashboard coincidem quando usam o mesmo recorte e definição.
- A exportação respeita as permissões e não inclui campos pessoais desnecessários; células de texto são tratadas para impedir interpretação indevida como fórmulas em planilhas.
- Ausência de registros produz resultado vazio ou total zero, com mensagem clara.

### 3.7 Portal público e configurações

#### RF-16 — Configurar identidade e funcionalidades institucionais

**Ator:** Gestor.

Permitir alterar nome, logotipo, cores, descrição, contatos, redes sociais e informações para doações. Habilitar/desabilitar o portal e suas seções, inclusive vitrine, formulário, WhatsApp e transparência, respeitando dependências. Aplicar identidade às interfaces e à experiência PWA na medida suportada pelo navegador. Escolher a aparência do portal público (B-23): modelo da capa (Clássico, padrão; Foto em destaque; Compacto), frase de abertura opcional, capa (padrão, sem foto ou uma foto já pública da vitrine) e enquadramento vertical da foto, conferindo a prévia no celular e no computador antes de publicar, sem rascunho salvo.

**Critérios de aceite:**
- O gestor altera os campos previstos sem modificar o código-fonte.
- As cores escolhidas não inviabilizam contraste e leitura; arquivos de logotipo passam por validação.
- Seção desabilitada não oferece acesso público aos respectivos dados ou ações via API; desabilitar vitrine impede novos interesses pelo formulário associado.
- Voluntário e público não podem alterar configurações.
- Desabilitar o portal não impede o acesso autenticado ao painel administrativo.
- Publicar a aparência não ativa um portal desligado; com o portal desligado, a entrada continua neutra. A aparência vale só para o portal público, e a capa escolhida só aparece enquanto a foto continuar pública na vitrine (RN-18).

#### RF-17 — Disponibilizar portal e vitrine de adoção

**Ator:** Público.

Apresentar dados institucionais e formas de contribuição autorizadas. Quando a vitrine estiver habilitada, disponibilizar galeria e perfil dos animais elegíveis, com fotografias públicas e filtros básicos de espécie, sexo e faixa etária (Filhote, Jovem, Adulto, Idoso e Não informado, conforme modelo 04).

**Critérios de aceite:**
- Visitante navega sem autenticação e consulta somente seções habilitadas.
- Os filtros retornam apenas animais publicáveis e compatíveis com a seleção.
- Perfil público exibe apenas campos explicitamente autorizados; não expõe prontuário, localização sensível ou dados de adotantes.
- Retirada da vitrine impede nova consulta pública do perfil, inclusive por identificador direto, e nova emissão de URL de foto. URLs assinadas já emitidas expiram em 5 minutos a partir da emissão; não se promete revogação imediata nem retirada de cópias já baixadas.

#### RF-18 — Disponibilizar transparência pública

**Ator:** Público.

Exibir indicadores de atendimento, adoções e informações financeiras agregadas autorizadas pela instituição. Os valores divulgados devem derivar de registros oficiais, sem replicação manual ou exposição de registros financeiros privados.

**Critérios de aceite:**
- Quando habilitada, a seção apresenta totais coerentes de receitas, despesas e saldo no período identificado, e indicadores institucionais previstos.
- Lançamentos pendentes e estimativas materiais não integram saldo monetário.
- Dados pessoais, comprovantes e registros privados não são acessíveis anonimamente; não se presume anonimização por simples truncamento de nomes.
- Quando desativada, a seção e seus dados restritos deixam de ser disponibilizados ao público.

## 4. Requisitos não funcionais

| ID | Requisito | Critério de aceite |
|---|---|---|
| RNF-01 | Controle de acesso | Aplicar autenticação, privilégio mínimo, RLS e autorizações no backend a tabelas, operações e arquivos protegidos. Testes negativos com visitante, voluntário, gestor e conta desativada devem verificar acessos diretos, não só a interface. Realtime desativado e escrita direta de domínio por anon/authenticated proibida; RPCs autorizadas e auditadas. |
| RNF-02 | Proteção de credenciais e transporte | Usar HTTPS na implantação, configuração de segredos fora do código cliente/repositório e mecanismo seguro de sessão. Chaves administrativas nunca são entregues ao navegador. |
| RNF-03 | Integridade e concorrência | Usar restrições e transações para operações críticas; testar conflitos, submissões repetidas, alterações concorrentes e falhas parciais. Valores monetários não devem depender de ponto flutuante impreciso. |
| RNF-04 | Privacidade | Minimizar dados pessoais, separar campos públicos/privados, controlar arquivos, definir retenção e procedimentos de atendimento a titulares. Formulário público deve possuir validação, honeypot e rate limit persistente no servidor; dados reais não integram exemplos ou seeds. |
| RNF-05 | Responsividade e acessibilidade | Validar os fluxos principais em desktop e smartphone, sem perda de ações ou conteúdo essencial, com controles identificados, navegação por teclado quando aplicável, contraste e mensagens de erro compreensíveis. |
| RNF-06 | PWA | Disponibilizar instalação em ambiente HTTPS e navegador compatível documentado, com identidade institucional dentro dos limites da plataforma. Não exigir lojas. Não armazenar respostas autenticadas ou dados sensíveis indevidamente em cache; remover estado local da sessão ao sair. Operação de dados requer internet. Manifest revalidado e excluído do precache; atualização de identidade instalada depende do navegador. |
| RNF-07 | Desempenho | Paginar listas quando necessário, evitar consultas redundantes e otimizar imagens. Medir os fluxos principais em ambiente e volume de teste documentados; metas numéricas serão fixadas após definição do ambiente, sem prometer limites não medidos. |
| RNF-08 | Confiabilidade e recuperação | Exibir falhas de rede e persistência de forma clara, sem confirmar operações não efetivadas. Documentar backup e restauração dos dados e arquivos; testar o procedimento em ambiente piloto antes de uso real. |
| RNF-09 | Manutenibilidade e testes | Manter documentação e migrações SQL versionadas, configuração de ambiente exemplificada sem segredos e testes dos fluxos essenciais, especialmente RLS, aprovações e finanças. |
| RNF-10 | Portabilidade e implantação | Uma instituição deve conseguir configurar instalação independente com guia, variáveis de ambiente e migrações. Prever Supabase Cloud e auto-hospedagem, declarar ambientes efetivamente testados e dependências externas. Não exigir registro em servidor central do CampusPet. |
| RNF-11 | Distribuição e licenciamento | Preservar créditos, revisar direitos e dependências antes da publicação MIT pretendida e conferir que o repositório não contenha segredos ou dados pessoais. A primeira entrega pode permanecer privada. |

## 5. Regras gerais e dependências

As regras detalhadas serão especificadas em documento próprio. Esta seção estabelece os invariantes que os requisitos devem respeitar:

- **Acesso:** permissões fixas por perfil, negadas por padrão; autorização no backend.
- **Aprovação:** pendência não modifica o estado oficial (exceto suspensão preventiva de exposição em RN-06); somente gestor decide; efetivação e auditoria são consistentes.
- **Adoção:** publicação depende de elegibilidade, autorização e configuração; manifestação de interesse não equivale à adoção.
- **Financeiro:** saldo monetário do recorte corresponde às receitas monetárias efetivas menos despesas efetivas, ajustadas por estornos/cancelamentos; pendências e doações materiais ficam fora do saldo. A definição de saldo acumulado versus movimentação líquida do período será explicitada nas regras de negócio.
- **Histórico:** operações relevantes preservam autoria e rastreabilidade; correções não destroem o histórico. Retenção de dados pessoais exige política própria.
- **Privacidade:** autorização de publicação não libera campos privados; ocultar uma seção na interface não substitui proteção na fonte dos dados.

## 6. Rastreabilidade com o SRS v3.0 original

A numeração abaixo associa requisitos antigos aos novos, sem pressupor equivalência integral ou implementação já existente. O UCM original possui casos de uso correspondentes aos RF antigos e será tratado como referência histórica; os novos fluxos são descritos pelos requisitos e critérios de aceite, evitando duplicação documental.

| RF antigo | Destino no MVP | Tratamento |
|---|---|---|
| 01–02 | RF-01 | Consolidar autenticação e recuperação; revisar exigências de sessão e bloqueio na arquitetura. |
| 03–04 | RF-02 | Consolidar gestão de equipe e convite/cadastro. |
| 05 | RF-03, RF-06, RF-12 | Adaptar cadastro e separar publicação de informações internas. |
| 06 | RF-04 | Manter histórico de saúde; revisar aprovação e correções. |
| 07 | RF-11 | Generalizar despesas, incluindo despesas sem animal. |
| 08 | RF-06, RF-08 | Separar disponibilidade, publicação e adoção efetiva. |
| 09 | Fora do MVP | Acompanhamento pós-adoção adiado. |
| 10 | RF-05, RF-12 | Preservar registro de óbito com aprovação seletiva. |
| 11–12 | Fora do MVP | Rastreamento e pareamento de Smart Tags adiados. |
| 13 | Fora do MVP | Pontos de alimentação adiados. |
| 14 | Fora do MVP | Webhooks e integração de pagamentos adiados. |
| 15 | RF-10, RF-12 | Separar doações monetárias e materiais. |
| 16 | RF-09 | Manter categorias; simplificar contas financeiras (proposta). |
| 17 | RF-10, RF-11, RF-12, RF-13 | Consolidar confirmações, cancelamentos, estornos e auditoria. |
| 18 | RF-18 | Consultar dados oficiais agregados, sem sincronização externa obrigatória. |
| 19–20 | Fora do MVP | Vistorias e ocorrências em campo adiadas. |
| 21 | RF-12 (parcial) | Central de pendências; notificações automáticas de negócio adiadas. |
| 22 | RF-14, RF-15 | Simplificar indicadores, relatórios e exportação CSV. |
| 23 | RF-16, RF-17 | Manter informações institucionais e formas de ajudar; adiar campanhas. |
| 24 | Fora do MVP | Repositório legal adiado. |
| 25 | RF-18 | Transparência configurável, com agregação e privacidade. |
| 26 | RF-06, RF-17 | Preservar vitrine e filtros, com controle de publicação. |

Novas explicitações: formulário de interesse (RF-07), identidade configurável (RF-16), aprovação seletiva (RF-12), auditoria transversal (RF-13), PWA (RNF-06) e implantação independente (RNF-10). A auditoria e a aprovação já existiam no conceito original, mas passam a ter requisitos próprios.

## 7. Decisões a validar antes da implementação

As decisões confirmadas na revisão v0.2 estão consolidadas em 01, 03–05 e 07: sem saldo inicial; controle consolidado; exceções de óbito e retorno previstas com possibilidade de corte registrado; fotos públicas assinadas por 300 segundos; antispam no servidor sem CAPTCHA obrigatório; entrega privada em 20/12/2026 e publicação posterior.

Continuam pendentes de validação técnica em E0/E1: stack e versões, inventário e autorização de reaproveitamento do legado, eventual migração de dados reais, configuração concreta de SMTP/bootstrap, limites de taxa e retenção, metas de desempenho, procedimentos de instalação/restauração e política institucional de privacidade. A implementação não pode ampliar escopo nem reduzir segurança para resolver lacunas. Cortes devem ser registrados e refletidos nos critérios de aceite.

## 8. Referências

- Documento de Visão e Escopo do Produto, versão 0.3, 03/12/2026 (`01-visao-e-escopo.md`).
- CampusPet — Especificação de Requisitos de Software (SRS v3.0), abril de 2026 (material interno de referência).
- CampusPet — Modelo de Casos de Uso (UCM v3 final), referência histórica da modelagem original.
- Decisões de produto e seleção do MVP registradas na discussão de reestruturação de 03/12/2026.

**Nota:** documento proposto para validação. Nenhum requisito é declarado implementado ou testado. O código dos repositórios anteriores não foi inspecionado nesta etapa. O prazo de 20/12/2026 é uma meta de entrega demonstrável, não garantia de prontidão para uso em produção com dados reais.
