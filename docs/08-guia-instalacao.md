# Guia de Instalação e Operação

**Versão:** 0.3 — procedimento local verificado nas etapas; instalação Cloud executada no piloto sintético de 11 e 12/12/2026 (§3; docs/16, Parte 15)  
**Marco:** 20/12/2026 (sujeito à confirmação da professora)  
**Referências:** [Arquitetura e segurança](05-arquitetura-e-seguranca.md), [Plano de implementação](07-plano-de-implementacao.md).

Este guia destina-se ao mantenedor técnico. Para quem não é técnico, o [manual 19](19-manual-instalacao.md) descreve, passo a passo, a instalação e a atualização, e o [manual 20](20-manual-backup.md), o backup e a restauração, pelo caminho testado no piloto. Não é uma instrução de produção verificada. E1 deve fixar versões e scripts; E7 deve registrar instalação limpa, testes e limitações. O piloto usa dados sintéticos e uma instância independente por instituição.

## 1. Pré-requisitos e ambientes

Git, Node.js e gerenciador de pacotes fixados em E0/E1; Supabase CLI compatível com a versão registrada, Docker em execução e acesso autorizado ao repositório privado. Para piloto Cloud: projeto Supabase dedicado, hospedagem HTTPS, SMTP e acesso administrativo. Separar ambiente local, piloto e produção; nunca compartilhar segredos ou dados reais entre eles. Regra: desenvolvimento, teste e piloto usam credenciais válidas exclusivas de cada ambiente, isolado da produção, e devem usar dados exclusivamente sintéticos. No piloto de 11 e 12/12/2026 houve uma exceção por engano, uma foto com rosto real (docs/16, P15.3); conferir cada arquivo antes do envio. URL do projeto e chave publicável são configuração do cliente e podem ir para o bundle (§2). Segredos de CLI, banco, SMTP, HMAC e chaves administrativas (`secret`/`service_role`) ficam em armazenamento seguro fora do repositório, nunca são versionados nem expostos, e cada operação remota depende de autorização explícita do responsável pelo projeto (07 §3).

## 2. Configuração local

Após E1 criar scaffold, lockfile, migrations e scripts:

1. Clonar o repositório autorizado (`git clone https://github.com/Flavioaxf/CampusPet-next.git`), acessar sua raiz e verificar branch e `git status`.
2. Instalar dependências pelo lockfile com o gerenciador escolhido; por exemplo, `npm ci` se npm for confirmado. Conferir versões e scripts reais em `package.json`.
3. Conferir `supabase/config.jsonc` (formato do Supabase CLI 3; equivale ao antigo `config.toml`), incluindo `"realtime": { "enabled": false }`. Executar `supabase start` com Docker ativo. Consultar `supabase status` localmente; não copiar chaves administrativas para logs ou issues.
4. Aplicar migrações locais e seed exclusivamente fictícia. Se necessário em banco descartável local, `supabase db reset --local` (confirmar suporte na versão fixada); nunca executar reset remoto. Validar que o destino é local antes de executar comandos.
5. Copiar `.env.example` para `.env.local` ou o arquivo de configuração adotado, preencher URL e chave pública locais. Provisionar primeiro gestor conforme §4. Usar capturador de e-mail local ou SMTP de teste configurado; validar convite e recuperação.
6. Executar scripts reais de dev, lint, tipos, build e testes unitários/integração/E2E definidos em E1. Não presumir que `npm run dev` ou outro script exista antes de verificar. Registrar comandos e resultados.

### 2.1 Comandos verificados em E1

Verificados em 04/12/2026 numa estação Windows 11 (Git Bash/PowerShell) com Node.js 26.13.0 LTS, npm 11.20.0, Docker Desktop 29.9.3 e Supabase CLI 3.5.0 (dependência de desenvolvimento, executada por `npx supabase`). Todos os comandos atuam no stack **local**; nenhum acessa ambiente remoto.

| Passo | Comando | Resultado verificado |
|---|---|---|
| Dependências | `npm ci` | instala as versões fixadas no `package-lock.json` |
| Subir stack local (Docker ativo) | `npx supabase start -x imgproxy,vector,logflare` | aplica as migrações de `supabase/migrations`; Realtime não sobe |
| Configurar cliente | copiar `.env.example` para `.env.local` e preencher com `API_URL` e `PUBLISHABLE_KEY` de `npx supabase status -o env` | somente URL e chave publicável no bundle |
| Recriar banco local descartável | `npm run db:reset` (`supabase db reset --local`) | apaga e recria apenas o banco local |
| Tipos do banco | `npm run db:types` | regenera `src/types/database.ts` |
| Aplicação | `npm run dev` | Vite em `http://127.0.0.1:5173` |
| Qualidade | `npm run lint`, `npm run typecheck`, `npm run build` | sem erros |
| Testes unitários | `npm test` | Vitest (jsdom) |
| Testes de banco | `npm run test:db` | **reseta o banco local** e executa pgTAP |
| Testes de integração | `npm run build` e depois `npm run test:integration` | **reseta o banco local**; REST/RPC/Auth/função com token real por papel |
| E2E | `npx playwright install chromium` (uma vez) e `npm run test:e2e` | **reseta o banco local**; sobe o Vite se necessário |
| Parar | `npx supabase stop` | encerra os contêineres locais |

E-mails locais (convite e recuperação) são capturados pelo Mailpit em `http://127.0.0.1:54324`. O Studio local fica em `http://127.0.0.1:54323`. Os testes de banco, integração e E2E criam usuários sintéticos com senhas aleatórias mantidas só em memória.

O controle de acesso depende do *Custom Access Token Hook* `app_private.auth_access_token_hook`, ativado em `supabase/config.jsonc` (`auth.hook.custom_access_token`): sem ele, contas desativadas ou sem perfil voltariam a obter sessão. Alterar `config.jsonc` exige `npx supabase stop` e novo `start`. No piloto Cloud, o hook deverá ser habilitado nas configurações de Auth do projeto (Auth Hooks → Postgres function) antes de liberar acesso. No piloto, o hook foi habilitado e as permissões conferidas antes de qualquer conta (11/12/2026; docs/16, P15.1), e o bloqueio da conta desativada foi verificado (P15.3, 7.2). Em cada nova instalação, o passo continua obrigatório.

### Variáveis de ambiente

Exemplo **documental** para stack Vite proposta; criar o `.env.example` efetivo somente após confirmação da stack. Todos os valores abaixo são placeholders.

```dotenv
VITE_SUPABASE_URL=https://SEU-PROJETO.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=CHAVE_PUBLICA_DO_PROJETO
```

