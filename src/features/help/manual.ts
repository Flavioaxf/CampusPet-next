// Conteúdo do manual de uso (B-43, B-44). Texto para quem nunca usou o sistema: passos curtos, na
// ordem da tela, com os nomes exatos dos botões. Cada passo com ação aponta para uma imagem da tela
// com o ponto a tocar ou clicar destacado, em duas versões: celular e computador. As imagens são
// capturas com dados fictícios da demonstração, em /ajuda/<dispositivo>/ (fora do cache da PWA;
// ver src/pwa/sw-routing.ts). O texto é escrito para o celular ("toque"); no computador, `adapt`
// troca o verbo ("clique"). Onde a tela muda de fato, o passo traz as duas versões.
import { FIGURES, type ShotId } from './figures';

/** Mesmo tipo de `@/features/auth/profile`; repetido aqui porque o teste das imagens roda em Node, sem os atalhos `@/`. */
type Role = 'manager' | 'volunteer';
export type Device = 'celular' | 'computador';

export type DeviceText = string | { celular: string; computador: string };
export type Step = DeviceText | { text: DeviceText; shot?: ShotId };

export type Topic = {
  id: string;
  title: string;
  /** Perfis que veem o tópico; sem valor, os dois. */
  roles?: Role[];
  intro?: DeviceText;
  steps?: Step[];
  tips?: DeviceText[];
};

export type Section = {
  id: string;
  title: string;
  roles?: Role[];
  summary: string;
  topics: Topic[];
};

export type Faq = { q: string; a: DeviceText; roles?: Role[] };

const s = (text: DeviceText, shot?: ShotId): Step => ({ text, shot });

