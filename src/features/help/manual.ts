// Conteúdo do manual de uso (B-43, B-44, B-45). Texto para quem nunca usou o sistema: uma ação por
// passo (um campo, um filtro ou um botão), na ordem da tela, com os nomes exatos, inclusive o botão de
// salvar. Campos opcionais da mesma natureza ("preencha o que souber") ficam num passo só. Cada passo com ação aponta para uma imagem da tela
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
          s('Na tela "Entrar" do sistema, digite o e-mail da sua conta em "E-mail".', 'login-email'),
          s('Em "Senha", digite a sua senha.', 'login-senha'),
          s('Toque em "Entrar".', 'login-entrar'),
        ],
        tips: ['A conta é pessoal. Não compartilhe a senha com outras pessoas da equipe.'],
      },
      {
        id: 'esqueci-senha',
        title: 'Esqueci a senha',
        steps: [
          s('Na tela "Entrar", toque em "Esqueci minha senha".', 'login-esqueci'),
          s('Digite o e-mail da sua conta no campo "E-mail".', 'esqueci-email'),
          s('Toque em "Enviar instruções".', 'esqueci-enviar'),
          'Abra o e-mail que chegar e toque no link para criar uma senha nova.',
        ],
        tips: ['Não chegou? Olhe a caixa de spam ou peça ao gestor para conferir o seu cadastro.'],
      },
      {
        id: 'convite',
        title: 'Primeiro acesso por convite',
        steps: [
          'Abra o e-mail de convite e toque no link.',
          'Crie a sua senha: no mínimo 10 caracteres, com letras e números.',
          'Digite a mesma senha em "Confirmar senha".',
          'Toque em "Salvar senha". Depois disso, você já entra direto no painel.',
        ],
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
              'Android (Chrome): abra o menu do navegador (três pontinhos) e toque em "Instalar aplicativo" ou "Adicionar à tela inicial". Confirme.',
            computador:
              'Chrome ou Edge: clique no ícone de instalar, no fim da barra de endereço, ou em "Instalar aplicativo", no menu do navegador. Confirme.',
          },
          {
            celular: 'iPhone (Safari): toque em Compartilhar e depois em "Adicionar à Tela de Início". Confirme.',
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
            '"Precisa de atenção" lista o que espera alguém: animais em condição grave, propostas aguardando decisão e pedidos de interesse novos, em análise ou aprovados sem adoção.',
            'painel-atencao',
          ),
          s(
            'Toque no botão ao lado de um item ("Revisar", "Decidir", "Analisar"…) para ir direto ao que precisa ser feito.',
            'painel-item',
          ),
          s(
            {
              celular:
                '"Resumo do mês" mostra entradas, despesas e saldo. Para ver outro mês, escolha na lista ao lado do título.',
              computador:
                '"Resumo do mês" mostra entradas, despesas e saldo. Para ver outro mês, use as setas ao lado do título.',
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
            { celular: 'Abra o menu e toque em "Animais".', computador: 'Clique em "Animais", no menu à esquerda.' },
            'animais-menu',
          ),
          s(
            'Digite parte do nome em "Nome ou identificação". A lista atualiza quando você para de digitar (ou ao apertar Enter).',
            'animais-busca',
          ),
          s('Para filtrar por espécie, escolha em "Espécie". O filtro vale assim que você escolhe.', 'animais-especie'),
          s('Para filtrar pela situação do animal, escolha em "Situação".', 'animais-situacao'),
          s('Em "Registros", escolha Ativos (padrão), Arquivados ou Todos.', 'animais-registros'),
          s('Para voltar à lista inicial, toque em "Limpar filtros".', 'animais-limpar'),
          s('Toque no nome do animal para abrir a ficha.', 'animais-abrir'),
        ],
      },
      {
        id: 'cadastrar',
        title: 'Cadastrar um animal',
        steps: [
          s('Em "Animais", toque em "Cadastrar animal", no canto superior direito.', 'animais-cadastrar'),
          s(
            'Digite em "Nome ou identificação provisória" como a equipe conhece o animal (por exemplo, "Gato do bloco B").',
            'animal-nome',
          ),
          s(
            'Em "Espécie", escolha cão, gato ou outra. Esses dois campos, com asterisco, são os únicos obrigatórios.',
            'animal-especie',
          ),
          s(
            'Preencha o que souber: sexo, pelagem, data de nascimento (exata ou aproximada) e data de entrada.',
            'animal-dados',
          ),
          s('Em "Modalidade de acolhimento", escolha como o animal é acolhido.', 'animal-modalidade'),
          s('Em "Condição de saúde", escolha como o animal está.', 'animal-condicao'),
          s('Se quiser, descreva onde o animal costuma ficar em "Localização descritiva".', 'animal-localizacao'),
          s('Se quiser, anote o que a equipe precisa saber em "Observações internas".', 'animal-observacoes'),
          s('No fim do formulário, toque em "Cadastrar".', 'animal-salvar'),
        ],
        tips: [
          'Para já enviar fotos, toque em "Cadastrar e adicionar fotos": a ficha abre direto na aba Fotos.',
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
          s('Altere os campos que precisar.', 'ficha-form'),
          s(
            'Mudou a modalidade de acolhimento ou a condição de saúde? Explique o motivo em "Motivo da alteração de situação": ele fica no histórico.',
            'ficha-motivo',
          ),
          s('No fim do formulário, toque em "Salvar alterações".', 'ficha-salvar'),
        ],
        tips: [
          'Para desistir sem salvar, toque em "Cancelar", ao lado de "Salvar alterações".',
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
          s('Explique por que o registro está sendo arquivado no campo "Motivo".', 'arquivar-motivo'),
          s('Toque em "Confirmar arquivamento".', 'arquivar-confirmar'),
          s(
            'Para trazer um animal de volta, na tela "Animais", escolha "Arquivados" em "Registros".',
            'restaurar-registros',
          ),
          s('Toque no nome do animal para abrir a ficha.', 'restaurar-abrir'),
          s('No topo da ficha, toque em "Restaurar do arquivo".', 'restaurar-botao'),
          s('Na janela, explique em "Motivo" por que o registro volta.', 'restaurar-motivo'),
          s('Toque em "Confirmar restauração".', 'restaurar-confirmar'),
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
          s('Em "Tipo", escolha vacinação, vermifugação, pesagem, castração, consulta ou tratamento.', 'saude-tipo'),
          s('Em "Data", informe quando o cuidado foi feito (não pode ser futura).', 'saude-data'),
          s(
            'Preencha os campos do tipo escolhido. Na vacinação, por exemplo, o nome da vacina e a data da próxima dose.',
            'saude-campos',
          ),
          s('Toque em "Registrar".', 'saude-registrar'),
        ],
        tips: ['O sistema não diagnostica nem prescreve, e o prontuário nunca é publicado.'],
      },
      {
        id: 'corrigir-evento',
        title: 'Corrigir um registro',
        steps: [
          s('No cuidado errado, toque em "Corrigir".', 'saude-corrigir'),
          s('Ajuste os campos que estavam errados.', 'saude-correcao-campos'),
          s('Em "Motivo da correção", explique o que estava errado.', 'saude-correcao-motivo'),
          s('Toque em "Salvar correção".', 'saude-correcao-salvar'),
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
            'Em "Motivo", escreva só o motivo (por exemplo, "foto enviada por engano"), sem descrever a foto.',
            'retirar-motivo',
          ),
          s(
            'Toque em "Retirar foto definitivamente". A foto sai da ficha e do portal e não pode ser recuperada.',
            'retirar-confirmar',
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
            'Na ficha, toque na aba "Publicação". Ela mostra se o animal está publicado e se pode ser exposto.',
            'pub-aba',
          ),
          s('Gestor: toque em "Editar publicação". Voluntário: toque em "Propor publicação".', 'pub-editar'),
          s('Em "Exposição", marque "Disponível para adoção".', 'pub-disponivel'),
          s('Marque também "Publicar no portal".', 'pub-publicar'),
          s('Em "Nome público", escreva o nome que os visitantes vão ver.', 'pub-nome'),
          s('Confira espécie, sexo, faixa etária e pelagem: é o que aparece no perfil público.', 'pub-dados'),
          s(
            'Em "Descrição pública", conte como o animal é. Não inclua localização, detalhes de saúde nem dados pessoais.',
            'pub-descricao',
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
          s('Em "Origem", escolha um pedido de interesse aprovado ou "Adoção externa ao portal".', 'adocao-origem'),
          s('Em "Nome do adotante", digite o nome de quem adotou.', 'adocao-nome'),
          s('Em "Contato do adotante", digite o telefone ou o e-mail.', 'adocao-contato'),
          s('Em "Data de efetivação", informe o dia da adoção.', 'adocao-data'),
          s('Gestor: toque em "Confirmar adoção". Voluntário: toque em "Enviar para aprovação".', 'adocao-confirmar'),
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
          s('Em "Data do óbito", informe o dia (não pode ser futura).', 'obito-data'),
          s('Se souber, escreva a causa em "Causa (se conhecida)".', 'obito-causa'),
          s('Gestor: toque em "Confirmar óbito". Voluntário: toque em "Enviar para aprovação".', 'obito-confirmar'),
          'Quando o voluntário comunica, o animal sai do portal na hora, por precaução, até o gestor decidir.',
        ],
      },
      {
        id: 'suspensao',
        title: 'Remover a suspensão preventiva',
        roles: ['manager'],
        steps: [
          'Se um óbito comunicado for rejeitado, o animal continua fora do portal até o gestor revisar.',
          'Na aba "Situação e adoção", toque em "Remover suspensão preventiva".',
          'Confirme que o animal segue elegível e toque em "Confirmar remoção".',
          'Remover a suspensão não republica o animal: volte à aba Publicação se quiser divulgá-lo de novo.',
        ],
      },
      {
        id: 'historico',
        title: 'Consultar o histórico',
        steps: [
          s('Na ficha, toque na aba "Histórico".', 'hist-aba'),
          s(
            'A lista mostra cada mudança de situação, modalidade ou saúde, com o motivo, quem fez e quando.',
            'hist-lista',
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
          s('Na tela "Adoções", escolha em "Situação da solicitação" quais pedidos ver.', 'adoc-filtro'),
          s('Cada cartão mostra o animal, o interessado, o contato e quando o pedido chegou.', 'adoc-lista'),
          s('Para começar a avaliar um pedido recebido, toque em "Iniciar análise".', 'adoc-avancar'),
          s('Uma janela explica o que muda. Toque em "Confirmar".', 'adoc-avancar-confirmar'),
          s('Com o pedido em análise, quando decidir pela pessoa, toque em "Aprovar pedido".', 'adoc-aprovar'),
          s('Na janela, toque em "Confirmar".', 'adoc-aprovar-confirmar'),
          s('Para recusar um pedido, toque em "Rejeitar pedido".', 'adoc-rejeitar'),
          s('Na janela, escreva em "Motivo" por que o pedido foi recusado.', 'adoc-rejeitar-motivo'),
          s('Toque em "Confirmar".', 'adoc-rejeitar-confirmar'),
          s('Para encerrar um pedido sem adoção (por exemplo, a pessoa desistiu), toque em "Mais".', 'adoc-mais'),
          s('No menu, escolha "Encerrar sem adoção".', 'adoc-encerrar'),
          s('Na janela, escreva o motivo em "Motivo".', 'adoc-encerrar-motivo'),
          s('Toque em "Confirmar".', 'adoc-encerrar-confirmar'),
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
          s('Toque na aba "Adoções efetivadas".', 'adoc-efetivadas'),
          s(
            'A lista mostra as adoções registradas, com data, quem registrou e quem confirmou. O gestor vê também o nome e o contato do adotante.',
            'adoc-efetivadas-lista',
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
          s('Na tela "Financeiro", toque em "Novo lançamento", no canto superior direito.', 'fin-novo'),
          s('Em "Tipo", escolha doação em dinheiro, despesa ou doação material.', 'fin-tipo'),
          s(
            'Despesa ou doação material: em "Categoria", escolha a categoria. A doação em dinheiro não tem categoria.',
            'fin-categoria',
          ),
          s('Em "Data", informe o dia do lançamento (não pode ser futura).', 'fin-data'),
          s('Em "Descrição", diga do que se trata (por exemplo, "Ração do mês").', 'fin-descricao'),
          s(
            'Em "Valor (R$)", digite só números: a vírgula fica fixa e os centavos entram pela direita. Para R$ 150,00, digite 1, 5, 0, 0, 0.',
            'fin-valor',
          ),
          s('Em "Forma de pagamento", escolha como o dinheiro entrou ou saiu.', 'fin-pagamento'),
          s(
            'Despesa de um animal específico? Marque "Vincular a um animal". Sem marcar, ela é uma despesa geral.',
            'fin-vincular',
          ),
          s('Em "Animal", digite parte do nome do animal.', 'fin-animal'),
          s('Na lista que aparece, toque no animal.', 'fin-animal-escolher'),
          s('Tem nota ou recibo? Em "Comprovantes", escolha o arquivo (JPEG, PNG ou PDF).', 'fin-comprovantes'),
          s('Gestor: toque em "Confirmar lançamento". Voluntário: toque em "Enviar para aprovação".', 'fin-confirmar'),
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
          s('Em "Início do período", escolha a primeira data.', 'fin-inicio'),
          s('Em "Fim do período", escolha a última data.', 'fin-fim'),
          s('Ou toque em "Mês atual" ou "Todo o histórico".', 'fin-atalhos'),
          s('Os totais mostram entradas, despesas e saldo do período inteiro.', 'fin-totais'),
          s(
            'A lista "Lançamentos do período" vem logo abaixo. O filtro "Tipo" muda só a lista, não os totais.',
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
          s('Em "Data do estorno", informe o dia (não pode ser anterior ao lançamento nem futura).', 'estorno-data'),
          s('Em "Motivo do estorno", explique o erro.', 'estorno-motivo'),
          s('Toque em "Confirmar estorno".', 'estorno-confirmar'),
          'O lançamento original continua na lista com o selo "Estornado", e o estorno entra nos totais pela data do estorno. Se for o caso, registre o lançamento certo em seguida.',
        ],
      },
      {
        id: 'categorias',
        title: 'Categorias',
        roles: ['manager'],
        steps: [
          s('Toque na aba "Categorias".', 'cat-aba'),
          s('Para criar uma, escolha em "Tipo da categoria" se ela é de doação material ou de despesa.', 'cat-tipo'),
          s('Digite o nome em "Nova categoria".', 'cat-nome'),
          s('Toque em "Adicionar".', 'cat-adicionar'),
          s('Para renomear ou desativar uma categoria, toque em "Editar" ao lado dela.', 'cat-editar'),
          s('Altere o nome ou desmarque "Categoria ativa".', 'cat-editar-campos'),
          s('Toque em "Salvar".', 'cat-salvar'),
        ],
        tips: ['Categoria inativa não aceita novos lançamentos, mas os antigos continuam com ela.'],
      },
      {
        id: 'resumo',
        title: 'Resumo do período',
        roles: ['manager'],
        steps: [
          s('Toque na aba "Resumo".', 'resumo-aba'),
          s(
            'Ela mostra entradas, saídas, resultado e saldo acumulado do período, além do que ficou fora do saldo (doações materiais e pendências).',
            'resumo-dados',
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
          s(
            'Na tela "Pendências", escolha em "Situação" quais pendências ver (pendentes, aprovadas…).',
            'pend-situacao',
          ),
          s('Para ver só um tipo de proposta, escolha em "Tipo de operação".', 'pend-tipo'),
          s('Cada cartão mostra o que foi proposto, por quem e quando.', 'pend-lista'),
          s('Toque em "Ver detalhes".', 'pend-detalhes'),
          s('Confira tudo o que será efetivado: a proposta, os comprovantes e a situação atual.', 'pend-conferir'),
          s('Para efetivar, toque em "Aprovar".', 'pend-aprovar'),
          s('Para recusar, toque em "Rejeitar".', 'pend-rejeitar'),
          s('Em "Motivo da rejeição", explique a decisão.', 'pend-rejeitar-motivo'),
          s('Toque em "Confirmar rejeição".', 'pend-rejeitar-confirmar'),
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
            'Na tela "Pendências", escolha em "Situação": pendentes, aprovadas, rejeitadas ou canceladas.',
            'vol-pend-lista',
          ),
          s('Toque em "Ver detalhes" para ver o que foi enviado e, se rejeitada, o motivo.', 'vol-pend-detalhes'),
          s('Enviou algo errado? Enquanto estiver pendente, toque em "Cancelar pendência".', 'vol-pend-cancelar'),
          s('Em "Motivo do cancelamento", escreva por que está cancelando.', 'vol-pend-cancelar-motivo'),
          s(
            'Toque em "Confirmar cancelamento". Se quiser, faça depois um novo envio, já corrigido.',
            'vol-pend-cancelar-confirmar',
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
            'Na tela "Relatórios", escolha em "Relatório": receitas e despesas por categoria, despesas por animal, adoções, animais por situação e espécie ou doações materiais.',
            'rel-tipo',
          ),
          s('Em "Início do período", escolha a primeira data.', 'rel-inicio'),
          s('Em "Fim do período", escolha a última data.', 'rel-fim'),
          s('Use os outros filtros do relatório, como "Tipo".', 'rel-filtros'),
          s('O resultado aparece logo abaixo, com os totais.', 'rel-resultado'),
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
          s('Na tela "Equipe", toque em "Convidar integrante".', 'eq-convidar'),
          s('Em "Nome", digite o nome da pessoa.', 'eq-nome'),
          s('Em "E-mail", digite o e-mail que ela usa.', 'eq-email'),
          s('Em "Perfil", escolha gestor ou voluntário.', 'eq-perfil'),
          s('Toque em "Enviar convite".', 'eq-enviar'),
          'A pessoa recebe um e-mail com o link para criar a senha. Enquanto não criar, o cartão mostra o convite como "Pendente".',
        ],
      },
      {
        id: 'perfil-pessoa',
        title: 'Mudar nome ou perfil',
        steps: [
          s('No cartão da pessoa, toque em "Editar".', 'eq-editar'),
          s('Altere o nome ou o perfil.', 'eq-editar-campos'),
          s('Toque em "Salvar".', 'eq-salvar'),
        ],
        tips: ['O sistema não deixa rebaixar o último gestor ativo.'],
      },
      {
        id: 'desativar',
        title: 'Desativar ou reativar o acesso',
        steps: [
          s('No cartão de quem saiu da equipe, toque em "Desativar".', 'eq-desativar'),
          s('Se quiser, escreva o motivo em "Motivo (opcional)". Não inclua dados pessoais.', 'eq-desativar-motivo'),
          s(
            'Toque em "Confirmar desativação". O acesso é cortado na hora e o histórico da pessoa é preservado.',
            'eq-desativar-confirmar',
          ),
          s('Para devolver o acesso, toque em "Reativar" no cartão da pessoa.', 'eq-reativar'),
          s(
            'Na janela, toque em "Confirmar reativação". O motivo é opcional, como na desativação. A pessoa volta a entrar com o mesmo perfil.',
            'eq-reativar-confirmar',
          ),
        ],
        tips: ['O sistema não deixa desativar o último gestor ativo.'],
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
          s('Na tela "Auditoria", escolha a primeira data em "De".', 'aud-de'),
          s('Em "Até", escolha a última data.', 'aud-ate'),
          s('Para ver o que uma pessoa fez, escolha em "Autor". Os filtros valem assim que você escolhe.', 'aud-autor'),
          s('Para ver um tipo de operação, escolha em "Tipo de registro".', 'aud-tipo'),
          s('Cada cartão mostra a operação, o autor, a data e o que mudou.', 'aud-cartao'),
          s('Quando a operação é de um animal, "Abrir ficha" leva direto a ele.', 'aud-abrir'),
        ],
        tips: ['Nenhum registro da auditoria pode ser alterado ou apagado.'],
      },
    ],
  },
  {
    id: 'configuracoes',
    title: 'Configurações',
    roles: ['manager'],
    summary: 'Dados da instituição, contatos, portal público e aparência.',
    topics: [
      {
        id: 'cfg-como',
        title: 'Como a tela funciona',
        steps: [
          s(
            'Abra "Configurações". A tela tem duas abas: "Configurações gerais" (dados, contatos e portal) e "Modelo e capa" (aparência do portal).',
            'cfg-abas',
          ),
          s(
            'O que você altera só vale depois de salvar. Enquanto houver alterações, a barra no fim da tela mostra "Descartar" e o botão de salvar da aba.',
            'cfg-barra',
          ),
        ],
        tips: ['Cada aba salva só o que é dela. Se você mudar as duas, salve cada uma.'],
      },
      {
        id: 'cfg-identidade',
        title: 'Nome, descrição e cores',
        steps: [
          s('Na aba "Configurações gerais", digite o nome da instituição em "Nome da instituição".', 'cfg-nome'),
          s(
            'Em "Descrição", conte o que a instituição faz. O texto aparece na seção Sobre do portal.',
            'cfg-descricao',
          ),
          s(
            'Em "Cor principal", toque no quadrado colorido para escolher a cor (ou digite o código). O "Exemplo" mostra como fica. Se o sistema recusar a cor, escolha um tom mais escuro: o texto branco dos botões precisa ficar legível.',
            'cfg-cor-principal',
          ),
          s('Faça o mesmo em "Cor secundária".', 'cfg-cor-secundaria'),
          s('Toque em "Salvar configurações gerais", no fim da tela.', 'cfg-salvar'),
        ],
      },
      {
        id: 'cfg-logo',
        title: 'Logotipo',
        intro: 'O logotipo é salvo na hora, sem o botão de salvar da barra.',
        steps: [
          s('Em "Enviar novo logotipo", escolha uma imagem JPEG ou PNG de até 5 MB.', 'cfg-logo-enviar'),
          s('Para tirar o logotipo, toque em "Remover logotipo".', 'cfg-logo-remover'),
        ],
        tips: ['Visitantes só veem o logotipo com o portal ligado; a equipe o vê no painel.'],
      },
      {
        id: 'cfg-contatos',
        title: 'Contatos e doações',
        steps: [
          s('Em "Contatos e doações", digite o e-mail da instituição em "E-mail geral".', 'cfg-email'),
          s(
            'Em "Telefone geral", confira o país na lista com a bandeira (o Brasil já vem escolhido) e digite o número com DDD.',
            'cfg-telefone',
          ),
          s(
            'Em "Endereço ou região de atuação", diga onde a instituição atua. Evite a localização dos animais.',
            'cfg-endereco',
          ),
          s('Em "WhatsApp de adoção", digite, com DDD, o número que atende os interessados em adotar.', 'cfg-whatsapp'),
          s(
            'Em "Informações para doações", diga como ajudar (por exemplo, a chave Pix). O texto aparece na seção Como ajudar.',
            'cfg-doacoes',
          ),
          s('Toque em "Salvar configurações gerais", no fim da tela.', 'cfg-salvar'),
        ],
      },
      {
        id: 'cfg-redes',
        title: 'Redes sociais',
        steps: [
          s(
            'Em "Redes sociais", digite o nome da rede (por exemplo, Instagram) e o endereço, começando com https://.',
            'cfg-redes',
          ),
          s('Para mais uma rede, toque em "Adicionar rede" (até 6).', 'cfg-redes-adicionar'),
          s('Toque em "Salvar configurações gerais", no fim da tela.', 'cfg-salvar'),
        ],
      },
      {
        id: 'cfg-portal',
        title: 'Ligar o portal público',
        intro: 'O portal é o site aberto aos visitantes. Ele começa desligado, e cada seção é ligada à parte.',
        steps: [
          s('Em "Preferências e seções públicas", marque "Portal público" para ligar o site.', 'cfg-portal-ligar'),
          s(
            'Em "Seções do portal", marque as partes que os visitantes vão ver: sobre, como ajudar, vitrine de adoção, formulário de interesse, WhatsApp, transparência e indicadores.',
            'cfg-secoes',
          ),
          s('Toque em "Salvar configurações gerais". A mudança vale para os visitantes na hora.', 'cfg-salvar'),
        ],
        tips: [
          'Para ver o portal, toque em "Ver o portal": aparece ao lado da opção "Portal público", depois de salvar, e no topo da Visão geral.',
          'O endereço para divulgar aos visitantes é o do sistema sem o "/app" e o que vier depois.',
          'Algumas seções dependem de outras: o formulário e o WhatsApp só funcionam com a vitrine ligada, e Como ajudar e WhatsApp pedem o texto e o número preenchidos em Contatos e doações.',
          'Desligar o portal tira do ar todas as páginas públicas (o sistema pede confirmação), mas a equipe continua usando o painel.',
        ],
      },
      {
        id: 'cfg-fuso',
        title: 'Fuso horário',
        steps: [
          s(
            'Em "Fuso horário institucional", escolha a linha com o estado da instituição (o Rio Grande do Norte, por exemplo, está em Fortaleza). O fuso define a data de hoje para conferir datas e períodos.',
            'cfg-fuso',
          ),
          s('Toque em "Salvar configurações gerais", no fim da tela.', 'cfg-salvar'),
        ],
      },
      {
        id: 'cfg-capa',
        title: 'Modelo e capa do portal',
        steps: [
          s('Toque na aba "Modelo e capa".', 'cfg-capa-aba'),
          s('Em "Modelo", escolha a página inicial do portal: Clássico, Foto em destaque ou Compacto.', 'cfg-modelo'),
          s(
            'Em "Frase de abertura", escreva a frase que recebe os visitantes (opcional, até 60 caracteres).',
            'cfg-frase',
          ),
          s('Em "Capa", escolha a capa padrão, sem foto ou uma foto já pública da vitrine.', 'cfg-capa'),
          s(
            'Em "Enquadramento vertical", escolha qual parte da foto aparece quando ela é cortada.',
            'cfg-enquadramento',
          ),
          s('Confira na "Prévia da capa" como fica no celular e no computador.', 'cfg-previa'),
          s('Toque em "Salvar modelo e capa", no fim da tela.', 'cfg-capa-salvar'),
        ],
        tips: ['Salvar o modelo e a capa não liga o portal: ele continua como está em Configurações gerais.'],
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
    q: 'Como abro o portal que os visitantes veem?',
    a: 'Com o portal ligado em Configurações, toque em "Ver o portal", no topo da Visão geral. O endereço para divulgar é o do sistema sem o "/app" e o que vier depois. Se o botão não aparecer, o portal está desligado ou a mudança não foi salva.',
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
