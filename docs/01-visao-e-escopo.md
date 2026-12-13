# Documento de Visão e Escopo do Produto

**Projeto:** CampusPet (nome provisório)  
**Versão:** 0.3 — consolidada após segunda revisão documental  
**Data:** 03/12/2026  
**Marco de entrega:** 20/12/2026

## 1. Propósito do documento

Este documento estabelece a visão, os objetivos, o público-alvo, o escopo inicial e as restrições da reestruturação do CampusPet. Servirá de referência para a especificação de requisitos, a modelagem de dados, a arquitetura, o projeto de interface e o planejamento da implementação. Não substitui esses documentos nem estabelece detalhes técnicos ainda não aprovados.

## 2. Contexto e justificativa

O CampusPet surgiu no projeto de extensão de proteção animal da Universidade do Estado do Rio Grande do Norte (UERN), voltado ao registro, acompanhamento e manejo ético de animais comunitários no ambiente universitário. Sua especificação original contempla o gerenciamento de animais, prontuários, adoções, doações, despesas, atividades em campo e divulgação de informações à comunidade.

A reestruturação propõe ampliar sua aplicação para organizações de proteção animal e outras instituições, reduzindo a dependência de características específicas do contexto universitário. O software será disponibilizado como código aberto, com instalação independente, personalização institucional e documentação que permita sua implantação e manutenção por terceiros.

A nova versão será construída com reaproveitamento seletivo do projeto anterior. A migração da arquitetura baseada em Firebase para Supabase e PostgreSQL busca favorecer a organização dos dados relacionais, a integridade dos registros, o controle de acesso e a produção de relatórios.

## 3. Visão do produto

O CampusPet é uma plataforma web responsiva e instalável (Progressive Web App — PWA), de código aberto, destinada à gestão de animais sob responsabilidade de organizações de proteção animal e instituições. O sistema centraliza informações cadastrais, registros de saúde, processos de adoção e movimentações financeiras, oferecendo suporte às atividades administrativas e operacionais da equipe. Um portal público configurável permite divulgar animais disponíveis para adoção, formas de contribuição e informações de transparência autorizadas pela organização.

Cada instituição poderá implantar e administrar sua própria instalação, mantendo seus dados e usuários independentes dos demais usuários do software.

## 4. Objetivos

### 4.1 Objetivo geral

Disponibilizar uma solução de código aberto que auxilie organizações na gestão e no acompanhamento dos animais sob seus cuidados, promovendo organização das informações, rastreabilidade das operações e transparência institucional.

### 4.2 Objetivos específicos

- Centralizar o cadastro dos animais e os respectivos históricos de saúde e situação.
- Apoiar a adoção responsável, desde a divulgação até o registro da adoção efetivada.
- Organizar doações e despesas, incluindo custos vinculados a animais e despesas gerais.
- Oferecer indicadores e relatórios que apoiem a tomada de decisão e a prestação de contas.
- Equilibrar autonomia operacional dos voluntários com controle, aprovação seletiva e auditoria.
- Permitir a implantação independente e a personalização por instituição.
- Facilitar o acesso em computadores e smartphones por uma única aplicação web responsiva e instalável.

## 5. Público-alvo e perfis de acesso

O público-alvo é formado por ONGs, abrigos, associações, projetos de extensão e demais instituições que atuem no acolhimento, cuidado ou acompanhamento de animais, inclusive animais comunitários. O sistema não exige que os animais estejam permanentemente em um abrigo.

| Perfil | Responsabilidades gerais |
|---|---|
| Gestor | Administração da instituição, equipe, dados, finanças, adoções, aprovações, relatórios e configurações públicas. |
| Voluntário | Atividades operacionais autorizadas, registros de animais e saúde e submissão de operações críticas para aprovação. |
| Público externo | Consulta às informações publicadas, manifestação de interesse em adoção e acesso às formas de contribuição divulgadas. Não necessita de conta para navegar no portal. |

A definição detalhada de permissões por operação será consolidada no documento de regras de negócio. O registro de informações de saúde não autoriza voluntários a exercer atividades privativas de profissionais habilitados.

## 6. Escopo da primeira versão (MVP)

As treze funcionalidades selecionadas são agrupadas em sete módulos. As delimitações abaixo descrevem o mínimo funcional proposto para o marco de 20/12/2026. Os requisitos e critérios de aceite detalhados serão especificados separadamente.

### 6.1 Gestão de animais e saúde

- Cadastrar, editar, consultar e filtrar animais; armazenar fotografias e características de identificação.
- Registrar localização ou modalidade de acolhimento de forma descritiva, sem rastreamento automatizado.
- Manter histórico de situação do animal, inclusive adoção, óbito e arquivamento, sem eliminar o histórico operacional.
- Registrar vacinas, vermifugação, castração, pesagens, consultas e tratamentos; consultar o histórico cronológico.

