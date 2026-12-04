# CampusPet-next

Plataforma web responsiva e instalável (PWA) para gestão animal, adoção responsável e transparência financeira de ONGs e instituições de proteção animal. Originada de projeto de extensão da UERN, esta nova versão propõe implantação independente por instituição, com Supabase/PostgreSQL e personalização institucional.

**Estado:** documentação v0.3 consolidada; E0 técnico pendente; implementação e testes ainda não verificados. Nome provisório. A primeira entrega privada está prevista para 20/12/2026, sujeita à confirmação da professora. Licença MIT pretendida, sujeita à verificação dos direitos sobre o código e autorização de publicação.

## Documentação

| Documento | Finalidade |
|---|---|
| [01 — Visão e escopo](docs/01-visao-e-escopo.md) | Objetivos e delimitação do MVP |
| [02 — Requisitos](docs/02-requisitos.md) | RF, RNF e critérios de aceite |
| [03 — Regras de negócio](docs/03-regras-de-negocio.md) | Permissões, estados, aprovações e integridade |
| [04 — Modelagem](docs/04-modelagem-de-dados.md) | Modelo relacional proposto |
| [05 — Arquitetura e segurança](docs/05-arquitetura-e-seguranca.md) | Backend, RLS, Storage, PWA e operação |
| [06 — Interface](docs/06-interface.md) | Navegação e fluxos |
| [07 — Implementação](docs/07-plano-de-implementacao.md) | Etapas e testes |
| [Guia de instalação (rascunho)](docs/08-guia-instalacao.md) | Procedimento a validar após implementação |

Não há release pronta para uso institucional nesta etapa. Os repositórios anteriores servem como referência histórica; o reaproveitamento é seletivo e depende de avaliação. Nenhum dado pessoal real deve integrar o repositório.

Histórico documental: [v0.2](REVISAO-v0.2.md) e [v0.3](REVISAO-v0.3.md). A próxima etapa é E0, diagnóstico somente leitura dos legados; E1 depende do parecer desse diagnóstico.

## Pré-requisitos (propostos)

Git, Node.js e gerenciador de pacotes conforme versões a fixar em E0, Supabase CLI e Docker para desenvolvimento local. Para piloto: projeto Supabase independente, SMTP e hospedagem HTTPS. Consulte o [guia de instalação e operação](docs/08-guia-instalacao.md); comandos específicos do projeto serão verificados na implementação.