export const MANUAL: Section[] = [
  {
    id: 'primeiros-passos',
    title: 'Primeiros passos',
    summary: 'Entrar, instalar o aplicativo e se localizar nas telas.',
    topics: [
      {
        id: 'entrar',
        title: 'Entrar no sistema',
        steps: [
          s('Abra o endereço do sistema e vá à tela "Entrar". Digite o e-mail da sua conta.', 'login-email'),
          s('Digite a senha e toque em "Entrar".', 'login-entrar'),
          s(
            'Esqueceu a senha? Toque em "Esqueci minha senha", informe o e-mail e siga o link que chegar na caixa de entrada.',
            'login-esqueci',
          ),
          'Recebeu um convite por e-mail? Abra o link do convite e crie a sua senha: no mínimo 10 caracteres, com letras e números.',
        ],
        tips: ['A conta é pessoal. Não compartilhe a senha com outras pessoas da equipe.'],
      },
      {
        id: 'navegar',
        title: 'Menu e conta',
        steps: [
          s(
            {
              celular: 'Toque no botão de três linhas, no canto superior esquerdo, para abrir o menu.',
              computador: 'O menu fica sempre visível, à esquerda da tela.',
            },
            'menu-abrir',
          ),
          s(
            {
              celular: 'Toque na tela que quer abrir. O menu fecha sozinho. "Ajuda" fica no fim da lista.',
              computador: 'Clique na tela que quer abrir. "Ajuda" fica no fim da lista.',
            },
            'menu-lista',
          ),
          s(
            {
              celular:
                'O botão redondo com as suas iniciais, no canto superior direito, mostra o seu nome, o seu perfil e o botão "Sair".',
              computador: 'O seu nome, o seu perfil e o botão "Sair" ficam no canto superior direito.',
            },
            'conta',
          ),
        ],
      },
      {
        id: 'instalar',
        title: 'Instalar como aplicativo',
        steps: [
          {
            celular:
              'Android (Chrome): abra o menu do sistema e toque em "Instalar aplicativo" (ou no aviso do navegador) e confirme.',
            computador:
              'Chrome ou Edge: clique em "Instalar aplicativo", no menu do sistema, ou no ícone de instalar, na barra de endereço, e confirme.',
          },
          {
            celular: 'iPhone (Safari): toque em Compartilhar e depois em "Adicionar à Tela de Início".',
            computador:
              'O sistema passa a abrir numa janela própria, com ícone na área de trabalho ou no menu Iniciar.',
          },
          {
            celular: 'O ícone aparece na tela inicial e abre o sistema em tela cheia.',
            computador: 'Para desinstalar, use o menu da janela do aplicativo.',
          },
        ],
        tips: ['O sistema precisa de internet. Sem conexão, ele avisa e não grava nada pela metade.'],
      },
      {
        id: 'perfis',
        title: 'Gestor e voluntário',
        intro:
          'Há dois perfis. O gestor efetiva as decisões; o voluntário registra o dia a dia e envia propostas, que só valem depois da aprovação do gestor.',
        steps: [
          'Voluntário: cadastra e atualiza animais, registra saúde e fotos, e propõe adoção, óbito, publicação no portal e lançamentos financeiros.',
          'Gestor: faz tudo isso de forma imediata e, além disso, decide as pendências, cuida da equipe, das configurações, dos relatórios e da auditoria.',
        ],
      },
    ],
  },
  {
    id: 'visao-geral',
    title: 'Visão geral',
    summary: 'O painel inicial: o que precisa de atenção e como está o mês.',
    topics: [
      {
        id: 'painel',
        title: 'Ler o painel',
        steps: [
          s(
            '"Precisa de atenção" lista o que espera alguém: animais em condição grave, propostas aguardando decisão e pedidos de interesse novos, em análise ou aprovados sem adoção. O botão de cada item leva direto ao que precisa ser feito.',
            'painel-atencao',
          ),
          s(
            {
              celular:
                '"Resumo do mês" mostra entradas, despesas e saldo do mês. Para ver outro mês, escolha na lista ao lado do título.',
              computador:
                '"Resumo do mês" mostra entradas, despesas e saldo do mês. Para ver outro mês, use as setas ao lado do título.',
            },
            'painel-resumo',
          ),
          s(
            '"Situação de hoje" conta os animais em acompanhamento, os disponíveis e os pedidos em aberto.',
            'painel-hoje',
          ),
          s(
            'Os atalhos do topo levam ao cadastro de um animal novo e ao portal público (quando o portal está ligado).',
            'painel-atalhos',
          ),
        ],
      },
    ],
  },
  {
    id: 'animais',
    title: 'Animais',
    summary: 'Cadastrar, encontrar e manter a ficha de cada animal.',
    topics: [
      {
        id: 'buscar',
        title: 'Encontrar um animal',
        steps: [
          s(
            {
              celular: 'Abra o menu e toque em "Animais".',
              computador: 'Clique em "Animais", no menu à esquerda.',
            },
            'animais-menu',
          ),
          s(
            'Digite parte do nome em "Nome ou identificação". A lista atualiza quando você para de digitar (ou ao apertar Enter).',
            'animais-busca',
          ),
          s('Use os filtros Espécie e Situação: eles valem assim que você escolhe.', 'animais-filtros'),
          s(
            'Em Registros, escolha Ativos (padrão), Arquivados ou Todos. "Limpar filtros" volta à lista inicial.',
            'animais-registros',
          ),
          s('Toque no nome do animal para abrir a ficha.', 'animais-abrir'),
        ],
      },
      {
        id: 'cadastrar',
        title: 'Cadastrar um animal',
        steps: [
          s('Em "Animais", toque em "Cadastrar animal", no canto superior direito.', 'animais-cadastrar'),
          s(
            'Preencha "Nome ou identificação provisória" (por exemplo, "Gato do bloco B") e a espécie. Os campos com asterisco são os únicos obrigatórios.',
            'animal-nome',
          ),
          s(
            'Complete o que souber: sexo, data de nascimento (exata ou aproximada), pelagem, data de entrada, modalidade de acolhimento, condição de saúde, localização descritiva e observações internas.',
            'animal-acolhimento',
          ),
          s(
            'No fim do formulário, toque em "Cadastrar". Para já enviar fotos, use "Cadastrar e adicionar fotos".',
            'animal-salvar',
          ),
        ],
        tips: [
          'Cadastrar não publica o animal no portal. A divulgação é feita depois, na aba Publicação.',
          'Localização descritiva e observações internas nunca são publicadas. Mesmo assim, evite endereços completos.',
        ],
      },
      {
        id: 'ficha',
        title: 'A ficha do animal',
        steps: [
          s(
            'O topo da ficha resume a situação, a disponibilidade para adoção e a visibilidade no portal.',
            'ficha-resumo',
          ),
          s(
            {
              celular:
                'Logo abaixo ficam as abas. No celular, deslize a linha de abas para o lado para ver todas: Dados, Saúde, Fotos, Publicação, Situação e adoção, Histórico e Custos (só gestor).',
              computador:
                'Logo abaixo ficam as abas: Dados, Saúde, Fotos, Publicação, Situação e adoção, Histórico e Custos (só gestor).',
            },
            'ficha-abas',
          ),
        ],
      },
      {
        id: 'editar',
        title: 'Editar os dados',
        steps: [
          s('Na ficha, toque em "Editar dados", no canto superior direito.', 'ficha-editar'),
          s(
            'Altere o que precisar. Se mudar a modalidade de acolhimento ou a condição de saúde, informe o motivo: ele fica no histórico.',
            'ficha-form',
          ),
          s('No fim do formulário, toque em "Salvar alterações". Para desistir, toque em "Cancelar".', 'ficha-salvar'),
        ],
        tips: [
          'Se outra pessoa salvou a ficha enquanto você editava, o sistema avisa e não sobrescreve. Recarregue e refaça a alteração.',
        ],
      },
      {
        id: 'arquivar',
        title: 'Arquivar e restaurar',
        roles: ['manager'],
        intro: 'Arquivar tira o animal das listas do dia a dia e do portal, sem apagar nada.',
        steps: [
          s('Na aba Dados, vá até o fim e toque em "Arquivar registro".', 'ficha-arquivar'),
          s('Informe o motivo e toque em "Confirmar arquivamento".', 'arquivar-dialogo'),
          'Para trazer de volta, encontre o animal em Animais (Registros: Arquivados), abra a ficha e toque em "Restaurar do arquivo", no topo.',
        ],
      },
    ],
  },
  {
    id: 'saude',
    title: 'Saúde',
    summary: 'Registrar e corrigir os cuidados de saúde.',
    topics: [
      {
        id: 'registrar-evento',
        title: 'Registrar um cuidado',
        steps: [
          s('Na ficha, toque na aba "Saúde".', 'saude-aba'),
          s('Toque em "Registrar evento".', 'saude-botao'),
          s('Em Tipo, escolha vacinação, vermifugação, pesagem, castração, consulta ou tratamento.', 'saude-tipo'),
          s(
            'Informe a data e os campos do tipo escolhido (por exemplo, o nome da vacina e a data da próxima dose) e toque em "Registrar".',
            'saude-registrar',
          ),
        ],
        tips: ['O sistema não diagnostica nem prescreve, e o prontuário nunca é publicado.'],
      },
      {
        id: 'corrigir-evento',
        title: 'Corrigir um registro',
        steps: [
          s('No cuidado errado, toque em "Corrigir".', 'saude-corrigir'),
          s('Ajuste os campos, informe o motivo da correção e toque em "Salvar correção".', 'saude-correcao'),
          'O registro original continua guardado: o cartão ganha o selo "Corrigido", e "Ver versões anteriores" mostra o que mudou.',
        ],
      },
    ],
  },
  {
    id: 'fotos',
    title: 'Fotos',
    summary: 'Enviar fotos e escolher quais vão para o portal.',
    topics: [
      {
        id: 'enviar-fotos',
        title: 'Enviar fotos',
        steps: [
          s('Na ficha, toque na aba "Fotos".', 'fotos-aba'),
          s(
            {
              celular:
                'Toque no campo "Adicionar fotografia interna" e escolha uma foto da galeria ou tire uma na hora.',
              computador:
                'Clique no campo "Adicionar fotografia interna" e escolha uma foto JPEG ou PNG do computador.',
            },
            'fotos-campo',
          ),
          s(
            'O sistema reduz a imagem, remove a localização e outros dados do aparelho e mostra a foto na grade.',
            'fotos-grade',
          ),
        ],
        tips: ['As fotos internas só aparecem no portal se forem escolhidas na aba Publicação.'],
      },
      {
        id: 'retirar-foto',
        title: 'Retirar uma foto',
        roles: ['manager'],
        steps: [
          s('Na foto, toque em "Retirar foto".', 'fotos-retirar'),
          s(
            'Informe só o motivo (por exemplo, "foto enviada por engano") e toque em "Retirar foto definitivamente". A foto sai da ficha e do portal e não pode ser recuperada.',
            'retirar-dialogo',
          ),
        ],
      },
    ],
  },
  {
    id: 'publicacao',
    title: 'Publicação no portal',
    summary: 'Divulgar um animal na vitrine de adoção.',
    topics: [
      {
        id: 'publicar',
        title: 'Publicar ou propor publicação',
        steps: [
          s(
            'Na ficha, toque na aba "Publicação". Ela mostra se o animal está publicado e pode ser exposto.',
            'pub-aba',
          ),
          s('Gestor: toque em "Editar publicação". Voluntário: toque em "Propor publicação".', 'pub-editar'),
          s(
            'Preencha "Nome público" e "Descrição pública". Não inclua localização, detalhes de saúde nem dados pessoais.',
            'pub-campos',
          ),
          s('Em "Fotos públicas", marque as fotos que vão para a vitrine.', 'pub-fotos'),
          s(
            'Gestor: toque em "Salvar publicação". Voluntário: toque em "Enviar para aprovação"; a proposta vai para Pendências.',
            'pub-salvar',
          ),
        ],
        tips: [
          'O animal só aparece no portal com o portal e a vitrine ligados em Configurações.',
          'Condição de saúde grave, óbito, adoção ou arquivamento tiram o animal da vitrine automaticamente.',
        ],
      },
    ],
  },
  {
    id: 'situacao',
    title: 'Situação e adoção',
    summary: 'Registrar adoção, óbito e suspensão.',
    topics: [
      {
        id: 'adocao',
        title: 'Registrar uma adoção',
        steps: [
          s('Na ficha, toque na aba "Situação e adoção".', 'sit-aba'),
          s('Gestor: toque em "Registrar adoção". Voluntário: toque em "Propor adoção".', 'sit-adocao'),
          s('Em Origem, escolha um pedido de interesse aprovado ou "Adoção externa ao portal".', 'adocao-origem'),
          s(
            'Informe o nome e o contato do adotante e a data de efetivação. Gestor: toque em "Confirmar adoção". Voluntário: toque em "Enviar para aprovação".',
            'adocao-confirmar',
          ),
        ],
        tips: [
          'Também dá para começar pelo pedido, em Adoções: o botão do pedido aprovado abre este formulário já com a origem escolhida.',
          'Depois do envio, o nome e o contato do adotante só aparecem para o gestor: nem quem enviou a proposta volta a vê-los.',
        ],
      },
      {
        id: 'obito',
        title: 'Registrar um óbito',
        steps: [
          s(
            'Na aba "Situação e adoção", o gestor toca em "Registrar óbito"; o voluntário, em "Comunicar óbito".',
            'sit-obito',
          ),
          s(
            'Informe a data do óbito (não pode ser futura) e, se souber, a causa. Gestor: toque em "Confirmar óbito". Voluntário: toque em "Enviar para aprovação".',
            'obito-form',
          ),
          'Quando o voluntário comunica, o animal sai do portal na hora, por precaução, até o gestor decidir.',
        ],
      },
      {
        id: 'suspensao',
        title: 'Remover a suspensão preventiva',
        roles: ['manager'],
        steps: [
          'Se um óbito comunicado for rejeitado, o animal continua fora do portal até o gestor revisar.',
          'Na aba "Situação e adoção", toque em "Remover suspensão preventiva", confirme que o animal segue elegível e toque em "Confirmar remoção".',
          'Remover a suspensão não republica o animal: volte à aba Publicação se quiser divulgá-lo de novo.',
        ],
      },
      {
        id: 'historico',
        title: 'Consultar o histórico',
        steps: [
          s(
            'A aba "Histórico" lista cada mudança de situação, modalidade ou saúde, com o motivo, quem fez e quando.',
            'hist-aba',
          ),
          'Nada é apagado: correções aparecem como novos registros.',
        ],
      },
    ],
  },
  {
    id: 'adocoes',
    title: 'Pedidos de adoção',
    summary: 'Acompanhar quem se interessou pelos animais do portal.',
    topics: [
      {
        id: 'pedidos',
        title: 'Tratar um pedido de interesse',
        steps: [
          s(
            'Abra "Adoções" no menu. A aba "Solicitações de interesse" lista os pedidos enviados pelo formulário do portal; o filtro escolhe a situação.',
            'adoc-lista',
          ),
          s(
            'No cartão do pedido, use o botão principal para avançar: "Iniciar análise" e, depois, "Aprovar pedido".',
            'adoc-avancar',
          ),
          s('"Rejeitar pedido" fica ao lado e pede o motivo.', 'adoc-rejeitar'),
          s('Outras ações, como "Encerrar sem adoção", ficam em "Mais".', 'adoc-mais'),
          'Com o pedido aprovado, o gestor toca em "Registrar adoção com esta pessoa" (o voluntário, em "Enviar adoção para aprovação"), e a ficha abre com o formulário de adoção.',
        ],
        tips: [
          'Um animal pode ter vários pedidos. Quando a adoção é efetivada, os outros pedidos abertos do animal são encerrados.',
        ],
      },
      {
        id: 'efetivadas',
        title: 'Adoções efetivadas',
        steps: [
          s(
            'A aba "Adoções efetivadas" lista as adoções registradas, com data, quem registrou e quem confirmou. O gestor vê também o nome e o contato do adotante.',
            'adoc-efetivadas',
          ),
        ],
      },
    ],
  },
  {
    id: 'financeiro',
    title: 'Financeiro',
    summary: 'Doações, despesas, estornos e categorias.',
    topics: [
      {
        id: 'novo-lancamento',
        title: 'Registrar um lançamento',
        steps: [
          s('Abra "Financeiro" e toque em "Novo lançamento", no canto superior direito.', 'fin-novo'),
          s('Em Tipo, escolha doação em dinheiro, despesa ou doação material.', 'fin-tipo'),
          s('Escolha a categoria e a data (não pode ser futura) e descreva o lançamento.', 'fin-categoria'),
          s(
            'Digite o valor só com números: a vírgula fica fixa e os centavos entram pela direita. Para R$ 150,00, digite 1, 5, 0, 0, 0.',
            'fin-valor',
          ),
          s(
            'Despesa de um animal específico: marque "Vincular a um animal" e escolha-o na lista. Sem marcar, ela é uma despesa geral.',
            'fin-vincular',
          ),
          s(
            'Anexe comprovantes, se tiver (JPEG, PNG ou PDF). Gestor: toque em "Confirmar lançamento". Voluntário: toque em "Enviar para aprovação".',
            'fin-confirmar',
          ),
        ],
        tips: [
          'Gestor: o lançamento entra nos totais na hora. Voluntário: ele vai para Pendências e só entra nos totais depois da aprovação.',
          'Doação: o doador é opcional e só o gestor vê. Doação material pede quantidade, unidade e valor estimado, e não entra no saldo.',
        ],
      },
      {
        id: 'totais',
        title: 'Totais e lista do período',
        roles: ['manager'],
        steps: [
          s(
            'Escolha o período em "Início do período" e "Fim do período", ou toque em "Mês atual" ou "Todo o histórico".',
            'fin-periodo',
          ),
          s('Os totais mostram entradas, despesas e saldo do período inteiro.', 'fin-totais'),
          s(
            'A lista "Lançamentos do período" vem logo abaixo; o filtro Tipo muda só a lista, não os totais.',
            'fin-lista',
          ),
          s('Em "Como funciona?", abaixo do título, está a regra completa de cálculo.', 'fin-como'),
        ],
      },
      {
        id: 'estornar',
        title: 'Estornar um lançamento',
        roles: ['manager'],
        intro: 'Lançamentos confirmados não são editados nem apagados: o lançamento errado é estornado.',
        steps: [
          s('No lançamento, toque em "Estornar".', 'fin-estornar'),
          s('Informe a data e o motivo do estorno e toque em "Confirmar estorno".', 'estorno-dialogo'),
          'O lançamento original continua na lista com o selo "Estornado", e o estorno entra nos totais pela data do estorno. Se for o caso, registre o lançamento certo em seguida.',
        ],
      },
      {
        id: 'categorias',
        title: 'Categorias',
        roles: ['manager'],
        steps: [
          s('Toque na aba "Categorias".', 'cat-aba'),
          s('Escolha o tipo, digite o nome em "Nova categoria" e toque em "Adicionar".', 'cat-nova'),
          s(
            'Para renomear ou desativar, toque em "Editar" na categoria e depois em "Salvar". Categoria inativa não aceita novos lançamentos, mas os antigos continuam com ela.',
            'cat-editar',
          ),
        ],
      },
      {
        id: 'resumo',
        title: 'Resumo do período',
        roles: ['manager'],
        steps: [
          s(
            'A aba "Resumo" mostra entradas, saídas, resultado e saldo acumulado do período, além do que ficou fora do saldo (doações materiais e pendências).',
            'resumo-aba',
          ),
          'Para ver os valores por categoria ou levar para uma planilha, use Relatórios.',
        ],
      },
      {
        id: 'meus-lancamentos',
        title: 'Seus lançamentos',
        roles: ['volunteer'],
        steps: [
          s(
            'A lista mostra os lançamentos que você registrou e que o gestor já aprovou. Os que aguardam decisão ficam em Pendências.',
            'vol-fin-lista',
          ),
        ],
      },
    ],
  },
  {
    id: 'pendencias',
    title: 'Pendências',
    summary: 'Propostas que esperam a decisão do gestor.',
    topics: [
      {
        id: 'decidir',
        title: 'Decidir uma pendência',
        roles: ['manager'],
        steps: [
          s('Abra "Pendências". Cada cartão mostra o que foi proposto, por quem e quando.', 'pend-lista'),
          s('Toque em "Ver detalhes" para conferir tudo o que será efetivado.', 'pend-detalhes'),
          s('Toque em "Aprovar" para efetivar.', 'pend-aprovar'),
          s('Para recusar, toque em "Rejeitar", informe o motivo e toque em "Confirmar rejeição".', 'pend-rejeitar'),
          'A decisão fica registrada com o seu nome, e quem propôs vê o resultado.',
        ],
        tips: [
          'Se a ficha mudou depois da proposta, o sistema pede para conferir de novo antes de aprovar.',
          'Duas propostas incompatíveis para o mesmo animal (por exemplo, adoção e óbito) não podem ficar abertas ao mesmo tempo.',
        ],
      },
      {
        id: 'acompanhar',
        title: 'Acompanhar as suas propostas',
        roles: ['volunteer'],
        steps: [
          s(
            'Abra "Pendências" para ver as propostas que você enviou. O filtro Situação mostra pendentes, aprovadas, rejeitadas ou canceladas.',
            'vol-pend-lista',
          ),
          s(
            'Em "Ver detalhes", veja o que foi enviado e, se rejeitada, o motivo. Enviou algo errado? Enquanto estiver pendente, toque em "Cancelar pendência" e envie de novo.',
            'vol-pend-cancelar',
          ),
        ],
      },
    ],
  },
  {
    id: 'relatorios',
    title: 'Relatórios',
    roles: ['manager'],
    summary: 'Consultar números e exportar planilhas.',
    topics: [
      {
        id: 'gerar',
        title: 'Gerar e exportar um relatório',
        steps: [
          s(
            'Abra "Relatórios" e escolha o tipo: receitas e despesas por categoria, despesas por animal, adoções, animais por situação e espécie ou doações materiais.',
            'rel-tipo',
          ),
          s('Ajuste o período e os filtros. O resultado aparece abaixo.', 'rel-filtros'),
          s(
            'Toque em "Exportar CSV" para baixar a planilha com os mesmos filtros. Ela abre no Excel, no LibreOffice ou no Google Planilhas.',
            'rel-exportar',
          ),
        ],
      },
    ],
  },
  {
    id: 'equipe',
    title: 'Equipe',
    roles: ['manager'],
    summary: 'Convidar pessoas, mudar perfis e desativar acessos.',
    topics: [
      {
        id: 'convidar',
        title: 'Convidar uma pessoa',
        steps: [
          s('Abra "Equipe" e toque em "Convidar integrante".', 'eq-convidar'),
          s('Informe o nome, o e-mail e o perfil (gestor ou voluntário) e toque em "Enviar convite".', 'eq-convite'),
          'A pessoa recebe um e-mail com o link para criar a senha. Enquanto não criar, o cartão mostra o convite como "Pendente".',
        ],
      },
      {
        id: 'perfil-desativar',
        title: 'Mudar perfil ou desativar',
        steps: [
          s('Toque em "Editar" para mudar o nome ou o perfil e depois em "Salvar".', 'eq-editar'),
          s(
            'Toque em "Desativar" para cortar o acesso de quem saiu da equipe e confirme. O histórico da pessoa é preservado, e "Reativar" devolve o acesso.',
            'eq-desativar',
          ),
        ],
        tips: ['O sistema não deixa desativar nem rebaixar o último gestor ativo.'],
      },
    ],
  },
  {
    id: 'auditoria',
    title: 'Auditoria',
    roles: ['manager'],
    summary: 'Quem fez o quê, e quando.',
    topics: [
      {
        id: 'consultar-auditoria',
        title: 'Consultar a auditoria',
        steps: [
          s(
            'Abra "Auditoria" e filtre por período (De e Até), autor e tipo de registro; os filtros valem assim que você escolhe.',
            'aud-filtros',
          ),
          s(
            'Cada cartão mostra a operação, o autor, a data e o que mudou. Quando a operação é de um animal, "Abrir ficha" leva direto a ele.',
            'aud-cartao',
          ),
        ],
        tips: ['Nenhum registro da auditoria pode ser alterado ou apagado.'],
      },
    ],
  },
  {
    id: 'configuracoes',
    title: 'Configurações',
    roles: ['manager'],
    summary: 'Dados da instituição, portal público e aparência.',
    topics: [
      {
        id: 'gerais',
        title: 'Configurações gerais',
        steps: [
          s(
            'Abra "Configurações". Na aba "Configurações gerais", preencha nome, descrição, contatos, logotipo e cores da instituição.',
            'cfg-identidade',
          ),
          s(
            'Em "Portal público", ligue ou desligue o portal e cada seção: sobre, como ajudar, vitrine, formulário de interesse, WhatsApp, transparência e indicadores.',
            'cfg-portal',
          ),
          'Toque em "Salvar configurações gerais". O botão aparece na barra de salvar enquanto houver alterações não salvas.',
        ],
        tips: ['Desligar o portal tira do ar todas as páginas públicas, mas a equipe continua usando o painel.'],
      },
      {
        id: 'capa',
        title: 'Modelo e capa do portal',
        steps: [
          s('Toque na aba "Modelo e capa".', 'cfg-capa-aba'),
          s(
            'Escolha o modelo da página inicial do portal (Clássico ou Compacto), a frase de abertura e a capa: foto em destaque, capa padrão ou uma foto já pública da vitrine.',
            'cfg-capa',
          ),
          'Toque em "Salvar modelo e capa" e abra o portal para conferir.',
        ],
      },
    ],
  },
];