Chaves `secret`/`service_role`, segredo HMAC de rate limit, credenciais SMTP e senha do banco pertencem exclusivamente ao ambiente servidor/CLI. Nunca prefixar segredo com `VITE_`, incluir em bundle ou commitar `.env.local`. Usar os nomes de secrets realmente implementados e provisionamento seguro da plataforma. `.gitignore` deve excluir arquivos de segredos, mantendo apenas exemplos sem valores reais. Identidade institucional pertence à configuração do banco, não ao build.

### 2.2 Acréscimos verificados em E2

Verificados em 04/12/2026 no mesmo ambiente de §2.1, somente no stack local.

- A E2 acrescenta a migração `20261204000300_animals_health.sql` (aplicada por `start`, `db:reset` e pelos scripts de teste) e a Edge Function `animal-photos`. **Depois de criar ou renomear uma Edge Function, reinicie o stack** (`npx supabase stop` e `npx supabase start -x imgproxy,vector,logflare`); sem isso a função responde 404 `Function not found`.
- O bucket privado `animal-photos` (5 MB, JPEG/PNG) é criado pela migração e **não tem política em `storage.objects` para clientes**: envio e leitura de fotos internas passam pela função `animal-photos`, que revalida conta ativa e corte de sessão a cada requisição e usa a chave de servidor só depois disso. Não crie políticas de leitura nesse bucket: elas permitiriam emitir URL assinada reutilizável.
- Allowlist de origens CORS das funções `team-admin` e `animal-photos`: variável `APP_ALLOWED_ORIGINS` (lista separada por vírgulas), padronizada na E3. O nome da E1, `TEAM_ADMIN_ALLOWED_ORIGINS`, deixou de ser aceito na E7 (B-12): quem o usava precisa renomeá-lo para `APP_ALLOWED_ORIGINS`. Sem a variável, valem só as origens locais `http://127.0.0.1:5173` e `http://localhost:5173`.
- O teste E2E de fotos usa o canvas do Chromium; o cliente remove do cabeçalho JPEG os segmentos APPn/COM (inclusive o perfil ICC sRGB que o navegador insere) antes do envio, pois o servidor recusa metadados.

### 2.3 Acréscimos verificados em E3

Verificados em 04/12/2026 no mesmo ambiente de §2.1, somente no stack local.

- A E3 acrescenta a migração `20261204000400_approvals_adoptions.sql`, aplicada por `start`, `db:reset` e pelos scripts de teste. Não há Edge Function nova; a pasta `_shared` ganhou `origins.ts`, de uso interno. O stack não precisa ser reiniciado.
- Ao ser aplicada, a migração gera no próprio banco um segredo aleatório de 32 bytes (`app_private.installation_secrets`). Ele é usado no HMAC das chaves de idempotência. Não é versionado nem lido pelos papéis da API e muda a cada `db reset`. Por isso as chaves de idempotência de uma instalação não valem em outra.
- Os testes de integração da E3 preparam solicitações de interesse pela função interna `app_private.adoption_request_receive`, executada com `docker exec` no contêiner `supabase_db_<project_id>` do stack local (`tests/support/local-sql.ts`). O endpoint público fica para a E5. Docker e o stack local precisam estar ativos.
- Regenere os tipos após alterar RPCs: `npm run db:types` (o arquivo gerado não passa pelo Prettier).

### 2.4 Acréscimos verificados em E4

Verificados em 04/12/2026 no mesmo ambiente de §2.1, somente no stack local.

- A E4 acrescenta a migração `20261204000500_finance.sql` e a Edge Function `financial-attachments` (comprovantes). Como é uma função nova, **reinicie o stack depois de aplicar a mudança** (`npx supabase stop` e `npx supabase start`). Sem isso, a função responde 404 `Function not found`: o runtime fixa a lista de funções na partida, e `docker restart` só do contêiner de funções não resolve.
- O bucket privado `financial-attachments` (10 MB; JPEG, PNG e PDF) é criado pela migração e **não tem política em `storage.objects` para clientes**. Envio e leitura passam pela função, que revalida a conta ativa e a sessão a cada requisição e entrega o arquivo sempre como anexo (`Content-Disposition: attachment`, `nosniff`, CSP `sandbox`, `no-store`). Não crie políticas nesse bucket nem gere URL assinada.
- A função usa a mesma allowlist de origens (`APP_ALLOWED_ORIGINS`) das demais.
- Não há saldo inicial, conta bancária nem integração de pagamento. Categorias financeiras são criadas pelo gestor na interface (Financeiro → Categorias); a seed não traz categorias.
- Regenere os tipos (`npm run db:types`) depois de alterar RPCs financeiras.

### 2.5 Acréscimos verificados em E5

Verificados em 05/12/2026 no mesmo ambiente de §2.1, somente no stack local.

- A E5 acrescenta a migração `20261204000600_portal.sql` e três Edge Functions públicas: `portal-interest` (formulário de interesse), `portal-photos` (URLs assinadas de 300 s) e `institution-brand` (logotipo). São funções novas: **reinicie o stack** (`npx supabase stop` e `npx supabase start`). Depois de só editar o código de uma função existente, `docker restart supabase_edge_runtime_<project_id>` basta.
- As três funções aceitam visitantes sem conta, por isso estão com `verify_jwt = false` no bloco `functions` de `supabase/config.jsonc`. Cada uma faz a própria autorização: as RPCs de servidor (`portal_rate_hit`, `portal_interest_receive`, `portal_photo_paths`, `portal_logo`) só aceitam a chave de servidor, que fica dentro da função. A rota de equipe do logotipo e o envio exigem sessão de gestor.
- Visitantes sem conta (papel `anon`) executam somente `portal_config`, `portal_showcase`, `portal_animal_get` e `portal_transparency`. Todas recusam com `portal_unavailable` quando a seção correspondente está desligada.
- O bucket privado `institution-brand` (5 MB, JPEG/PNG) não tem política para clientes, como os demais. Objetos novos de fotos e logotipo são gravados com `cache-control: max-age=0`.
- Variáveis das funções (opcionais no stack local):
  - `APP_PUBLIC_API_URL`: base pública usada para reescrever as URLs assinadas. Padrão local: `http://127.0.0.1:54321`, quando a função enxerga o gateway interno `kong`.
  - `APP_TRUSTED_PROXY_HOPS` (1–5, padrão 1): quantos proxies confiáveis acrescentam entradas ao fim de `X-Forwarded-For`. A origem do rate limit é a entrada nessa posição, contada do fim; as entradas iniciais podem ser forjadas pelo cliente. **No Supabase Cloud, usar 2** (conferido no piloto em 12/12/2026): a última entrada é um proxy interno da plataforma, que se reveza; com 1, a mesma pessoa aparecia como várias origens e o limite por origem não funcionava (docs/16, P15.3, 7.8). Conferir de novo se a hospedagem ou a plataforma mudar, antes de liberar o portal.
  - `APP_ALLOWED_ORIGINS`: a mesma allowlist de CORS das demais funções.
