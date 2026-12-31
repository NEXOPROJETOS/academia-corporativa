# Academia Corporativa

## Organização

- `index.html` carrega os arquivos em `assets/css/index/` e `assets/js/index/`.
- `supabase/schema.sql` define o banco, as políticas RLS e o Storage.
- `supabase/migration-regras-no-servidor.sql` aplica as regras de negócio do servidor e os RPCs usados pelo front-end.
- `supabase/migration-estrutura-organizacional.sql` adiciona organizações, unidades, setores, vínculos e isolamento organizacional.
- `supabase/bootstrap-admin.sql` é executado manualmente no Supabase para configurar a primeira conta administrativa.

O perfil principal apresenta o desenvolvimento profissional; os registros e recursos legados de avatar e ranking permanecem no código, mas não são destacados na navegação de aprendizado. Em projetos Supabase já existentes, faça primeiro um backup e execute, nessa ordem, `supabase/schema.sql`, `supabase/migration-regras-no-servidor.sql` e `supabase/migration-estrutura-organizacional.sql` no SQL Editor do Supabase. Valide as migrações em staging antes da produção. A função `ranking_xp` calcula os placares semanal e mensal sem expor o histórico detalhado de pontos. O ranking considera a semana de segunda a domingo e o mês do calendário, atualizando os períodos automaticamente.

## Estrutura organizacional

- `organizations`, `units` e `sectors` usam IDs UUID próprios; setores de unidades distintas podem ter o mesmo nome.
- `memberships` permite vários vínculos por pessoa, com funções `organization_admin`, `unit_admin`, `sector_manager` e `collaborator`. O perfil global `admin` continua sendo o administrador geral; a autenticação existente não é substituída.
- Os módulos continuam usando `app_records`, agora com `organization_id`, `unit_id`, `sector_id`, `created_by` e `status`. Chaves estrangeiras compostas, triggers, RPCs e RLS validam os vínculos no servidor.
- O administrador geral cria a primeira organização em **Administração → Organizações**. A criação também concede a ele um vínculo de administrador da organização e seleciona esse escopo. Cadastre unidades e setores, depois associe as contas existentes aos escopos e funções adequados.
- Contas sem vínculo ativo não recebem acesso aos dados organizacionais. A conta global `admin` mantém acesso administrativo para configurar a estrutura.
- Registros anteriores são mantidos sem classificação (`organization_id` vazio); não são atribuídos automaticamente. O administrador geral pode associá-los individualmente nessa área, após confirmar sua origem. Revise esses registros antes de conceder acesso. Organizações, unidades, setores e vínculos são desativados logicamente; a migração não apaga registros antigos.
- `profiles.points` e `profiles.xp` continuam sendo atributos globais da conta, conforme o comportamento existente; a migração não distribui saldos históricos entre organizações. Portanto, eles não representam carteiras independentes por organização.
- O seletor de organização, unidade e setor prepara a escolha localmente; apenas o botão **Aplicar seleção** salva o escopo e recarrega os dados uma vez. É possível cancelar antes de aplicar. A autorização efetiva continua sendo aplicada pelo PostgreSQL/RLS, inclusive em chamadas diretas à API e nos arquivos privados.

Os testes transacionais estão em `supabase/tests/estrutura-organizacional.sql`. Execute-os somente em staging/desenvolvimento com uma conta ativa não administradora; o script exige essa conta de teste e termina com `ROLLBACK`. Incluem setores de mesmo nome, múltiplos vínculos, isolamento entre organizações/setores, associação incompatível, desativação lógica e prevenção de duplicatas. A concorrência deve também ser exercitada com sessões simultâneas em staging.

O histórico de comunicados fica em **Atualizações**, acessível pela Biblioteca. A equipe pode criar comunicados, novidades e melhorias, salvar rascunhos, agendar ou fixar publicações e anexar imagens.

Os estilos estão divididos em `base`, `navigation`, `components`, `pages` e `corporate`. Os scripts são carregados em ordem e separados em `data`, `security`, `helpers`, `rules`, `demo`, `navigation`, `learner`, `admin` e `events`. Como os scripts são clássicos (não módulos ES), mantenha a ordem das referências no HTML.