export const FAQ: Faq[] = [
  {
    q: 'Registrei uma doação e o saldo não mudou. Por quê?',
    a: 'Se você é voluntário, o lançamento está em Pendências e só entra no saldo depois da aprovação. Doações materiais nunca entram no saldo. Confira também se o período escolhido inclui a data do lançamento.',
  },
  {
    q: 'O animal sumiu do portal. O que aconteceu?',
    a: 'O animal sai da vitrine quando é adotado, arquivado, tem óbito comunicado ou confirmado, ou fica com condição de saúde grave. Também some se o portal ou a vitrine forem desligados em Configurações. A aba Publicação da ficha mostra o motivo.',
  },
  {
    q: 'Lancei um valor errado. Como corrijo?',
    a: 'Lançamentos confirmados não são editados: o gestor estorna o lançamento errado e registra o certo. Se ainda estiver em Pendências, cancele a proposta (voluntário) ou rejeite (gestor) e registre de novo.',
  },
  {
    q: 'Por que não consigo aprovar uma pendência?',
    a: 'A ficha do animal pode ter mudado depois da proposta, ou já existe outra decisão incompatível para o mesmo animal. Abra "Ver detalhes" e leia o aviso.',
    roles: ['manager'],
  },
  {
    q: 'Esqueci a senha. E agora?',
    a: 'Na tela de login, toque em "Esqueci minha senha" e siga o link enviado ao seu e-mail. Se o e-mail não chegar, olhe a caixa de spam ou peça ao gestor para conferir o seu cadastro.',
  },
  {
    q: 'Uma pessoa saiu da equipe. Apago a conta dela?',
    a: 'Não é preciso apagar: desative em Equipe. O acesso é cortado na hora e o histórico do que ela fez continua preservado.',
    roles: ['manager'],
  },
  {
    q: 'Outra pessoa salvou a ficha enquanto eu editava. Perdi o que fiz?',
    a: 'O sistema avisa e não sobrescreve a alteração da outra pessoa. Recarregue a ficha, confira o que mudou e refaça a sua alteração.',
  },
  {
    q: 'O sistema funciona sem internet?',
    a: 'Não. Ele abre como aplicativo, mas precisa de conexão para mostrar e gravar os dados. Sem internet, ele avisa, e nada é gravado pela metade.',
  },
  {
    q: 'Quem vê os dados dos adotantes e doadores?',
    a: 'Só o gestor. Voluntários e visitantes do portal não veem nome nem contato de adotantes e doadores.',
  },
];