A situação de acolhimento, a condição de saúde e a disponibilidade para adoção devem ser tratadas como dimensões distintas. O prontuário será de uso interno, não um prontuário veterinário destinado à emissão de diagnósticos ou prescrições.

### 6.2 Gestão de adoções

- Definir a disponibilidade do animal para adoção e controlar sua publicação no portal.
- Receber solicitações de interesse pelo formulário público e oferecer contato pelo WhatsApp, conforme configuração institucional.
- Consultar e atualizar solicitações, mantendo os dados dos interessados restritos aos usuários autorizados.
- Registrar a adoção efetivada, a data e as informações necessárias do adotante, encerrando a disponibilidade pública do animal.

A manifestação de interesse e sua eventual aprovação não equivalem à efetivação da adoção. O acompanhamento sistemático pós-adoção fica fora do MVP.

### 6.3 Gestão financeira

- Registrar manualmente doações monetárias, doações materiais e despesas, com data, descrição e responsável; doações materiais e despesas têm categoria, e a doação monetária não (B-34).
- Permitir despesas gerais ou vinculadas a um animal específico, com comprovante quando aplicável.
- Consultar movimentações, receitas, despesas, saldo e custos por animal.
- Confirmar lançamentos submetidos por voluntários e registrar estornos ou cancelamentos com justificativa e preservação do histórico.

Doações materiais não compõem o saldo monetário, mesmo quando possuem valor estimado. Lançamentos pendentes não compõem os totais oficiais. Não haverá integração bancária, processamento de pagamentos ou gestão de estoque nesta versão. O MVP utiliza controle consolidado, sem múltiplas contas, conciliação bancária ou contabilidade formal. Não haverá lançamento de saldo inicial; o saldo acumulado representa apenas as movimentações registradas no sistema.

### 6.4 Gestão de acesso, equipe, aprovações e auditoria

- Autenticar usuários, oferecer recuperação de credenciais e permitir ao gestor cadastrar ou convidar membros e desativar acessos.
- Aplicar permissões fixas por perfil em todas as interfaces e no backend.
- Disponibilizar uma central de pendências para análise de operações críticas, com aprovação ou rejeição e justificativa da rejeição.
- Registrar autoria, data, operação e alterações relevantes, inclusive decisões de aprovação e estornos, em histórico protegido contra alterações indevidas pelos usuários comuns.

O voluntário executa diretamente operações ordinárias autorizadas. A proposta de operações críticas sujeitas a aprovação inclui publicação e alteração de dados públicos de animais, confirmação de adoção, registro de óbito e lançamentos de doações e despesas. Estornos, arquivamento, administração de usuários e configurações institucionais permanecem exclusivos do gestor. As permissões exatas e os fluxos de exceção serão detalhados nas regras de negócio.

### 6.5 Dashboard e relatórios

- Apresentar indicadores administrativos de animais em acompanhamento, disponíveis para adoção, adoções realizadas, movimentações financeiras e pendências.
- Consultar relatórios de animais por situação, adoções, receitas e despesas por período e despesas por animal.
- Prover filtros e exportação CSV como formato mínimo proposto; relatórios PDF elaborados poderão ser incorporados após a primeira entrega.

Os indicadores deverão ser calculados a partir dos registros efetivos, respeitando os filtros e as permissões de consulta.

### 6.6 Portal público

- Exibir informações institucionais, contatos e formas de ajudar.
- Disponibilizar uma vitrine de animais autorizados para adoção, com perfil público e filtros básicos (por exemplo, espécie, sexo e faixa etária).
- Permitir a manifestação de interesse por formulário integrado, sem obrigar a criação de conta, e/ou contato pelo WhatsApp.
- Apresentar informações agregadas de transparência financeira e indicadores institucionais quando sua publicação estiver habilitada.

As seções e os canais de interesse serão configuráveis. O portal não exibirá prontuários privados, informações pessoais dos adotantes, interessados ou doadores, comprovantes financeiros privados, nem localizações sensíveis dos animais. A desativação de uma seção deverá restringir também o acesso público aos dados correspondentes.

### 6.7 Configurações institucionais

- Configurar nome, logotipo, cores, descrição e contatos da instituição sem modificar o código-fonte.
- Habilitar ou desabilitar o portal e as funcionalidades públicas previstas, respeitando suas dependências.
- Aplicar a identidade institucional às interfaces e à experiência de instalação da PWA, dentro dos limites de suporte de cada navegador e plataforma.
- Escolher a aparência do portal público entre opções predefinidas (B-23): modelo da capa, frase de abertura, foto de capa entre as já públicas na vitrine e enquadramento vertical, com prévia no celular e no computador antes de publicar.