No editor da prova, a equipe pode gerar sugestões de múltipla escolha localmente, sem enviar o conteúdo a um serviço externo. Para evitar alternativas desconexas, o gerador usa estruturas explícitas: etapas identificadas (por exemplo, `ETAPA 1: PLANEJAMENTO`), quantidades destacadas em negrito, siglas com iniciais destacadas (por exemplo, `**O**uvir, **R**econhecer, **A**gir`) e processos em listas numeradas com pelo menos três passos. Se não encontrar uma dessas estruturas, não cria perguntas. Revise as sugestões e salve-as antes de liberá-las.

Cada pessoa pode escolher entre o tema claro e o tema escuro com degradê em **Minha conta**. O degradê existente é mantido como tema padrão.

## Segurança: limites atuais e próximos passos

- HTML, CSS e JavaScript entregues ao navegador podem ser lidos e copiados. Separar arquivos melhora manutenção, mas não protege o código-fonte.
- A chave `publishable` do Supabase é usada no navegador e não deve ser tratada como senha. Nunca coloque uma chave `service_role` ou outro segredo em arquivos públicos.
- As políticas RLS em `supabase/schema.sql` são parte essencial do controle de acesso. Mudanças de perfil e permissões devem continuar protegidas no banco, não apenas por verificações JavaScript.
- Pontos, progresso, tentativas, certificados e inscrições devem ser alterados pelos RPCs da migração `supabase/migration-regras-no-servidor.sql`; aplique-a no Supabase antes de publicar o front-end correspondente.
- A validação e a autorização no navegador melhoram a experiência, mas não substituem validação no servidor e políticas RLS.
- PHP só deve ser introduzido como backend real, hospedado em servidor configurado, para operações que precisam de confiança ou segredos. Apenas renomear páginas para `.php` não protege o conteúdo que ainda é enviado ao navegador. A migração requer definir a hospedagem e a interface entre PHP, Supabase e a autenticação atual.

## Testes da seleção organizacional

Execute `node --test tests/*.test.cjs` (Node.js 18+). Os testes simulam o Supabase, sem acessar nem alterar dados reais. Cobrem troca de organização, falhas de sincronização e recuperação, concorrência de seleções, permissões e preservação do escopo dos registros.

A seleção é bloqueada durante o carregamento. Se a recarga falhar, o aplicativo tenta restaurar o escopo anterior no servidor antes de restaurar os dados locais. Se isso não for possível, a plataforma exige recarregamento. Vínculos de outros usuários não determinam o papel da sessão. Quando não há organização ativa, a auditoria do aplicativo não gera novos registros órfãos (a migração não permite gravá-los); os logs de autenticação e a auditoria organizacional do Supabase não são alterados.

## Aulas em vídeo

A guia **Vídeos** reúne as aulas acessíveis no escopo escolhido, sem baixar os arquivos durante a listagem. A assinatura temporária do arquivo é solicitada apenas quando a aula é aberta ou quando o usuário pede uma nova tentativa de carregamento. Aulas sequenciais ainda bloqueadas não podem ser abertas por essa guia.

Para arquivos próprios, prefira MP4 com vídeo H.264 e áudio AAC, ou WebM. Links HTTPS diretos também dependem dos codecs e do servidor de mídia; nas aulas do YouTube, use os endereços watch, youtu.be, shorts, live ou embed. A reprodução incorporada depende da autorização do proprietário do vídeo. O controle de trechos assistidos aplica-se aos arquivos e aos links diretos; o YouTube mantém a conclusão manual existente.

Os testes automatizados de mídia verificam assinatura, progresso, retomada, erro, retry e permissões por meio de um player simulado. Não substituem testes de reprodução de arquivos reais em Chromium, Safari e Firefox, nem testes de autorização no Supabase de staging.

## Executar

Abra `index.html` para acessar a plataforma. Em produção, sirva os arquivos por HTTPS e mantenha as políticas RLS do Supabase habilitadas.