- Rate limit persistente do formulário: 10 tentativas por origem e 300 por instalação a cada 600 s (`app_private.public_rate_limit_rules`). Toda tentativa conta, inclusive inválida ou com honeypot. O segredo HMAC que pseudonimiza a origem é gerado pela migração e muda a cada `db reset`. Para ajustar os limites no stack local:

  ```powershell
  docker exec supabase_db_campuspet-next psql -U postgres -c "update app_private.public_rate_limit_rules set max_hits = 10 where scope = 'origin';"
  ```

- Limite das fotos do portal e do logotipo público (E7, B-19): 120 chamadas a `portal-photos` e 60 a `institution-brand?audience=public` por endereço a cada 600 s (regras `photos_origin` e `logo_origin` da mesma tabela).
  - As contagens são independentes entre si e do formulário, e não há limite global nessas duas funções.
  - Toda chamada conta, inclusive pedido inválido. A leitura do logotipo pela equipe (`audience=staff`) não entra na cota.
  - Excedida a cota, a função responde 429. O portal continua navegável: os cards e a capa aparecem sem foto, e o cabeçalho sem o logotipo.
  - Se a contagem falhar no banco, a função responde 503.
  - Para ajustar no stack local:

  ```powershell
  docker exec supabase_db_campuspet-next psql -U postgres -c "update app_private.public_rate_limit_rules set max_hits = 120 where scope = 'photos_origin';"
  ```

  - Sem endereço informado pelo proxy, as chamadas dividem uma cota para as fotos e outra para o logotipo (decisão do responsável, 10/12/2026). As funções registram um aviso sem dado pessoal (`origin unavailable`).
  - No piloto (A-08), com autorização própria, conferir:
    - se o endereço recebido pelo proxy é o do visitante;
    - com que frequência ele vem ausente;
    - se visitantes no Wi-Fi da instituição recebem 429 durante o uso normal.

    Com isso se decide se os valores precisam subir.

- Fuso institucional: definido em Configurações (padrão `America/Fortaleza`, 03 RN-12). Substitui o fuso provisório `America/Sao_Paulo` em todas as validações de data.
- O portal nasce **desligado**: todas as seções públicas começam desativadas, e o gestor as liga em Configurações → Seções públicas.

#### Dados de demonstração (somente local)

```powershell
npm run demo:seed
```

O script recusa qualquer destino que não seja o stack local e **reseta o banco local**. Depois cria, pelas mesmas RPCs e funções da aplicação, dados fictícios:

- gestora e dois voluntários;
- identidade institucional, com logotipo e todas as seções ligadas;
- animais com fotos geradas, eventos de saúde e publicações;
- interesses enviados pelo formulário público;
- uma adoção, um óbito e propostas de voluntários (publicação e despesa com comprovante PDF);
- categorias, lançamentos, doação material e um estorno.

As senhas são aleatórias e ficam apenas em `.demo-credentials.local`, arquivo ignorado pelo Git e nunca impresso no terminal. Com `npm run dev`, o portal fica em `http://127.0.0.1:5173/` e o painel em `http://127.0.0.1:5173/login`. Os testes E2E também resetam o banco e apagam a demonstração; rode `npm run demo:seed` de novo depois deles.

### 2.6 Validação de imagens no servidor (correção posterior à E5)

Verificada em 05/12/2026 somente no stack local isolado (portas próprias, sem tocar na demonstração).

