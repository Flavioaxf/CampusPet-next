# Projeto de Interface e Navegação

**Projeto:** CampusPet · **Versão:** 0.3 — consolidada após segunda revisão documental  
**Data:** 03/12/2026 · **Marco:** 20/12/2026  
**Referências:** [Visão](01-visao-e-escopo.md), [SRS](02-requisitos.md), [RN](03-regras-de-negocio.md), [Arquitetura](05-arquitetura-e-seguranca.md).

## 1. Objetivo

Especificar a experiência mínima de uso em desktop e smartphone da aplicação web/PWA. Os fluxos são conceituais e não representam protótipos implementados. A identidade antiga pode ser reaproveitada após avaliação dos repositórios, mas não deve impor marca UERN a todas as instalações. O painel e o portal possuem identidade institucional comum, responsabilidades distintas e navegação apropriada ao perfil.

## 2. Princípios de interface

- Interface em português do Brasil inicialmente, com textos centralizados para futura internacionalização. Usar termos do domínio (Animal, Prontuário, Adoção, Pendência), mensagens claras e datas/moeda locais.
- Desktop: navegação lateral, cabeçalho com instituição e conta, conteúdo principal. Mobile: cabeçalho compacto, menu acessível e ações principais visíveis; evitar tabelas que obriguem rolagem horizontal para concluir tarefas.
- Formulários com rótulos persistentes, obrigatoriedade identificada, validação junto ao campo, foco no primeiro erro, confirmação de ações críticas e retorno sem perder dados não sensíveis durante a interação.
- Estados de carregamento, vazio, erro de rede, sem permissão, conflito e sucesso. Não confirmar operação antes da resposta do backend. Pendências devem ser identificadas como propostas, não como registros confirmados.
- Acessibilidade: contraste de texto normal de pelo menos 4,5:1 e de texto grande 3:1 como meta WCAG AA; navegação por teclado, foco visível, textos alternativos e estados identificados por texto/ícone, não só cor. Não permitir tema que inviabilize leitura. Alvos de toque confortáveis (meta 44 px quando possível). Verificar zoom e layout em 360, 768 e 1280 px como amostras, sem limitar suporte a essas larguras.
- Paginação e filtros consistentes; formatos de erro não revelam dados privados. Ocultar menus proibidos melhora usabilidade, mas autorização depende do backend.
- Posição fixa (B-42, aprovada pelo responsável em 12/12/2026): cada informação tem um lugar que não depende do tamanho do texto. Cabeçalho de página com título e ação principal na mesma linha; cartões com título à esquerda e valor, selo ou ação curta numa coluna própria à direita; dados secundários em rótulo e valor, sempre na mesma ordem; ações do cartão alinhadas à direita. Filtros de lista aplicam ao escolher, a busca por nome aplica ao parar de digitar, e "Limpar filtros" fica em todas as listas. Paginação com Primeira, Anterior, escolha da página, Próxima e Última. No celular, abas numa linha deslizável e conta do usuário num botão com as iniciais (nome, papel e Sair). Textos enxutos (13/12/2026): a tela mostra só o que evita erro na hora (campo obrigatório, consequência de uma ação, aviso de privacidade); a explicação das regras fica recolhida em "Como funciona?", aberta com um toque. "Voltar" é um botão com seta e alvo de 44 px.

## 3. Navegação

```mermaid
flowchart TD
    H[Entrada web] --> P[Portal habilitado]
    H --> L[Login da equipe]
    P --> V[Vitrine]
    V --> D[Perfil público do animal]
    D --> F[Formulário de interesse]
    D --> W[WhatsApp externo]
    P --> T[Transparência]
    P --> I[Sobre / Como ajudar]
    L --> B[Dashboard conforme perfil]
    B --> A[Animais]
    A --> C[Detalhe interno / Saúde / Histórico]
    C --> E[Publicação / Adoção / Óbito]
    B --> S[Solicitações e adoções]
    B --> N[Financeiro ou minhas submissões]
    B --> J[Central de pendências]
    B --> R[Relatórios - gestor]
    B --> Y[Equipe - gestor]
    B --> Z[Auditoria - gestor]
    B --> K[Configurações - gestor]
    B --> O[Sobre o aplicativo]
    B --> M[Ajuda - manual de uso]
```