A personalização não será um construtor de sites ou de temas livres. A estrutura, a tipografia, os componentes e a ordem das seções serão padronizados; a escolha de cores deverá preservar legibilidade e contraste. A aparência do portal se limita às opções predefinidas: não há editor livre, envio de capas próprias, reorganização de seções nem tema escuro.

## 7. Fora do escopo inicial

| Funcionalidade | Diretriz |
|---|---|
| Acompanhamento pós-adoção | Adiar registros periódicos de follow-up e alertas associados. |
| Gestão de campanhas | Adiar administração de campanhas com calendário e conteúdo próprio. |
| Notificações internas | Adiar central de notificações, alertas automáticos e push; manter funções de autenticação e consulta de pendências. |
| Gestão de estoque de insumos | Adiar controle de quantidades, movimentações e inventário. |
| Ocorrências em campo | Adiar módulo específico de ocorrências e resolução. |
| Pontos de alimentação | Adiar cadastro georreferenciado, vistorias e tarefas associadas. |
| Smart Tags | Adiar pareamento, integração com fabricantes e rastreamento. |
| Aplicativo mobile separado | Preservar a implementação anterior como referência; não condicionar o MVP às lojas de aplicativos. |
| Operação offline | Proposta de adiamento da sincronização e do armazenamento local de registros sensíveis. |
| Integrações de pagamento | Adiar webhooks, conciliação, pagamentos online e automação de doações. |
| Plataforma multi-tenant | Não hospedar várias instituições em um banco central compartilhado no MVP. |
| Repositório legal | Adiar o módulo específico de legislação da versão original. |

As funcionalidades adiadas não são compromissos de implementação futura. Sua inclusão dependerá das necessidades das instituições e da capacidade de manutenção.

## 8. Diretrizes de produto e arquitetura

| Aspecto | Decisão ou diretriz |
|---|---|
| Distribuição | Código aberto, com licença MIT pretendida, condicionada à verificação dos direitos sobre o código reaproveitado. |
| Nome | CampusPet provisoriamente; identidade definitiva a decidir. |
| Implantação | Single-tenant: cada instituição utiliza sua própria aplicação e projeto/instância Supabase, sem cadastro central obrigatório. |
| Interface | Aplicação web responsiva com suporte a PWA; painel interno e portal público em uma única base de desenvolvimento. |
| Backend | Supabase e PostgreSQL, com Auth, Storage e políticas RLS; regras críticas garantidas no backend. |
| Portabilidade | Prever Supabase Cloud e auto-hospedagem, sem prometer suporte operacional a toda infraestrutura; documentar os ambientes efetivamente testados. |
| Atualizações | Migrações SQL versionadas; preservar dados existentes e documentar procedimentos de atualização e backup. |
| Estratégia de desenvolvimento | Construção de uma nova versão com reaproveitamento seletivo, após revisão dos repositórios anteriores. |
| Documentação | Markdown versionado junto ao código; orientar o desenvolvimento pelo Claude a partir das especificações aprovadas. |

O funcionamento básico não deverá depender de um serviço central mantido pelos desenvolvedores do CampusPet. O uso de serviços externos opcionais, custos de infraestrutura e limites dos planos de hospedagem deverão ser documentados. A instalação da PWA dependerá das capacidades do navegador e do ambiente HTTPS.

## 9. Qualidade, segurança e privacidade

A primeira versão deverá priorizar:

- **Controle de acesso:** autenticação, privilégio mínimo, políticas RLS nas tabelas expostas, proteção de arquivos e validação de operações críticas no backend. Chaves administrativas não podem estar no cliente.
- **Integridade:** aprovações e efetivação de operações críticas consistentes e atômicas; prevenção de duplicidades; histórico financeiro preservado em correções e estornos.
- **Privacidade:** minimização de dados pessoais, separação entre informações públicas e privadas, controle de publicação e proteção contra abuso do formulário público. Definir regras de retenção e atendimento a direitos dos titulares em conformidade com a legislação aplicável, incluindo a LGPD no Brasil.
- **Usabilidade e acessibilidade:** interface responsiva, navegação consistente, mensagens claras, contraste adequado e controles utilizáveis em telas pequenas.
- **PWA:** instalação em ambientes compatíveis, uso com conexão à internet no MVP e política de cache que não retenha indevidamente dados pessoais, prontuários ou respostas autenticadas; limpeza de dados de sessão ao sair.
- **Manutenibilidade:** documentação atualizada, migrações versionadas, configuração de ambiente sem segredos no repositório e testes das operações e permissões essenciais.