// ---- Adaptação ao dispositivo ------------------------------------------------------------------

const VERBS: Array<[RegExp, string]> = [
  [/\bToque\b/g, 'Clique'],
  [/\btoque\b/g, 'clique'],
  [/\btoca\b/g, 'clica'],
  [/\btocar\b/g, 'clicar'],
];

/** Texto para o dispositivo: versão própria quando houver; senão, o verbo do celular trocado. */
export function adapt(text: DeviceText, device: Device): string {
  if (typeof text !== 'string') return text[device];
  return device === 'celular' ? text : VERBS.reduce((t, [re, to]) => t.replace(re, to), text);
}

export const stepText = (step: Step): DeviceText => (typeof step === 'object' && 'text' in step ? step.text : step);
export const stepShot = (step: Step): ShotId | undefined =>
  typeof step === 'object' && 'text' in step ? step.shot : undefined;

const visible = (roles: Role[] | undefined, role: Role) => !roles || roles.includes(role);

/** Seções e tópicos que o perfil usa; seções sem tópico visível ficam de fora. */
export function manualFor(role: Role): Section[] {
  return MANUAL.filter((sec) => visible(sec.roles, role))
    .map((sec) => ({ ...sec, topics: sec.topics.filter((t) => visible(t.roles, role)) }))
    .filter((sec) => sec.topics.length > 0);
}

export function faqFor(role: Role): Faq[] {
  return FAQ.filter((f) => visible(f.roles, role));
}

/** Imagens citadas pelo perfil, para conferir que existem nos dois dispositivos. */
export function shotsFor(role: Role): ShotId[] {
  return manualFor(role).flatMap((sec) =>
    sec.topics.flatMap((t) => (t.steps ?? []).map(stepShot).filter((id): id is ShotId => id !== undefined)),
  );
}

export const shotSize = (device: Device, id: ShotId) => FIGURES[device][id];
