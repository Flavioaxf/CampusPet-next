// Conteúdo do manual de uso (B-43). Texto para quem nunca usou o sistema: passos curtos, na ordem
// da tela, com os nomes exatos dos botões. As imagens são capturas com dados fictícios da
// demonstração e ficam em /ajuda (fora do cache da PWA; ver src/pwa/sw-routing.ts).
import { FIGURES, type FigureId } from './figures';

/** Mesmo tipo de `@/features/auth/profile`; repetido aqui porque o teste das imagens roda em Node, sem os atalhos `@/`. */
type Role = 'manager' | 'volunteer';

export type ManualFigure = { id: FigureId; alt: string; caption?: string };

export type Topic = {
  id: string;
  title: string;
  /** Perfis que veem o tópico; sem valor, os dois. */
  roles?: Role[];
  intro?: string;
  steps?: string[];
  figures?: ManualFigure[];
  tips?: string[];
};

export type Section = {
  id: string;
  title: string;
  roles?: Role[];
  summary: string;
  topics: Topic[];
};

export type Faq = { q: string; a: string; roles?: Role[] };

export const MANUAL: Section[] = [
  {
    id: 'primeiros-passos',
    title: 'Primeiros passos',
    summary: 'Entrar, instalar no celular e se localizar nas telas.',
    topics: [
      {
        id: 'entrar',
        title: 'Entrar no sistema',
        steps: [
          'Abra o endereço do sistema no navegador e toque em "Entrar" (ou vá direto à tela de login).',
          'Digite o e-mail e a senha da sua conta e toque em "Entrar".',
          'Esqueceu a senha? Toque em "Esqueci minha senha", informe o e-mail e siga o link que chegar na caixa de entrada.',
          'Recebeu um convite por e-mail? Abra o link do convite e crie a sua senha: no mínimo 10 caracteres, com letras e números.',
        ],
        figures: [{ id: 'login', alt: 'Tela de login com os campos E-mail e Senha e o botão Entrar.' }],
        tips: ['Por segurança, a conta é pessoal. Não compartilhe a senha com outras pessoas da equipe.'],
      },
      {
        id: 'navegar',
        title: 'Menu e conta',
        steps: [
          'No celular, toque no botão de três linhas, no canto superior esquerdo, para abrir o menu com todas as telas.',
          'No computador, o menu fica sempre visível à esquerda.',
          'O botão redondo com as suas iniciais, no canto superior direito do celular, mostra o seu nome, o seu perfil e o botão "Sair".',
          'Ajuda (esta página) fica no fim do menu.',
        ],
        figures: [
          {
            id: 'menu',
            alt: 'Menu aberto no celular com as telas Visão geral, Animais, Adoções, Financeiro e outras.',
          },
          { id: 'conta', alt: 'Painel da conta aberto, com nome, perfil e o botão Sair.' },
        ],
      },
      {
        id: 'instalar',
        title: 'Instalar no celular',
        steps: [
          'Android (Chrome): abra o sistema, toque em "Instalar aplicativo" no menu ou no aviso do navegador e confirme.',
          'iPhone (Safari): toque em Compartilhar e depois em "Adicionar à Tela de Início".',
          'O ícone aparece na tela inicial e abre o sistema em tela cheia.',
        ],
        tips: ['O sistema precisa de internet para funcionar. Sem conexão, ele avisa e não grava nada pela metade.'],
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
          '"Precisa de atenção" lista o que espera alguém: animais em condição grave, propostas aguardando decisão (óbito, adoção, publicação e lançamentos) e pedidos de interesse novos, em análise ou aprovados sem adoção registrada. O botão de cada item leva direto ao que precisa ser feito.',
          '"Resumo do mês" mostra entradas, despesas e saldo do mês. Para ver outro mês, escolha na lista ao lado do título (no computador, use as setas).',
          '"Situação de hoje" conta os animais em acompanhamento, os publicados no portal e as adoções.',
          'Os atalhos do topo levam ao cadastro de um animal novo e ao portal público (quando o portal está ligado).',
        ],
        figures: [{ id: 'visao-geral', alt: 'Visão geral com as seções Precisa de atenção e Resumo do mês.' }],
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
          'Abra "Animais" no menu.',
          'Digite parte do nome em "Nome ou identificação". A lista atualiza quando você para de digitar (ou ao tocar Enter).',
          'Use os filtros Espécie e Situação: eles valem assim que você escolhe.',
          'Em Registros, escolha Ativos (padrão), Arquivados ou Todos. "Limpar filtros" volta à lista inicial.',
          'Toque no nome do animal para abrir a ficha.',
        ],
        figures: [{ id: 'animais', alt: 'Lista de animais com busca, filtros e cartões com nome, espécie e selos.' }],
      },
      {
        id: 'cadastrar',
        title: 'Cadastrar um animal',
        steps: [
          'Em "Animais", toque em "Cadastrar animal".',
          'Preencha "Nome ou identificação provisória" (por exemplo, "Gato do bloco B") e a espécie. Os campos com asterisco são os únicos obrigatórios.',
          'Complete o que souber: sexo, data de nascimento (exata ou aproximada), pelagem, data de entrada, modalidade de acolhimento, condição de saúde, localização descritiva e observações internas.',
          'Toque em "Cadastrar". Para já enviar fotos, use "Cadastrar e adicionar fotos".',
        ],
        figures: [{ id: 'animal-novo', alt: 'Formulário de cadastro de animal com nome, espécie e demais campos.' }],
        tips: [
          'Cadastrar não publica o animal no portal. A divulgação é feita depois, na aba Publicação.',
          'Localização descritiva e observações internas nunca são publicadas. Mesmo assim, evite endereços completos.',
        ],
      },
      {
        id: 'ficha',
        title: 'A ficha do animal',
        intro: 'A ficha reúne tudo sobre o animal, em abas que deslizam para o lado no celular.',
        steps: [
          'Dados: as informações do cadastro. "Editar dados", no topo, abre o formulário.',
          'Saúde: vacinas, vermífugos, peso, castração, consultas e tratamentos.',
          'Fotos: as fotos internas, de onde saem as fotos do portal.',
          'Publicação: o que aparece na vitrine do portal.',
          'Situação e adoção: adoção, óbito e suspensão.',
          'Histórico: todas as mudanças, com quem fez e quando.',
          'Custos (só gestor): as despesas ligadas ao animal.',
        ],
        figures: [{ id: 'ficha', alt: 'Topo da ficha do animal com o botão Editar dados e a linha de abas.' }],
      },
      {
        id: 'editar',
        title: 'Editar os dados',
        steps: [
          'Na ficha, toque em "Editar dados", no canto superior direito.',
          'Altere o que precisar. Se mudar a modalidade de acolhimento ou a condição de saúde, informe o motivo: ele fica no histórico.',
          'Toque em "Salvar alterações". Para desistir, toque em "Cancelar".',
        ],
        tips: [
          'Se outra pessoa salvou a ficha enquanto você editava, o sistema avisa e não sobrescreve. Recarregue e refaça a alteração.',
        ],
      },
      {
        id: 'arquivar',
        title: 'Arquivar e restaurar',
        roles: ['manager'],
        steps: [
          'Arquivar tira o animal das listas do dia a dia e do portal, sem apagar nada.',
          'Na aba Dados, vá até o fim e toque em "Arquivar registro". Informe o motivo e toque em "Confirmar arquivamento".',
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
          'Na ficha, abra a aba Saúde e toque em "Registrar evento".',
          'Em Tipo, escolha vacinação, vermifugação, pesagem, castração, consulta ou tratamento.',
          'Informe a data e os campos do tipo escolhido (por exemplo, o nome da vacina e a data da próxima dose).',
          'Toque em "Registrar". O cuidado aparece na lista, do mais recente para o mais antigo.',
        ],
        figures: [
          { id: 'saude', alt: 'Aba Saúde com o botão Registrar evento e a lista de cuidados.' },
          { id: 'saude-novo', alt: 'Formulário de novo evento de saúde com tipo, data e detalhes.' },
        ],
        tips: ['O sistema não diagnostica nem prescreve, e o prontuário nunca é publicado.'],
      },
      {
        id: 'corrigir-evento',
        title: 'Corrigir um registro',
        steps: [
          'No cuidado errado, toque em "Corrigir".',
          'Ajuste os campos, informe o motivo da correção e toque em "Salvar correção".',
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
          'Na ficha, abra a aba Fotos e toque no campo "Adicionar fotografia interna".',
          'Escolha uma foto JPEG ou PNG. No celular, dá para escolher da galeria ou tirar a foto na hora.',
          'O sistema reduz a imagem e remove a localização e outros dados do aparelho antes do envio.',
        ],
        figures: [{ id: 'fotos', alt: 'Aba Fotos com o campo de envio e a grade de fotos.' }],
        tips: ['As fotos internas só aparecem no portal se forem escolhidas na aba Publicação.'],
      },
      {
        id: 'remover-foto',
        title: 'Retirar uma foto',
        roles: ['manager'],
        steps: [
          'Na foto, toque em "Retirar foto" e informe só o motivo (por exemplo, "foto enviada por engano").',
          'Toque em "Retirar foto definitivamente". A foto sai da ficha e do portal e não pode ser recuperada.',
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
          'Na ficha, abra a aba Publicação.',
          'Gestor: toque em "Editar publicação". Voluntário: toque em "Propor publicação".',
          'Preencha "Nome público" e "Descrição pública". Não inclua localização, detalhes de saúde nem dados pessoais.',
          'Em "Fotos públicas", marque as fotos que vão para a vitrine.',
          'Gestor: toque em "Salvar publicação". Voluntário: toque em "Enviar para aprovação"; a proposta vai para Pendências.',
        ],
        figures: [{ id: 'publicacao', alt: 'Aba Publicação com a situação da publicação e o botão de editar.' }],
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
          'Na ficha, abra a aba "Situação e adoção".',
          'Gestor: toque em "Registrar adoção". Voluntário: toque em "Propor adoção".',
          'Em Origem, escolha um pedido de interesse aprovado ou "Adoção externa ao portal". Depois informe a data de efetivação e o nome e o contato do adotante.',
          'Gestor: toque em "Confirmar adoção". Voluntário: toque em "Enviar para aprovação".',
        ],
        figures: [{ id: 'situacao', alt: 'Aba Situação e adoção com os botões de adoção e óbito.' }],
        tips: [
          'Também dá para começar pelo pedido, em Adoções: o botão do pedido aprovado abre este formulário já com a origem escolhida.',
          'Depois do envio, o nome e o contato do adotante só aparecem para o gestor: nem quem enviou a proposta volta a vê-los.',
        ],
      },
      {
        id: 'obito',
        title: 'Registrar um óbito',
        steps: [
          'Na aba "Situação e adoção", o gestor toca em "Registrar óbito"; o voluntário, em "Comunicar óbito".',
          'Informe a data do óbito (não pode ser futura) e, se souber, a causa.',
          'Gestor: toque em "Confirmar óbito". Voluntário: toque em "Enviar para aprovação". Quando o voluntário comunica, o animal sai do portal na hora, por precaução, até o gestor decidir.',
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
          'A aba Histórico lista cada mudança de situação, modalidade ou saúde, com o motivo, quem fez e quando.',
          'Nada é apagado: correções aparecem como novos registros.',
        ],
        figures: [{ id: 'historico', alt: 'Aba Histórico com mudanças, motivos e autores.' }],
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
          'Abra "Adoções" no menu. A aba "Solicitações de interesse" lista os pedidos enviados pelo formulário do portal.',
          'Cada cartão mostra o contato, o animal, a mensagem e a situação do pedido.',
          'Use o botão principal para avançar: "Iniciar análise" e depois "Aprovar pedido".',
          '"Rejeitar pedido" fica ao lado. Outras ações, como "Encerrar sem adoção", ficam em "Mais".',
          'Com o pedido aprovado, o gestor toca em "Registrar adoção com esta pessoa" (o voluntário, em "Enviar adoção para aprovação"), e a ficha abre com o formulário de adoção.',
        ],
        figures: [{ id: 'adocoes', alt: 'Pedidos de interesse com contato, animal, situação e botões de ação.' }],
        tips: [
          'Um animal pode ter vários pedidos. Quando a adoção é efetivada, os outros pedidos abertos do animal são encerrados.',
        ],
      },
      {
        id: 'efetivadas',
        title: 'Adoções efetivadas',
        steps: [
          'A aba "Adoções efetivadas" lista as adoções já registradas, com data, quem registrou e quem confirmou.',
          'O gestor vê também o nome e o contato do adotante.',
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
          'Abra "Financeiro" e toque em "Novo lançamento".',
          'Escolha o tipo: doação em dinheiro, despesa ou doação material.',
          'Escolha a categoria e a data (não pode ser futura). Descreva o lançamento e, se for o caso, a forma de pagamento.',
          'Digite o valor só com números: a vírgula fica fixa e os centavos entram pela direita. Para R$ 150,00, digite 1, 5, 0, 0, 0.',
          'Despesa de um animal específico: marque "Vincular a um animal" e escolha-o na lista. Sem marcar, ela é uma despesa geral.',
          'Doação: o doador é opcional e só o gestor vê. Doação material pede quantidade, unidade e valor estimado.',
          'Anexe comprovantes, se tiver (JPEG, PNG ou PDF). Gestor: toque em "Confirmar lançamento". Voluntário: toque em "Enviar para aprovação".',
        ],
        figures: [{ id: 'financeiro-novo', alt: 'Formulário de novo lançamento com o valor R$ 150,00 preenchido.' }],
        tips: [
          'Gestor: o lançamento entra nos totais na hora.',
          'Voluntário: o lançamento vai para Pendências e só entra nos totais depois da aprovação do gestor.',
          'Doação material registra o que foi doado e um valor estimado, mas não entra no saldo.',
        ],
      },
      {
        id: 'totais',
        title: 'Totais e lista do período',
        roles: ['manager'],
        steps: [
          'Escolha o período em "Início do período" e "Fim do período", ou toque em "Mês atual" ou "Todo o histórico".',
          'Os totais mostram entradas, despesas e saldo do período inteiro.',
          'A lista "Lançamentos do período" vem logo abaixo; o filtro Tipo muda só a lista, não os totais.',
          'Em "Como funciona?", abaixo do título, está a regra completa de cálculo.',
        ],
        figures: [{ id: 'financeiro', alt: 'Financeiro com período, totais e lista de lançamentos.' }],
      },
      {
        id: 'estornar',
        title: 'Estornar um lançamento',
        roles: ['manager'],
        steps: [
          'Lançou errado? Lançamentos confirmados não são editados nem apagados: eles são estornados.',
          'No lançamento, toque em "Estornar", informe a data e o motivo do estorno e toque em "Confirmar estorno".',
          'O lançamento original continua na lista com o selo "Estornado", e o estorno entra nos totais pela data do estorno.',
          'Se for o caso, registre o lançamento certo em seguida.',
        ],
      },
      {
        id: 'categorias',
        title: 'Categorias',
        roles: ['manager'],
        steps: [
          'Na aba Categorias, escolha o tipo, digite o nome em "Nova categoria" e toque em "Adicionar".',
          'Para renomear ou desativar, toque em "Editar" na categoria e depois em "Salvar".',
          'Categoria inativa não aceita novos lançamentos, mas os antigos continuam com ela.',
        ],
        figures: [{ id: 'categorias', alt: 'Aba Categorias com os grupos de doações e de despesas.' }],
      },
      {
        id: 'resumo',
        title: 'Resumo por categoria',
        roles: ['manager'],
        steps: [
          'A aba Resumo mostra, para o período escolhido, entradas, saídas, resultado e saldo acumulado, além do que ficou fora do saldo (doações materiais e pendências).',
          'Para ver os valores por categoria ou levar para uma planilha, use Relatórios.',
        ],
      },
      {
        id: 'meus-lancamentos',
        title: 'Seus lançamentos',
        roles: ['volunteer'],
        steps: [
          'A lista mostra os lançamentos que você registrou e que o gestor já aprovou.',
          'Os que aguardam decisão ficam em Pendências.',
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
          'Abra "Pendências". Cada cartão mostra o que foi proposto, por quem e quando.',
          'Toque em "Ver detalhes" para conferir tudo o que será efetivado.',
          'Toque em "Aprovar" para efetivar. Para recusar, toque em "Rejeitar", informe o motivo e toque em "Confirmar rejeição".',
          'A decisão fica registrada com o seu nome, e quem propôs vê o resultado.',
        ],
        figures: [
          { id: 'pendencias', alt: 'Lista de pendências com tipo, animal, autor e botão Ver detalhes.' },
          { id: 'pendencia-detalhe', alt: 'Detalhes de uma pendência com os botões Aprovar e Rejeitar.' },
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
          'Abra "Pendências" para ver as propostas que você enviou e a situação de cada uma: pendente, aprovada, rejeitada ou cancelada.',
          'Em "Ver detalhes", veja o que foi enviado e, se rejeitada, o motivo.',
          'Enviou algo errado? Enquanto estiver pendente, abra "Ver detalhes", toque em "Cancelar pendência" e envie de novo.',
        ],
        figures: [
          { id: 'vol-pendencias', alt: 'Pendências do voluntário com as propostas enviadas e suas situações.' },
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
          'Abra "Relatórios" e escolha o tipo: receitas e despesas por categoria, despesas por animal, adoções, animais por situação e espécie ou doações materiais.',
          'Ajuste o período e os filtros. O resultado aparece abaixo.',
          'Toque em "Exportar CSV" para baixar a planilha com os mesmos filtros. Ela abre no Excel, no LibreOffice ou no Google Planilhas.',
        ],
        figures: [{ id: 'relatorios', alt: 'Relatórios com tipo, período, filtros e o botão Exportar CSV.' }],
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
          'Abra "Equipe" e toque em "Convidar integrante".',
          'Informe o nome, o e-mail e o perfil (gestor ou voluntário) e toque em "Enviar convite".',
          'A pessoa recebe um e-mail com o link para criar a senha. Enquanto não criar, o cartão mostra o convite como "Pendente".',
        ],
        figures: [{ id: 'equipe', alt: 'Equipe com os integrantes, perfis e botões Editar e Desativar.' }],
      },
      {
        id: 'perfil-desativar',
        title: 'Mudar perfil ou desativar',
        steps: [
          'Toque em "Editar" para mudar o nome ou o perfil e depois em "Salvar".',
          'Toque em "Desativar" para cortar o acesso de quem saiu da equipe e confirme. O histórico da pessoa é preservado, e "Reativar" devolve o acesso.',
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
          'Abra "Auditoria". Cada cartão mostra a operação, o autor, a data e o que mudou.',
          'Filtre por período (De e Até), autor e tipo de registro; os filtros valem assim que você escolhe.',
          'Quando a operação é de um animal, "Abrir ficha" leva direto a ele.',
        ],
        figures: [{ id: 'auditoria', alt: 'Auditoria com filtros e cartões de operações.' }],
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
          'Abra "Configurações". Na aba "Configurações gerais", preencha nome, descrição, contatos, logotipo e cores da instituição.',
          'Em "Portal público", ligue ou desligue o portal e cada seção: sobre, como ajudar, vitrine, formulário de interesse, WhatsApp, transparência e indicadores.',
          'Toque em "Salvar configurações gerais". Enquanto houver alterações não salvas, a barra de salvar fica visível.',
        ],
        figures: [{ id: 'configuracoes', alt: 'Configurações gerais com identidade e seções do portal.' }],
        tips: ['Desligar o portal tira do ar todas as páginas públicas, mas a equipe continua usando o painel.'],
      },
      {
        id: 'capa',
        title: 'Modelo e capa do portal',
        steps: [
          'Na aba "Modelo e capa", escolha o modelo da página inicial do portal (Clássico ou Compacto) e a frase de abertura.',
          'Escolha a capa: foto em destaque, capa padrão ou uma foto já pública da vitrine, e ajuste o enquadramento.',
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

const visible = (roles: Role[] | undefined, role: Role) => !roles || roles.includes(role);

/** Seções e tópicos que o perfil usa; seções sem tópico visível ficam de fora. */
export function manualFor(role: Role): Section[] {
  return MANUAL.filter((s) => visible(s.roles, role))
    .map((s) => ({ ...s, topics: s.topics.filter((t) => visible(t.roles, role)) }))
    .filter((s) => s.topics.length > 0);
}

export function faqFor(role: Role): Faq[] {
  return FAQ.filter((f) => visible(f.roles, role));
}

/** Figuras usadas pelo perfil, para conferir que todas existem. */
export function figuresFor(role: Role): FigureId[] {
  return manualFor(role).flatMap((s) => s.topics.flatMap((t) => (t.figures ?? []).map((f) => f.id)));
}

export const figureSize = (id: FigureId) => FIGURES[id];