Rotas propostas, sujeitas a framework: `/`, `/adocao`, `/adocao/:id`, `/transparencia`, `/sobre`, `/ajudar`, `/login`, `/recuperar-senha`, `/redefinir-senha`, `/convite`, `/app`, `/app/animais`, `/app/animais/:id`, `/app/adocoes`, `/app/financeiro`, `/app/pendencias`, `/app/relatorios`, `/app/equipe`, `/app/auditoria`, `/app/configuracoes`, `/app/sobre`. Portal desligado: apresentar entrada neutra de login, sem divulgar dados da organização além do autorizado. Rota pública desabilitada/animal inelegível: resposta de indisponibilidade ou 404, sem dados privados. Redirecionamentos Auth validados. Acesso direto interno exige sessão e papel. Manual de uso (B-43): `/app/ajuda`, para os dois perfis; cada perfil vê só as partes que usa, com as cores e a logo do produto (fixas) e uma imagem da tela por passo, com o ponto a tocar ou clicar destacado e dados fictícios, em `/ajuda/celular/` e `/ajuda/computador/`, fora do cache da PWA. Telas e texto acompanham o layout em uso (celular abaixo de 768 px, o mesmo ponto em que surge o menu lateral; computador acima), com a chave "Ver telas de" para ver a outra versão (B-44). Uma ação por passo, inclusive salvar e confirmar, com o rótulo do campo dentro do destaque; Configurações em partes, cada uma terminando no botão de salvar da sua aba (B-45).

## 4. Catálogo de telas e controles