## 10. Critérios gerais de validação da entrega

O objetivo é entregar um MVP demonstrável com os fluxos essenciais integrados. O atendimento a estes critérios deve ser verificado, e não presumido:

- [ ] Uma instalação de teste pode ser configurada a partir da documentação e das migrações.
- [ ] Gestor e voluntário autenticam-se e possuem permissões efetivamente distintas, inclusive em requisições diretas ao backend.
- [ ] Um animal pode ser cadastrado, consultado, fotografado e acompanhado por registros de saúde.
- [ ] Uma operação crítica submetida pelo voluntário permanece pendente até decisão autorizada do gestor; rejeição preserva o estado vigente e aprovação gera os efeitos previstos, com auditoria.
- [ ] Doações e despesas confirmadas produzem totais coerentes, sem incluir valores pendentes ou doações materiais no saldo monetário.
- [ ] O portal exibe somente os animais e informações autorizados; a solicitação de interesse pode ser recebida pelo formulário, e a adoção efetivada retira o animal da vitrine.
- [ ] Dados privados e funcionalidades públicas desativadas não podem ser acessados anonimamente pela API ou pelo armazenamento.
- [ ] Dashboard e relatórios refletem os registros efetivos e permitem as consultas mínimas previstas.
- [ ] Nome, logotipo, cores, contatos, seções públicas e aparência do portal (opções predefinidas) podem ser configurados pelo gestor.
- [ ] A aplicação funciona em tamanhos de tela distintos e pode ser instalada como PWA em ao menos um ambiente compatível documentado.

O cumprimento integral dependerá da implementação, dos testes e da infraestrutura disponível. O marco de 20/12/2026 é uma meta de entrega, não uma garantia de prontidão para produção. Uma implantação com dados reais deverá passar por validação de segurança, privacidade e operação, além de verificação de direitos de distribuição.

## 11. Premissas e decisões pendentes

- A instituição possui acesso à internet e infraestrutura ou apoio técnico para implantação e manutenção.
- A migração de dados reais do Firebase não está definida: primeiro é necessário identificar se existem dados a preservar, obter autorização e verificar sua qualidade. A reconstrução do software não implica automaticamente migrar ou excluir dados.
- Devem ser validados nos documentos seguintes: matriz detalhada de permissões, estados e transições dos animais e das adoções, campos obrigatórios, regras de contas financeiras, retenção de dados, formatos de relatórios, estratégia de cache da PWA e ambientes suportados.
- A tecnologia de frontend e a organização definitiva do repositório serão definidas na arquitetura, após avaliação técnica das implementações anteriores.
- O nome definitivo e a identidade do software permanecem em aberto. A licença MIT é a escolha pretendida, não uma declaração de licenciamento já efetivado.
- O escopo deve ser validado com uma instituição piloto quando possível. Se o prazo exigir redução, priorizar fluxos completos e segurança em vez de novas funcionalidades ou refinamentos visuais; registrar explicitamente o que não foi entregue.

**Decisões consolidadas em 03/12/2026:** prazo-alvo de 20/12/2026, sujeito à confirmação da professora; entrega funcional em repositório privado. Publicação MIT posterior à revisão de segurança e titularidade. Correção excepcional de óbito e retorno/correção de adoção permanecem previstos, mas podem ser adiados mediante registro explícito de corte em E0 ou durante o desenvolvimento. Fotografias da vitrine serão entregues por URLs assinadas de 300 segundos; não se emitem novas URLs após retirada. Formulário público protegido por validação, honeypot e rate limit no servidor, sem CAPTCHA obrigatório no MVP. A validação com ONGs e usuários reais pode ocorrer após a entrega; testes técnicos mínimos de segurança, integridade, funcionalidade e PWA continuam necessários. Se não concluídos, limitar a demonstração a dados sintéticos e documentar lacunas.

## 12. Referências de continuidade

A documentação original será preservada como referência histórica. Materiais internos não devem ser republicados sem autorização.

- CampusPet — Especificação de Requisitos de Software (SRS v3.0), abril de 2026.
- CampusPet — Modelo de Casos de Uso (UCM v3 final).
- CampusPet — artigo e materiais de apresentação do projeto de extensão da UERN, 2026.
- [Repositório CampusPet](https://github.com/Flavioaxf/CampusPet).
- [Repositório CampusPet-mobile](https://github.com/Flavioaxf/CampusPet-mobile).
- Decisões de produto e seleção de escopo registradas na discussão de reestruturação de 03/12/2026.

**Nota de elaboração:** este documento consolida as decisões de produto informadas e propõe limites de entrega. A análise de reaproveitamento de código ainda depende de inspeção dos repositórios; os critérios não representam funcionalidades já implementadas ou testadas.
