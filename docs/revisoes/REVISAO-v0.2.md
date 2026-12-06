# Registro de consolidação — v0.2

Data: 03/12/2026. Base: pacote v0.1, plano de alterações do Gemini (03/12/2026) e decisões do responsável. Marco de entrega privada: 20/12/2026, sujeito à confirmação da professora. Não foram executadas migrações ou testes de código nesta revisão.

## Decisões confirmadas

| Tema | Decisão |
|---|---|
| Saldo inicial | Ausente; saldo das movimentações registradas, não saldo bancário. |
| Exceções de óbito/adoção | Previstas; corte permitido se risco ao prazo, com registro. |
| Mídia pública | URLs assinadas por 300 segundos, sem emissão nova após retirada. |
| Formulário | Validação, honeypot e rate limit persistente no servidor; sem CAPTCHA obrigatório. |
| Publicação | Entrega funcional privada; MIT/publicação após revisão e autorização. |
| Prazo | 20/12/2026; testes técnicos mínimos antes da entrega; validação com usuários reais poderá ocorrer depois. |

## Rastreabilidade da revisão Gemini

| Item do plano | Tratamento nesta versão |
|---|---|
| Artefatos auxiliares | CLAUDE.md atualizado, README.proposta convertido em README.md, guia renomeado/ampliado em 08. |
| Visão e requisitos | Prazo, corte de exceções, datas financeiras, retirada de mídia, Realtime e idempotência. |
| RN | Contatos e projeções, suspensão após cancelamento, correção de saúde com motivo, datas/estornos materiais, WhatsApp separado. |
| Modelo | Tabelas técnicas, idempotência/fingerprint, rate limit, contatos, enums, constraints, triggers e locks, último gestor, arquivamento e datas. |
| Arquitetura | Schema privado e RPC obrigatórios, Realtime off, mídia 300 s, validação de uploads no servidor, logo controlado, manifest revalidado. |
| Interface | Custos exclusivos do gestor, desbloqueio explícito, anonimização de registros encerrados e acesso operacional à adoção. |
| Plano | Novo cronograma, cortes autorizados, testes T01–T13 ampliados, E0/E1 separados, entrega privada. |

## Ajustes técnicos ao parecer

- `CHECK` de correção de saúde exige `reason IS NOT NULL` além de texto não vazio; índice único parcial evita sucessores concorrentes.
- Último gestor e pendências incompatíveis: serialização anterior à leitura de contagem/estado; trigger isolado não é garantia suficiente.
- Rate limit deve persistir mesmo quando envio inválido for rejeitado. Idempotência precisa distinguir payload diferente e não expor PII.
- Links assinados públicos já emitidos não são revogados instantaneamente; leitura privada exige autorização atual, sem links reutilizáveis.
- Processamento de imagem no cliente não é barreira de segurança; validação/reprocessamento ou rejeição no servidor. Atualização visual da PWA instalada depende da plataforma.
- Guia de instalação é roteiro verificável, não certificado de implantação. Stack e comandos efetivos devem ser confirmados em E0/E1 e testados em E7.

## Pendências de implementação

Auditoria do legado, escolha de stack/versões, autorização de reaproveitamento e publicação MIT, implementação de SQL/RPC/Storage e testes reais, política de retenção, configuração SMTP, limiares antiabuso, implantação/backup e validação institucional. Não alterar os repositórios legados; não iniciar E1 antes do diagnóstico E0 e validação das pendências bloqueantes. A versão 0.2 é documentação, não release funcional.