| Tela | Perfis | Conteúdo e ações | RF |
|---|---|---|---|
| Login / recuperação / ativação | Equipe | e-mail, senha, entrar, esqueci senha, redefinir, ativar; mensagens genéricas e sessão expirada | 01, 02 |
| Dashboard | Gestor, voluntário | cartões de animais ativos, disponíveis, adoções, pendências; gestor vê receita/despesa/resultado/saldo conhecido, seletor de período; voluntário vê indicadores operacionais e próprias pendências | 14 |
| Lista de animais | Equipe | busca por identificação, filtros de espécie/situação, cadastrar, abrir detalhe, paginação, indicação de arquivados conforme permissão | 03, 05 |
| Cadastro/edição animal | Equipe | identificação, espécie, dados opcionais, modalidade, saúde e localização descritiva; adicionar foto interna; sem edição direta de estados finais, disponibilidade ou snapshot público | 03, 05, 06 |
| Detalhe animal | Equipe | resumo, saúde, histórico, fotos internas, adoção/publicação; custos vinculados visíveis exclusivamente ao gestor; na aba Fotos, "Retirar foto" só para o gestor, com diálogo que avisa que a retirada é definitiva e pede o motivo, sem descrever a foto (B-36) | 03–08, 11 |
| Registro de saúde | Equipe | tipo, data, campos condicionais, salvar, corrigir com motivo conforme autoria; histórico cronológico | 04 |
| Publicação | Equipe | preview dos campos públicos e fotos aprováveis; disponibilidade; publicar/retirar pelo gestor, submeter pelo voluntário; indicação de impedimento; ação exclusiva do gestor “Remover suspensão preventiva” após revalidar elegibilidade e ausência de pendência de óbito; não republica automaticamente | 06, 12 |
| Óbito/arquivamento | Equipe | modal/formulário de óbito com causa, data conhecida/desconhecida e observações; submissão ou confirmação; arquivamento/restauração exclusivos do gestor; retificação excepcional se implementada; impedir arquivamento com adoção ativa | 05, 12 |
| Solicitações de interesse | Equipe autorizada | filtro por animal/status/data; contato mínimo (`contact_name`, `email`, `phone`, `message`), alteração de estado, motivo; detalhes pessoais adicionais restritos | 07 |
| Adoção efetiva | Equipe | selecionar animal e solicitação aprovada opcional ou origem externa, nome/contato do adotante, data; confirmar ou submeter; retorno/correção pelo gestor se implementados (corte registrado permitido); consulta operacional do voluntário sem nome/contato do adotante | 08, 12 |
| Financeiro | Gestor | período, categorias, lançamentos confirmados, doações materiais separadas, comprovantes, totais, novo lançamento e estorno integral justificado | 09–11 |
| Nova doação/despesa | Equipe | tipo, categoria (só doação material e despesa; B-34), data, descrição, meio, valor ou dados materiais, doador opcional, animal opcional em despesa, comprovante; submeter ou confirmar | 10–12 |
| Categorias financeiras | Gestor | grupos Doação material e Despesa; lista por tipo, criar, editar, desativar; sem excluir vínculos históricos | 09 |
| Pendências | Equipe | lista filtrada; voluntário vê próprias propostas e decisões, cancelar quando permitido; gestor vê antes/depois, autor, tipo, datas, anexos autorizados, aprovar/rejeitar | 12 |
| Auditoria | Gestor | período, ator, entidade, ação, alterações redigidas e motivo; somente leitura | 13 |
| Relatórios | Gestor | tipo de relatório, período e filtros pertinentes, tabela/total, CSV com mesmos filtros; sem PII desnecessária | 15 |
| Equipe | Gestor | lista, status, convite/cadastro, editar, desativar/reativar; proteção do último gestor; ação restrita de anonimização de PII de registros encerrados, com confirmação e motivo conforme política | 02, 13 |
| Configurações | Gestor | nome, logo, descrição, contatos gerais, WhatsApp específico de adoção (telefones com país, Brasil como padrão, e máscara do número, B-53), redes, cores, formas de ajudar; alternâncias de portal/seções; preview, salvar; alerta de impacto público; aparência do portal (B-23): modelo, frase de abertura, capa e enquadramento, com prévia no celular e no computador antes de publicar e aviso quando o portal está desligado ou a foto escolhida deixou de ser pública | 16 |
| Portal inicial | Público | apresentação, atalhos habilitados, formas de ajudar, contatos; sem dados privados | 16–17 |
| Vitrine e perfil | Público | cards de foto, nome, espécie, sexo/faixa etária quando conhecidos (Filhote, Jovem, Adulto, Idoso, Não informado); filtros; descrição aprovada; formulário e/ou WhatsApp se ativos | 06, 07, 17 |
| Formulário público | Público | animal, nome, e-mail/telefone, mensagem opcional, aviso de finalidade, enviar, confirmação genérica; sem login; reenvios preservam UUID por intenção e payload por até 24 horas, sem depender da rede; não persistir PII no cache PWA | 07 |
| Transparência | Público | totais agregados autorizados, período, indicadores, explicação sobre saldo conhecido; nenhuma listagem individual | 18 |

Não exibir botão de exportação ou detalhes financeiros gerais ao voluntário. O botão de publicação para voluntário usa rótulo “Enviar para aprovação”, não “Publicar”. Apresentar separadamente saúde, situação e disponibilidade. Perfil público deve ser renderizado a partir da projeção aprovada, não do cadastro privado.

## 5. Fluxos prioritários e respostas da interface

### UC-01 — Login e gestão de equipe (RF-01/02)

Usuário informa credenciais, sistema valida sessão e perfil ativo e carrega dashboard correspondente. Se inválido/desativado, negar acesso com mensagem apropriada sem enumeração indevida. Gestor convida voluntário por e-mail; estado de convite/conta é visível ao gestor; falha não cria acesso sem perfil. Desativação exige confirmação e informa preservação do histórico.