- Comprovantes (`financial-attachments`), fotos de animais (`animal-photos`) e logotipo (`institution-brand`) usam `validateImage` de `supabase/functions/_shared/image.ts` antes de gravar qualquer byte. Uma recusa não deixa objeto no Storage nem registro no banco. O tipo declarado pelo cliente é ignorado.
- **PNG.** Confere a assinatura, o CRC de cada bloco e o IHDR (profundidade compatível com o tipo de cor, compressão, filtro, entrelaçamento). Blocos aceitos: IHDR, PLTE, IDAT, IEND e os auxiliares de cor e densidade tRNS, gAMA, cHRM, sRGB, sBIT, bKGD e pHYs, cada um no máximo uma vez, antes do IDAT, na ordem do formato e com tamanho e valores conforme o tipo de cor. Vários IDAT consecutivos são aceitos (inclusive vazios); IEND vazio precisa ser o último byte. Qualquer outro bloco (eXIf, tEXt, iTXt, zTXt, tIME, iCCP, privados) é recusado como metadado.
- **PLTE em RGB/RGBA.** O formato admite essa paleta opcional (sugestão de cores), mas ela não altera a imagem e carrega até 768 bytes livres; o CampusPet a recusa como metadado. Ela só é obrigatória (e aceita) na imagem indexada. A interface não é afetada: fotos e logotipo são redesenhados em JPEG pelo canvas antes do envio (`src/lib/image-resize.ts`), e a cópia limpa dos comprovantes descarta a paleta opcional.
- **Dados do PNG.** Antes de descompactar, calcula o tamanho esperado (linhas × bytes por linha, inclusive no entrelaçamento Adam7) e recusa acima de 160 MiB (`bad_dimensions`). Descompacta em fluxo, sem guardar a imagem, interrompe se passar do esperado e exige que o conteúdo comprimido termine exatamente no fim dos dados, sem sobra nem falta. Em cada linha confere o tipo de filtro e, na imagem indexada, desfaz o filtro (guardando só a linha anterior) e confere se cada índice existe na paleta.
- **JPEG.** Aceita somente Huffman sequencial (SOF0/SOF1) ou progressivo (SOF2) em 8 bits, com 1, 3 ou 4 componentes; recusa aritmético, sem perdas, hierárquico, 12 bits e altura definida por DNL. Segmentos de aplicação: APP0 JFIF de 16 bytes, sem miniatura, como primeiro segmento, e APP14 Adobe de 14 bytes; os demais APPn e COM são metadados. DQT, DHT, SOF, SOS e DRI precisam ter tamanho exato e campos válidos (tabelas de Huffman canônicas, sem códigos em excesso nem símbolos repetidos; quantização sem zeros), e toda tabela definida precisa ser usada. Marcadores reservados são recusados. Todo componente do quadro precisa ser transmitido: no sequencial, uma varredura por componente; no progressivo, o DC antes de qualquer AC e as aproximações sucessivas na ordem do formato, sem repetir faixa. No máximo 99 varreduras: o Chromium não abre JPEG com 100 ou mais (verificado no navegador).
- **Dados do JPEG.** A codificação de Huffman de cada varredura é decodificada (sem calcular pixels, também nas varreduras progressivas de refinamento): ela precisa conter exatamente os blocos da imagem, com os marcadores RST na sequência, e terminar no último bloco. Uma sequência de fim de banda (EOBRUN) não pode atravessar um reinício nem o fim da varredura, e um ZRL de refinamento precisa caber na faixa de coeficientes. Texto acrescentado no fim dos dados comprimidos e dados truncados são recusados. Antes de decodificar, a leitura estrutural limita o quadro a 2,6 milhões de blocos 8×8 e soma o trabalho de todas as varreduras (blocos visitados; nos refinamentos de AC, vezes os coeficientes da faixa): acima de 256 por bloco, a imagem é recusada sem decodificar. A progressão padrão do libjpeg fica por volta de 130; o limite impede que muitas varreduras baratas (EOBRUN) multipliquem o trabalho.
- **O que a validação não detecta.** Informação escondida nos próprios pixels ou nos valores dos parâmetros de codificação (coeficientes, quantização, escolha das tabelas, bits de preenchimento no fim de cada intervalo), isto é, esteganografia; e corrupção que ainda forma uma imagem decodificável, com pixels errados. A validação garante que não há contêiner de metadados nem bytes fora do que forma a imagem. Recodificar no servidor (B-14) fecharia esses casos.
- **Custo.** Medido no Node, no stack local: JPEG progressivo real de 1,5 MB (3000×2000), cerca de 150 ms; pior caso sintético aceito (8000×5000, refinamentos de toda a faixa só com EOBRUN, logo abaixo do orçamento), cerca de 70 ms com 1 componente e de 280 a 390 ms com 4 componentes (2,5 milhões de blocos); nos blocos cobertos por EOBRUN, o refinamento percorre o mapa de coeficientes por bytes, sem testar posição por posição; imagens de referência, poucos milissegundos. No Cloud, o tempo de CPU por requisição das funções é limitado: conferir no piloto (A-08). Se o limite for excedido, a requisição falha antes de gravar qualquer coisa.
- **Arquivos já armazenados.** Esta correção não altera nem remove arquivos aceitos antes dela. Para avaliá-los sem alterar nem apagar nada (rotina da B-21, implementada na E7):
  1. somente em ambiente autorizado (local, ou piloto com autorização específica do responsável, 07 §3);
  2. uma rotina do lado do servidor, com a chave administrativa apenas no CLI e nunca no navegador, lista os objetos dos três buckets, baixa cada um para a memória e aplica `validateImage` com o limite do bucket (5 MB para fotos e logotipo, 10 MB para comprovantes; PDFs seguem a validação própria);
  3. o relatório registra somente bucket, caminho aleatório, tamanho e código do resultado, sem conteúdo, nome original ou dado pessoal, e não é versionado;
  4. a rotina não reescreve nem apaga: para cada recusa, o gestor decide pelos fluxos normais e auditados (substituir ou despublicar a foto, trocar o logotipo; comprovantes preservam o histórico financeiro);
  5. remoções seguem a limpeza de órfãos (A-07) e a política de retenção.

  Comando (verificado na E7 só no stack isolado, a partir da pasta dele, para o `--local` apontar para ele):

  ```
  npm run admin:storage-audit -- --local [--bucket animal-photos] [--output <arquivo fora do repositório>]
  ```

  - **Saída na tela:** mostra as contagens por bucket e código e lista as recusas.
  - **Relatório completo:** com `--output`, grava o relatório em JSON num arquivo novo, sem sobrescrever um existente.
    - O script compara caminhos reais e recusa destinos dentro do repositório, inclusive no checkout principal quando roda numa worktree.
    - Se o Git não confirmar a raiz, o `--output` é recusado.
  - **Caminhos:** os que estão fora do formato aleatório da aplicação aparecem como referência opaca (`opaque:` e 16 hexadecimais), nunca pelo nome.
  - **Acesso administrativo:** confirmado antes da varredura, porque a chave publicável não enxerga os buckets. A listagem usa cursor, para que uma remoção durante a avaliação não faça pular objetos.
  - **Fora do ambiente local:** sem `--local`, com `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` definidas fora do repositório, e só em ambiente autorizado.
  - **Códigos:**
    - `ok`;
    - `image_<erro>` e `pdf_<erro>`: os mesmos erros da validação no envio;
    - `extension_mismatch`: tipo real diferente da extensão do caminho;
    - `download_failed` e `validation_error`.
  - **Como funciona:** a rotina só lista e baixa para a memória (`scripts/admin/storage-audit-lib.mjs`), com a mesma validação das funções, carregada pelo Node direto do TypeScript (Node 22.18 ou mais recente; verificado com o 26).
- **Testes.** `tests/unit/image-validation.test.ts` (matriz de casos e variações de cada bloco) e `tests/integration/image-upload.test.ts` (a mesma matriz enviada diretamente às três funções, conferindo que recusas não deixam objeto nem registro e que imagens válidas voltam iguais). As imagens de referência ficam em `tests/fixtures/images/`, geradas por `generate.py` (Pillow) com conteúdo sintético; o script não é executado pelos testes.

### 2.7 PWA (verificado em E6, só no stack local isolado)

Na E6, o build e a prévia foram executados com `npx vite build --outDir <pasta>` e `npx vite preview --outDir <pasta> --port <porta>`, e o E2E com uma configuração equivalente apontada para o stack isolado. Os atalhos `npm run preview` e `npm run test:e2e:pwa` usam os mesmos comandos com as pastas e portas padrão, mas não foram executados literalmente, para não resetar o banco local da demonstração.

- **Só no build de produção.** `npm run build` gera `dist/sw.js`, com a lista exata dos arquivos estáticos do build. `npm run dev` não registra o service worker. Para conferir a PWA no computador: `npm run build` e depois `npm run preview` (`http://127.0.0.1:4173`).
- **O que fica no aparelho:** `index.html` (o shell, sem dados), JS/CSS com hash e os ícones genéricos de `public/icons/`. Nada mais. API, Auth, Storage, Edge Functions, fotos, comprovantes, links assinados e o manifest vão sempre à rede. Navegação sem rede abre o shell com o aviso "Sem conexão". Uma nova versão só assume quando a pessoa toca em "Atualizar".
- **Ícones:** gerados por `npm run pwa:icons` (`scripts/pwa/gerar-icones.mjs`, sem dependências) a partir da logo em `docs/assets/logo.svg`. O manifest (`public/manifest.webmanifest`) usa a marca neutra "CampusPet".
- **Cabeçalhos que a hospedagem precisa repetir** (o Vite já aplica em dev e na prévia; `vite.pwa.ts`):

  | Caminho | `Cache-Control` |
  |---|---|
  | `/manifest.webmanifest` (com `Content-Type: application/manifest+json`) e `/sw.js` | `no-cache, must-revalidate` |
  | `/assets/*` que existem no build (JS e CSS com hash) | `public, max-age=31536000, immutable` |
  | caminho inexistente sob `/assets/` (no Pages, devolve o shell) | `no-cache` |
  | demais (shell, rotas SPA, ícones) | `no-cache` |