### UC-02 — Cadastro e registro de saúde (RF-03/04/05)

Equipe abre lista, cadastra animal com mínimos, salva e acessa detalhe. Campos desconhecidos são explicitamente opcionais. Adiciona fotografia interna e evento de saúde via formulário dependente do tipo. Corrigir registro exige motivo; o detalhe mostra versão vigente e histórico. Saúde grave provoca retirada da vitrine; explicar consequência. Óbito submetido permanece pendente e suspende preventivamente publicação; cancelamento/rejeição não libera exposição. Gestor remove suspensão explicitamente conforme RN-06.

### UC-03 — Publicação e adoção (RF-06/07/08/12/17)

Equipe seleciona animal, prepara snapshot público, confere foto e elegibilidade. Gestor publica ou voluntário submete. Visitante filtra animais e abre perfil; formulário habilitado recebe contato, ou WhatsApp abre conversa externa com mensagem não sensível. Equipe analisa interesse; aprovar interesse não muda situação do animal. Gestor confirma adoção ou aprova proposta. O sistema informa retirada do portal e encerramento de interesses; não manter formulário aberto aceitando novos pedidos após mudança de elegibilidade. Adoção externa não depende de solicitação integrada. Correção excepcional exige motivo.

### UC-04 — Financeiro (RF-09/10/11/12/14/15/18)

Gestor cria categorias de doação material e de despesa; equipe escolhe tipo de lançamento, e a doação em dinheiro não pede categoria (B-34). Campo de estimativa material é separado do valor monetário. Despesa pode ser geral ou vinculada. Voluntário envia para aprovação, vê status; gestor confirma e consulta totais. Estorno exige justificativa e data própria; exibir original e compensação, não apagar. Relatório e transparência usam o mesmo cálculo; indicar período e distinguir resultado de saldo acumulado conhecido.

### UC-05 — Aprovação e auditoria (RF-12/13)

Gestor abre pendência, vê tipo, autor, data, conteúdo proposto e vigente quando aplicável. Confirma decisão; rejeição exige justificativa. Se conflito por dados mais recentes, informar necessidade de reanálise, sem sobrescrever. Após sucesso, atualizar lista, indicador e histórico. Voluntário acompanha decisão na central; não há módulo de notificações de negócio.

### UC-06 — Configuração e instalação PWA (RF-16/17/18; RNF-05/06)

Gestor ajusta tema e seções, salva e confere preview. Vitrine desligada desabilita canais associados; WhatsApp e formulário independentes quando vitrine ativa. Transparência não depende de ativar vitrine. Portal desligado não impede painel. Ao acessar por dispositivo compatível, oferecer orientação de instalação (sem simular suporte universal). No offline, mostrar que dados exigem conexão; permitir tentar novamente, sem fila local. Logout e troca de usuário limpam dados sensíveis conforme arquitetura.

Datas financeiras posteriores à data institucional devem ser bloqueadas com mensagem clara (backend também valida); saldo identificado como “Saldo das movimentações registradas”, sem saldo inicial. Na vitrine, renovar URLs de foto apenas consultando elegibilidade; se expirar ou perder acesso, mostrar placeholder, sem cache persistente. Manifest revalidado; não prometer que ícone instalado mudará imediatamente. Para os cortes opcionais de RN-06/09, ocultar controles não implementados e registrar limitação, sem simular sucesso.

## 6. Referência de layout

```text
DESKTOP — PAINEL
+-------------------+-------------------------------------+
| Logo / Instituição| Dashboard                Conta/Sair|
| Visão geral       | [Animais] [Adoções] [Pendências]    |
| Animais           | [Receitas] [Despesas] [Resultado]*  |
| Adoções           | Lista de ações e registros          |
| Financeiro*       |                                     |
| Pendências        |                                     |
| Relatórios*       |                                     |
| Equipe / Auditoria|                                     |
| Configurações*    |                                     |
+-------------------+-------------------------------------+
* apenas quando autorizado; voluntário tem submissões financeiras

SMARTPHONE — DETALHE DO ANIMAL
+-----------------------+
| Menu  Instituição     |
| < Voltar   Animal     |
| Foto  Nome / Espécie  |
| Situação | Saúde      |
| Disponibilidade       |
| [Registrar cuidado]   |
| Dados | Saúde | Adoção|
| Histórico cronológico |
+-----------------------+
```