- **Cloudflare Pages (D1, E7; verificado só no simulador local `wrangler pages dev` 4.173.1, não na hospedagem real):**
  - O build gera `dist/_headers` a partir de `VITE_SUPABASE_URL` (`vite.pwa.ts`), com o `Cache-Control` da tabela acima e os cabeçalhos de segurança do shell: CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` e `Cross-Origin-Opener-Policy`. O build falha se `VITE_SUPABASE_URL` faltar ou for inválida.
  - A CSP libera só a própria origem e a origem do Supabase (API, funções e fotos assinadas), mais `blob:` para imagens. Não há `unsafe-inline` nem `unsafe-eval`; o Zod roda sem compilação por `new Function` (`src/lib/zod-config.ts`). Se a instalação usar um domínio próprio para o Supabase, o build precisa usar essa URL.
  - Cada arquivo de `assets/` do build ganha a sua regra imutável; não há regra `/assets/*`. Um arquivo ausente recebe o shell com `no-cache`, e não com cache de um ano. O build falha se as regras passarem do limite de 100 do Pages.
  - Roteamento: sem `404.html` no build, o Pages devolve o shell (status 200) para qualquer rota sem arquivo, como `/app` ou `/app/animais/<id>`. Não é preciso `_redirects`. O próprio `_headers` não é servido.
  - O Pages redireciona `/index.html` para `/` (308). O service worker guarda uma cópia conferida do shell sem a marca de redirecionamento, e o app abre sem conexão (B-33, corrigida).
  - HSTS e o certificado ficam com a hospedagem; conferir no piloto.
  - Comando usado: `npx wrangler pages dev <pasta do build> --ip 127.0.0.1 --port <porta>`, com o wrangler instalado fora do projeto.
- **Instalação:** exige HTTPS (ou `localhost`) e navegador compatível. Verificado com o Chromium: nenhum erro de instalabilidade (`Page.getInstallabilityErrors`). No Android (Chrome), o menu do painel mostra "Instalar aplicativo" quando o navegador oferece a instalação. No iPhone (Safari), a instalação é manual: Compartilhar → Adicionar à Tela de Início.
- **Teste E2E da PWA:** `npm run test:e2e:pwa` (`playwright.pwa.config.ts`). Ele **reseta o banco local**, gera o build e sobe a prévia. São 6 casos:
  - manifest, ícones e cabeçalhos;
  - cache só com arquivos estáticos depois de navegar com dados;
  - aviso "Sem conexão" com o relatório carregado ainda legível e exportável;
  - app aberto sem rede, que volta sozinho;
  - operação sem rede que não aparece como concluída nem é enviada depois;
  - saída da conta sem sessão nem dados.

### 2.8 Acréscimos verificados em E7

- A migração `20261209000100_team_status_history.sql` é aplicada por `start`, `db:reset` e pelos scripts de teste. Ela cria o histórico de ativação de membros e substitui `team_set_active` e `audit_list`, com a mesma assinatura. Não há Edge Function nova, e o stack não precisa ser reiniciado.
- **Motivo da desativação e da reativação (B-13):** passa a ficar só no histórico de ativação. A auditoria guarda a referência (`history_id`), e a tela de Auditoria continua mostrando o motivo. Eventos anteriores à migração conservam o motivo na própria auditoria.
- **Origens CORS (B-12):** só `APP_ALLOWED_ORIGINS` é lida; o nome antigo `TEAM_ADMIN_ALLOWED_ORIGINS` foi removido.
- **Avaliação dos arquivos armazenados (B-21):** `npm run admin:storage-audit` (§2.6), somente leitura. Não há migração nem Edge Function nova.
- A migração `20261212000100_b36_photo_retirement.sql` acrescenta a retirada de foto (B-36): campos de retirada em `animal_photos`, a RPC `animal_photo_retire` e o motivo `retired_photo` na limpeza; substitui, com a mesma assinatura, `animal_photo_list`, `animal_photo_access`, `portal_photo_paths`, a verificação de envio e decisão de publicação e as funções da limpeza. A função `animal-photos` passa a aceitar o pedido de retirada; num ambiente já implantado, aplicar a migração e publicar a função de novo.
- A migração `20261210000100_storage_cleanup.sql` acrescenta a limpeza de órfãos (A-07, C-08; ver §5). Ela substitui, com o mesmo corpo e a mesma assinatura, as funções de registro de foto, comprovante e logotipo e a validação dos comprovantes, acrescentando só a trava da limpeza. Não há Edge Function nova.

## 3. Implantação piloto Supabase Cloud

Roteiro detalhado, com o que o responsável precisa providenciar, quem executa cada passo, resultado esperado e evidência: [docs/18](18-roteiro-piloto.md). **Executado em 11 e 12/12/2026**, com dados sintéticos, no plano Free, região São Paulo, com hospedagem no Cloudflare Pages; resultados e desvios em docs/16, Parte 15.

**Lições do piloto que valem para qualquer instalação:**
- **RLS automático do painel:** a opção cria a função `public.rls_auto_enable()`, executável por `anon` e `authenticated`. Depois das migrações, revogar: `revoke execute on function public.rls_auto_enable() from public, anon, authenticated;` (o gatilho continua ligando a RLS) e conferir que `anon` executa só as 4 funções públicas.
- **Ordem:** projeto, migrações, painel do Auth (JWT, senha, hook) e funções antes do site; as variáveis das funções, as URLs do Auth e o SMTP depois, porque dependem da origem do site.
- **`APP_TRUSTED_PROXY_HOPS=2`** no Cloud (§2.5).
- **Chave publicável:** colar exatamente o valor do painel, sem `<`, `>` nem pontuação, e conferir a chave do `dist/` contra a API antes de publicar (roteiro, 5.1a).
- **Segredos no terminal:** digitar a chave só quando o terminal pedir, nunca dentro do comando, para que ela não vá para o histórico.
- **SMTP:** usar a senha de app do provedor, que é diferente da senha do banco.

1. Criar projeto próprio, sem reutilizar instalação de outra organização. Registrar ref e região em configuração administrativa não pública. Conferir limites do plano.
2. Com autorização explícita, autenticar a CLI (`supabase login`), vincular ao projeto piloto (`supabase link --project-ref <ref-do-piloto>`), verificar ref ativa e migrations; revisar SQL e backup. Usar `supabase db push --remote --dry-run` e `supabase db push --remote` se suportados pela versão fixada; conferir `--help` antes de executar. Não enviar seed fictícia para produção. Nunca usar `db reset --remote`.
3. Criar/configurar buckets privados e implantar Edge Functions autorizadas usando comandos verificados (`supabase functions deploy <nome>`; em E2: `team-admin` e `animal-photos`; em E4: `financial-attachments`; em E5: `portal-interest`, `portal-photos` e `institution-brand`, com `verify_jwt` desligado só nessas três; conferir que os buckets `animal-photos`, `financial-attachments` e `institution-brand` continuam sem políticas para clientes), secrets no painel/CLI, schemas/grants/RLS e RPCs conforme documento 05. Desabilitar Realtime no painel e localmente; conferir ausência de publicação de domínio e testar subscrições bloqueadas.
4. Em Auth, desabilitar autocadastro público da equipe, configurar Site URL e allowlist restrita de redirect URLs (incluindo recuperação e convite), expiração JWT proposta de 15 minutos e SMTP próprio. **Habilitar o Custom Access Token Hook** (Auth Hooks → Postgres function `app_private.auth_access_token_hook`) antes de liberar acesso e testar que conta desativada não entra nem renova sessão (checklist obrigatório de E7). Configurar host/porta/TLS, usuário, senha e remetente verificado conforme provedor; testar convite, reset, expiração e erros com contas sintéticas. Não divulgar segredos nem confiar em redirecionamentos arbitrários.
5. Configurar frontend com URL/chave pública do piloto, executar build verificado, hospedar em HTTPS e validar rotas SPA, headers/CSP, manifest e service worker. Configurar origem CORS e políticas de cache de acordo com 05. Provisionar gestor e configurar marca institucional, fuso e seções públicas inicialmente desativadas.
6. Rodar T01–T13 aplicáveis do documento 07. Habilitar portal/formulário somente após testes negativos de autorização, antiabuso e mídia. Se testes mínimos falharem, manter demonstração restrita com dados sintéticos. Não declarar prontidão para produção.

## 4. Bootstrap administrativo

Procedimento a implementar em E1: administrador de infraestrutura autorizado cria/convida conta no Supabase Auth pela via administrativa, sem senha fixa no Git. Backend/rotina administrativa dedicada verifica UUID existente e estabelece `profiles` como gestor ativo sob lock administrativo e auditoria; operação de bootstrap idempotente, executável apenas enquanto não houver gestor ativo em instalação nova. Perfil inexistente/inativo não tem privilégios de domínio. Não oferecer endpoint público de bootstrap nem permitir que `user_metadata` defina papel. Em falha entre Auth e PostgreSQL, manter acesso negado e reconciliar; registrar evidência sem segredos. **Comando verificado em E1 (stack local, 04/12/2026):**

```bash
npm run admin:bootstrap -- --local --email gestor@exemplo.test --name "Gestor Exemplo"
```

- `--local` lê a URL e a chave `service_role` de `npx supabase status -o env` e só aceita `127.0.0.1`/`localhost`. A chave nunca é impressa. Em ambiente autorizado (piloto), definir `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` e `SITE_URL` no ambiente do operador, fora do repositório, e omitir `--local`. Esse uso remoto depende de autorização (07 §3); foi executado no piloto em 11/12/2026, com uma chave de servidor temporária digitada pelo responsável e apagada depois (docs/16, P15.2).
- Fluxo: (1) `admin_bootstrap_status` verifica se a instalação está aberta, sem criar contas se não estiver; (2) convite pela Admin API do Auth com redirecionamento para `/convite` (nenhuma senha fixa); (3) `admin_bootstrap_first_manager` cria o perfil de gestor ativo sob o lock de `admin_control` e registra auditoria.
- Resultado esperado: JSON com `status: "bootstrapped"` e e-mail de convite. Repetir para o mesmo e-mail retorna `already_bootstrapped` (idempotente) com `invite_sent: false`: enquanto a conta não aceitou o convite, nada é reenviado (B-40). Para gerar outro convite, acrescente `--reenviar-convite`; o link anterior deixa de valer. Com a instalação já inicializada, outro e-mail é recusado sem criar conta.
- Reconciliação: se o Auth criar a conta e o perfil falhar, a conta fica sem acesso; repetir o mesmo comando localiza a conta pelo e-mail e conclui o bootstrap.
- Permissões: as RPCs administrativas só são executáveis por `service_role`; `anon` e `authenticated` não têm acesso (verificado por pgTAP e integração). Após sucesso, validar login, gestão de equipe e proteção do último gestor. Recuperação extraordinária de gestor exige autorização e procedimento de infraestrutura documentado, não elevação via frontend.

## 5. Manutenção de arquivos e limpeza de órfãos

Uploads temporários recebem caminhos aleatórios, prazo de vinculação e metadados verificados. Rotina administrativa identifica objetos antigos sem referência em fotos, publicação, comprovantes, anexos de pendência ou marca; inclui referências indiretas e operações ainda em andamento. Primeiro gerar dry-run com contagem e identificadores técnicos, sem PII. Após período de carência configurado e aprovação, bloquear/revalidar referências antes de remoção pela API Storage; coordenar com fluxo de vinculação para impedir corrida. Não apagar diretamente linhas de `storage.objects` nem objetos referenciados. Registrar resultado, falhas e retry idempotente. Testar em piloto com objetos ativos, temporários e órfãos; usar backup antes de limpeza real. E1–E7 definem rotina, período e mecanismo de agendamento (manual inicialmente aceitável).

### 5.1 Rotina implementada na E7 (A-07, C-08), verificada só no stack local isolado

- **O que é órfão:** objeto criado antes do fim da carência e sem referência. Isso inclui:
  - fotos internas sem registro;
  - comprovantes sem registro, ou registrados mas nunca vinculados a lançamento nem citados por nenhuma pendência, em qualquer situação (C-08);
  - qualquer objeto da marca que não seja o logotipo atual.

  Fotos registradas e ativas nunca são órfãs (o registro é permanente), e as fotos da publicação são as mesmas. O arquivo de uma foto retirada (B-36) que tenha ficado no bucket entra no plano com o motivo `retired_photo`.
- **Execução:** manual, pelo operador, fora do navegador, com a chave de servidor. O agendamento automático não foi implementado.
- **Simulação (não remove nada):**

  ```
  npm run admin:storage-cleanup -- --local plan --grace-hours 168 --details
  ```

  Grava o plano e mostra as contagens por bucket e motivo e, com `--details`, os caminhos (aleatórios, sem dado pessoal). A carência vai de 24 a 8760 horas; o padrão é 168 (7 dias).
- **Execução aprovada,** depois de conferir a simulação e fazer backup do banco e do Storage:

  ```
  npm run admin:storage-cleanup -- --local execute --run <id do plano> --confirm
  ```

  - **Confirmação:** sem `--confirm`, nada é removido.
  - **Revalidação:** a execução roda em lotes. Cada item é revalidado sob trava e, se deixou de ser órfão desde a simulação, fica de fora.
  - **Conferência antes de remover:** todo item reservado, de plano válido ou vencido, é conferido de novo antes de ir à remoção. Se houver referência (foto registrada, comprovante vinculado ou citado por pendência, logotipo atual), o arquivo é preservado, continua bloqueado e fica registrado como falha por referência.
  - **Remoção:** pela API do Storage. O banco confere que cada objeto sumiu.
  - **Falhas e quedas:** ficam registradas. Repetir o mesmo comando tenta de novo só o que falta, inclusive o que uma execução interrompida deixou reservado.
  - **Auditoria:** registra a simulação, cada reserva (na mesma transação) e cada encerramento, com as contagens.
  - **Plano com mais de 24 h:** não reserva mais nada. Os itens ainda não reservados precisam entrar numa nova simulação, aprovada de novo. Os já reservados continuam bloqueados para registro e vínculo e são removidos ao repetir o comando: foram revalidados dentro do prazo, e nenhuma referência nova pôde surgir desde então. Uma reserva nunca é liberada, porque uma execução anterior pode ainda estar removendo o objeto.
  - **Simulação com `--details`:** lista o plano inteiro em páginas e acusa erro se a listagem não bater com o total.
- **Corrida com envios:** a limpeza e o registro de foto, comprovante e logotipo usam a mesma trava por caminho. Um caminho reservado pela limpeza é recusado pelo registro, e um comprovante reservado não pode mais ser vinculado nem citado por pendência.
- **Fora do ambiente local:** sem `--local`, com `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` definidas fora do repositório. Só em ambiente autorizado (§3), nunca a partir do navegador.
- **Verificado na E7:** os comandos acima, rodados no stack isolado, a partir da pasta dele, para o `--local` apontar para ele. Também foram verificadas as recusas de carência inválida e de execução sem `--confirm`. No piloto (12/12/2026), só a simulação, com carência de 24 h: zero itens, então a execução ainda não foi exercitada fora do isolado (docs/16, P15.14).

### 5.2 Semente sintética de volume para o T12 (docs/18, D2 b)

Cria dados fictícios em volume num ambiente autorizado, para medir as telas no aparelho real. Usa a conta de gestor e a chave publicável, só pelas RPCs da interface (validação, auditoria e idempotência), sem chave de servidor. Nada é publicado no portal, e não há fotos.

```
npm run admin:pilot-seed -- --url https://<ref>.supabase.co --publishable-key sb_publishable_... --email <e-mail do gestor>
```

- **Senha:** pedida no terminal, sem eco; nunca é impressa nem gravada. Sem terminal interativo, vem de `CAMPUSPET_SEED_PASSWORD` (uso só em teste local).
- **Recusas:** URL sem HTTPS (exceto 127.0.0.1/localhost), chave fora do formato `sb_publishable_…` (uma chave de servidor é recusada), conta que não seja de gestor ativo.
- **Volume:** o de docs/18, D2 b (300 animais, ficha pesada com 600 eventos e 500 registros de histórico, 5.000 lançamentos em 5 anos, 50 estornos).
- **Etiqueta:** cada execução nova recebe uma etiqueta aleatória (`T12-xxxxxx`), usada nos nomes dos animais e das categorias e impressa no início, junto com a data de referência.
- **Retomada:** se cair no meio, repetir o comando com `--etiqueta` e `--data-base` impressos na primeira execução completa o que faltou, sem duplicar: cada evento de saúde leva o próprio número na descrição, e só os ausentes são criados; o histórico da ficha pesada é contado antes, e cada edição confere a versão do animal; lançamentos e estornos usam chave de idempotência determinística. Sem a mesma data, o banco recusa as chaves reaproveitadas com outro conteúdo, e o script avisa.
- **Uma execução por vez:** o script cria uma trava da etiqueta no diretório temporário da máquina e recusa outra execução com a mesma etiqueta enquanto a primeira roda (duas ao mesmo tempo poderiam contar os mesmos eventos e duplicá-los). A trava é liberada ao terminar, inclusive em erro ou Ctrl+C; se o computador desligar no meio, a mensagem indica o arquivo a apagar. A trava não alcança outra máquina: rodar a semente de um só computador.
- **Origem:** cada animal da semente leva nas observações internas uma marca calculada a partir da etiqueta. Um animal com o nome da semente sem essa marca, ou arquivado, faz o script parar antes de criar ou alterar qualquer coisa.
- **Irreversível:** histórico e auditoria só aceitam inclusão; os dados sintéticos somem só com a exclusão do ambiente. Não usar em instalação com dados reais.
- **Verificado:** no isolado (testes `tests/unit/pilot-seed-lib.test.ts` e `tests/integration/pilot-seed.test.ts`, e execução completa, 0,4 min). Ainda não executado no piloto.

## 6. Privacidade e anonimização administrativa

Gestor acessa ação restrita para registros encerrados, sujeita à política institucional e à autorização aplicável. Conferir identidade e finalidade do pedido fora do sistema quando necessário; avaliar retenção/obrigações de guarda, localizar dados em solicitações, adoções, doações, perfis encerrados, anexos e payloads. Pré-visualizar o que será anonimizado, exigir justificativa e confirmação, usar RPC autorizada e auditada; remover ou generalizar campos pessoais que não precisam ser mantidos, preservar IDs, autoria técnica, valores e fatos históricos. Não copiar PII para evento de auditoria, razão de decisão, fingerprint ou resposta idempotente. Anexos e logs seguem processo seguro de retenção e limpeza; backups expiram conforme política, restauração deve reaplicar registros de anonimização quando necessário. Não excluir último gestor nem romper FKs. Testar negativas por perfil, preservação de histórico e ausência de PII residual indevida. Procedimento não substitui análise de LGPD da instituição.

## 7. Atualizações, backup e restauração

Antes de atualização, registrar versão do app, migrations, configuração e momento de corte; criar backup consistente e criptografado do banco (inclusive dados de Auth conforme recursos da plataforma) e cópia dos bytes de Storage, não só metadados. Preservar configurações/segredos separadamente com acesso restrito. Definir periodicidade, retenção e responsáveis com a instituição; não presumir que o plano gratuito oferece todas as opções de backup. Validar integridade e restaurar em ambiente isolado antes de aplicar migrations revisadas no piloto/produção. Verificar contagem de registros, vínculos de objetos, RLS, gestor, Auth, funções, login e operação de domínio; não reusar segredos de produção no teste. Registrar tempo, perdas e procedimento de recuperação. Atualização falha exige plano de restauração ou migração corretiva, nunca reset remoto. Antes de uso real, validar a política institucional completa.

### 7.1 Procedimento ensaiado no piloto (12/12/2026, CLI 3.5.0, dados sintéticos)

Resultado: nenhuma perda de dados do domínio, contas ou arquivos; cerca de 1 h do corte à conferência prática (docs/16, Parte 15). Passo a passo completo, com quem executa e as evidências: docs/18, fase 8.

**Backup (precisa do Docker aberto, porque a CLI roda o `pg_dump` em contêiner):**
1. Corte: desligar o portal, desconectar todos menos o operador, conferir `pg_stat_activity` e registrar commit, `migration list --remote=<ref>` e as contagens por tabela, de `auth.users` e de `storage.objects` por bucket.
2. Dump, sempre com caminho absoluto numa pasta fora do repositório e de pastas sincronizadas (repetir antes com `--dry-run`):
   - `npx supabase db dump --remote=<ref> --role-only -f <pasta>/roles.sql`
   - `npx supabase db dump --remote=<ref> -f <pasta>/schema.sql`
   - `npx supabase db dump --remote=<ref> --data-only --use-copy -f <pasta>/data.sql`
3. Storage: `rclone copy` de cada bucket pelo protocolo S3 do projeto, com uma chave S3 temporária digitada só no terminal do operador (variáveis `RCLONE_CONFIG_<NOME>_*`, sem arquivo de configuração); manifesto SHA-256 por arquivo; conferir que os caminhos batem com `storage.objects` do dump.
4. Repetir as contagens (devem ser iguais), religar o portal, compactar com senha (no piloto, 7-Zip AES-256 com nomes criptografados), testar o pacote e só então apagar os arquivos abertos. Apagar a chave S3 temporária ao fim. Se o trabalho for interrompido antes do pacote testado, apagar os arquivos abertos na mesma sessão e conferir pela listagem da pasta. Se o backup puder conter qualquer dado pessoal real, mesmo acidental, gravar desde o início num volume criptografado, sem a etapa em claro (roteiro, D5).

**Restauração num stack local exclusivo** (pasta própria, portas próprias, nunca vinculada, variáveis das funções e `storage.s3_protocol.enabled` definidos antes do primeiro `start`):
1. `npx supabase start --workdir <pasta>` com `supabase/migrations` vazia.
2. Importar `roles.sql` com `psql` no contêiner do banco.
3. **Passo manual:** `grant app_api_owner to postgres; create schema app_private; grant usage, create on schema app_private to app_api_owner; grant usage, create on schema public to app_api_owner;` O dump de papéis não leva a concessão, e o de schema só concede as permissões no fim, depois de transferir a posse das funções.
4. Importar `schema.sql` (como `postgres`) e `data.sql` como superusuário local `supabase_admin`, porque o arquivo define `session_replication_role = replica`.
5. Copiar os arquivos de migração do commit registrado, `npx supabase migration repair --status applied <versões> --workdir <pasta>` e comparar `migration list --workdir <pasta>` com o registro do corte. Nunca `db reset` nesse stack.
6. Enviar os arquivos com `rclone copy … --ignore-times --no-update-modtime` para o S3 local, depois de conferir que o destino é `127.0.0.1`. Sem essas opções, o rclone considera presentes os arquivos cujos metadados vieram do dump e não envia os bytes. Cada objeto ganha uma versão nova, com o mesmo identificador.
7. Conferir contagens, hashes de todos os arquivos (baixados de volta), ausência de políticas para clientes nos buckets, URL assinada do portal com a base do stack local e, na interface, ficha com foto, comprovante para o perfil autorizado e recusa para o outro voluntário.
8. Ao terminar, `npx supabase stop --no-backup --workdir <pasta>` e apagar a pasta: o stack contém os dados restaurados.

## 8. Auto-hospedagem e publicação

Auto-hospedagem continua objetivo arquitetural, mas o guia completo e sua validação podem ser posteriores ao marco de 20/12. Exige versões compatíveis, Docker/serviços, proxy TLS, SMTP, persistência, secrets, monitoramento, atualizações, backup e restauração. Não afirmar suporte testado sem evidência. Repositório permanece privado até autorização de publicação, revisão de titularidade/créditos e dependências, histórico de segredos, segurança e privacidade. MIT é licença pretendida, não efetivada.

## 9. Referências técnicas e pendências

- [Supabase CLI](https://supabase.com/docs/reference/cli/introduction) e [fluxo local/remoto](https://supabase.com/docs/guides/local-development/cli-workflows).
- [Realtime Settings](https://supabase.com/docs/guides/realtime/settings) e [CLI config](https://supabase.com/docs/guides/local-development/cli/config).
- [SMTP](https://supabase.com/docs/guides/auth/auth-smtp), [Storage access control](https://supabase.com/docs/guides/storage/security/access-control), [Edge Functions](https://supabase.com/docs/guides/functions/deploy).

Pendente: E0/E1 fixar stack, versões, scripts, nomes de buckets e funções, secrets, bootstrap, limites de abuso, retenção e provedores. Atualização de 12/12/2026: a instalação Cloud do piloto, o backup e a restauração foram executados e registrados (docs/16, Parte 15; §3 e §7.1); a limpeza de órfãos no piloto não foi executada. Não há validação para uso com dados reais.