**Assinatura do produto** (decisão do responsável no chat, 08/12/2026). O nome e a logo do aplicativo ficam visíveis em toda instalação, sem substituir a identidade da instituição:

- **Painel:** o topo continua com a logo e o nome da instituição. O rodapé do menu, para todos os perfis, mostra a logo e o nome do aplicativo e leva a `/app/sobre`. Sem logo institucional, o topo usa a logo do aplicativo.
- **Sobre o aplicativo (`/app/sobre`):** nome, logo, versão, origem no projeto de extensão da UERN e situação da licença (MIT pretendida, não efetivada). Não mostra dados da instituição nem dados pessoais.
- **Modo escuro do painel (B-47):** no tema escolhido no bloco do "Sair" (no computador, um botão com o ícone de sol, lua ou monitor; no celular, no painel da conta aberto pelas iniciais), cada pessoa escolhe Automático (segue o aparelho), Claro ou Escuro; a escolha fica só no aparelho. Vale só dentro do painel: portal público, entrada da equipe e páginas sem login continuam claros. Os tons de texto da marca clareiam a partir da cor da instituição; botões com fundo da marca e o botão destrutivo mantêm as cores validadas com texto branco; a barra do navegador acompanha o tema.
- **Marca do produto (B-46):** o nome e o logotipo do CampusPet usam sempre as cores fixas do produto, e não as da instituição: na assinatura do menu, em "Sobre o aplicativo", no manual, na entrada da equipe e na entrada neutra do portal. O rodapé do portal público traz o selo "Feito com CampusPet", num fundo claro que mantém o contraste sobre qualquer cor da instituição.
- **Entrada da equipe:** logo e nome do aplicativo (marca neutra, 06 §3).
- Nome e logo ficam em um único ponto do código (`src/lib/product.tsx`). O nome segue provisório, e trocá-lo não exige mudar as telas.

Tema configurável com tokens de cor e contraste validado; componentes reutilizáveis (botão, input, select, status, card, tabela/lista, modal, alerta, paginação). Evitar construir editor visual, design system complexo ou telas de campanhas. A aparência do portal (B-23) oferece só opções predefinidas (modelos Clássico, Foto em destaque e Compacto, frase, foto já pública e enquadramento), sem editor livre, envio de capas, reorganização de seções nem tema escuro (o modo escuro existe só no painel, B-47); o véu escuro sobre a foto garante o contraste do texto no modelo Foto em destaque. Definir estados de erro, vazio e carregamento antes de refinamento estético.

## 7. Validação de interface

- Testar os seis fluxos em desktop e smartphone, por perfis diferentes; navegação por teclado e zoom, contraste e formulários.
- Testar o formulário sem conta, erro/abuso, link WhatsApp e seção desativada; comparar dados públicos com campos aprovados.
- Testar retorno de aprovação concorrente, reenvio por falha de rede, sessão expirada e desativação durante uso; nunca mostrar sucesso falso.
- Conferir que totais e CSV respeitam filtros, e que usuário sem acesso não recebe payload privado.
- Testar instalação PWA e logout em navegador compatível; não considerar só a presença de manifest como aceite.

## 8. Pendências

Protótipos detalhados e componentes existentes ainda não foram inspecionados. Os caminhos, nomes, distribuição das ações e metas visuais são propostas para revisão, não decisões definitivas de framework. As exceções de óbito/retorno e o acesso de voluntários a contatos dependem da validação do documento 03. O layout final deve preservar os requisitos e não expandir o MVP.
