# Developer Attack Vinicius — sistema (Node.js + React + SQLite)

Versão completa do painel de atividades do **Radar de Talentos**, com servidor próprio e banco de dados.
Sistema de trabalho no estilo **ClickUp**, com servidor próprio e banco de dados. Tudo o que o painel HTML faz, e mais:

> **O sistema trabalha sobre SLA e ITIL.** Toda atividade tem tipo ITIL (Incidente, Problema, Requisição de mudança, Requisição de serviço), prioridade pela matriz impacto × urgência (P1–P4) e prazos de resposta e resolução em horas úteis, com o relógio pausado em espera. Relatórios, telas e e-mails registram essa metodologia.


- **Espaços → pastas → listas**, cada lista com seus próprios status (tipos: não iniciado, a fazer, em andamento, pausa o SLA, concluído). O Radar de Talentos vira o espaço "Radar de Talentos" › pasta "Ajustes da reunião de 04/12" › lista "Atividades".
- **Visões**: Lista (agrupável por status, responsável, prioridade, tag ou etapa), Quadro, Calendário (arrastar muda o prazo), Tabela (edição direta, ordenação, somas), Visão geral, Cronograma, SLA e Aceite. Filtros e **visões salvas**.
- **Tarefas completas**: vários responsáveis, tags, campos personalizados (texto, número, dinheiro, data, lista suspensa, caixa, link), subtarefas, checklist, dependências (bloqueia concluir), anexos (até 4 MB), cronômetro e registro de tempo, recorrência.
- **Caixa de entrada**: avisos de atribuição, mudança de status, comentários e **@menções**.
- **Docs**: páginas em Markdown por espaço (a ata e a transcrição viraram páginas).
- **Pessoas e permissões**: administrador, membro e convidado; convite por link para cada pessoa criar a própria senha.

- **Tempo real**: quando alguém muda algo, todos os navegadores abertos atualizam, com aviso de quem mudou (na hora no servidor local; em até 3 s na Vercel).
- **Pronto para a web**: Vercel + Neon Postgres, com senha de acesso para a equipe.
- **Atividade da equipe**: feed com cada mudança, quem fez e quando, filtrável por pessoa.
- **Burndown** do escopo, com previsão de término no ritmo atual.
- **Desfazer no servidor**: as últimas 60 mudanças podem ser desfeitas, por qualquer usuário.
- **Paleta de comandos** (`Ctrl+K`): busca atividades, telas e ações. Atalhos: `N` nova atividade, `/` buscar, `Esc` fechar.
- **Ata com tempos clicáveis**: cada `[mm:ss]` do relatório leva ao trecho da transcrição.
- **Relatórios** (botão no topo de toda tela ou `Ctrl+K` › Relatórios): nível **Completo**, **Médio** ou **Resumo**; escopo (tudo, um espaço ou uma lista), período, responsável e conteúdo (todas, pendentes, concluídas, atrasadas). Gera **PDF** com a logo (capa e cabeçalho de cada página) e **Excel** com as planilhas já formatadas como tabela (filtro em cada coluna, cabeçalho congelado, datas filtráveis). Processa concluídas, pendentes, em andamento, aguardando, atrasadas, vencendo em 7 dias, cumprimento do SLA, por responsável, lista, etapa e tipo ITIL. Baixar, compartilhar (celular) ou **enviar por e-mail** com os anexos. Todo relatório tem a seção "Metodologia: gestão por SLA (ITIL)". Código em `client/src/report/`.
- **Importar documento → tarefas** (botão "Importar" no topo ou `Ctrl+K`): Word (.docx), PDF, Excel (.xlsx), CSV, Markdown e texto. O arquivo é lido no navegador; títulos, linhas de tabela, itens de lista ou parágrafos viram tarefas, conforme o documento (dá para trocar o modo). Cada tarefa recebe **tipo ITIL e prioridade sugeridos pelo texto** (`suggestItil` em `shared/domain.js`), seção como tag, "Aceite"/critérios como checklist, prazo encontrado no texto e as **imagens como evidências anexadas** (pela legenda, ex.: "Figura 3 | RT-02"). Revisão antes de criar; lista nova já nasce com SLA ITIL; importar de novo o mesmo arquivo não duplica. Código em `client/src/importer/`.
- **Relatórios de projeto (avulsos)** (menu lateral "Relatórios de projeto", rota `#/relatorios`, ou `Ctrl+K`): relatórios **independentes das tarefas e das ordens de serviço**, mas ligados a um projeto (espaço) ou gerais. Cada um tem código (`REL-0001`), status (rascunho → em revisão → aprovado → publicado → arquivado), cliente/destinatário, período, autor, revisor, classificação (público/interno/confidencial/restrito), tags, resumo executivo e **classificação ITIL** (tipo, impacto × urgência → P1–P4 e metas de resposta/resolução em horas úteis).
  - **Seções**: texto (Markdown), indicadores, tabela (cola do Excel), gráfico de barras, **itens ITIL** (cada item com tipo, prioridade e meta de SLA), checklist, imagem com legenda, assinaturas/aprovação e quebra de página. Indicadores podem copiar os números atuais do projeto (opcional).
  - **Modelos**: em branco, status do projeto, relatório de incidente (ITIL), relatório técnico, ata de reunião e fechamento mensal/SLA; qualquer relatório pode virar **modelo salvo**.
  - **Exportar**: PDF (logo na capa e em todas as páginas, marca d'água em rascunho/revisão), Word (.docx editável), Excel (cada tabela numa planilha com filtro + planilha "Itens ITIL"), **pacote do sistema** (`.dav-relatorio.json`, cópia exata com imagens) e Markdown. Todos trazem "Metodologia: gestão por SLA (ITIL)". Envio por e-mail com PDF/Word/Excel anexos.
  - **Importar**: pacote `.dav-relatorio.json` (volta igual), Word, PDF, Excel, CSV, Markdown e texto viram seções (tabelas com as colunas do sistema voltam como itens ITIL, gráfico, indicadores ou checklist).
  - **Versões**: cada gravação guarda a anterior (até 40); dá para baixar o PDF de uma versão antiga ou restaurá-la. Salvamento automático e `Ctrl+S`; se outra pessoa salvou antes, o sistema avisa (não sobrescreve). Convidado/visualização só vê relatórios dos projetos liberados e só exporta. Código em `client/src/relatorios/` e `shared/reportdoc.js`.
- **Exportar CSV** da lista filtrada (abre no Excel) e **backup JSON** para baixar e importar.
- Tema claro, escuro ou automático.

## Rodar

Precisa do **Node.js 22.13 ou mais novo**. Localmente o banco é o SQLite que já vem no Node, sem instalar nada. Com `DATABASE_URL` definida, o sistema usa Postgres.

**Publicar na web (Vercel + Neon Postgres):** veja [DEPLOY-VERCEL.md](DEPLOY-VERCEL.md).

```bash
cd sistema
npm install
npm run build     # compila o React
npm start         # http://localhost:5518
```

Para desenvolver (recarrega sozinho ao salvar):

```bash
npm run dev       # React em http://localhost:5173, API em http://localhost:5518
```

Testes do servidor: `npm test`.

Para outras pessoas da rede acessarem, abra `http://<ip-do-seu-computador>:5518`. Variáveis: `PORT` (padrão 5518), `HOST` (padrão 0.0.0.0), `DB_FILE` (padrão `server/data/painel.db`), `APP_PASSWORD` e `DATABASE_URL`.

> **Senha de acesso:** defina `APP_PASSWORD` para exigir senha (obrigatória na Vercel). Sem ela, quem acessa o endereço pode editar. Veja `.env.example`.

## Estrutura

| Pasta | O que é |
|---|---|
| `shared/domain.js` | Regras de negócio usadas pelo servidor e pelo React: status, prioridade ITIL, horas úteis, relógio de SLA. |
| `server/src/db.js` | Banco: SQLite local ou Postgres (`DATABASE_URL`), mesma interface; cria as tabelas. |
| `server/src/auth.js` | Senha da equipe (`APP_PASSWORD`) e sessão em cookie assinado. |
| `api/index.js` · `vercel.json` | Entrada e configuração da Vercel (função serverless + arquivos estáticos). |
| `server/src/store.js` | Todas as operações (status, subtarefas, comentários, etapas, aceite, SLA, desfazer, importar). |
| `server/src/app.js` | API REST em `/api` e eventos em tempo real em `/api/events`. |
| `server/seed/` | Conteúdo inicial: atividades, ata e transcrição, extraídos do `../index.html`. |
| `server/test/` | Testes (`node --test`), rodam em SQLite e em Postgres (PGlite). |
| `client/src/importer/` | Importar documento: `parse.js` (lê .docx com JSZip, PDF com pdf.js, Excel com ExcelJS, CSV, texto), `transform.js` (vira tarefas, ITIL, checklist, evidências), `ImportBox.jsx` (janela de revisão). |
| `shared/reportdoc.js` | Formato dos relatórios de projeto: seções, limites, validação (`cleanDoc`), modelos, classificação ITIL e exportação em Markdown. Usado pelo servidor e pelo React. |
| `client/src/relatorios/` | Relatórios de projeto: `ReportsPage.jsx` (lista, novo, importar), `Editor.jsx` (editor, versões, e-mail), `common.js` (dados para exportar), `pdf.js`, `docx.js` (biblioteca docx), `xlsx.js`, `io.js` (pacote, Markdown e leitura de arquivos). |
| `client/src/report/` | Relatórios: `data.js` (processa as atividades e a metodologia SLA · ITIL), `pdf.js` (jsPDF, com a logo), `xlsx.js` (ExcelJS, tabelas com filtro), `ReportBox.jsx` (janela). PDF e Excel são carregados só quando usados. |
| `client/src/` | React: `App.jsx` (layout, atalhos, paleta), `Drawer.jsx` (detalhe da atividade), `views/` (uma tela por arquivo). |
| `scripts/extract-seed.mjs` | Gera `server/seed/` a partir do `../index.html` (`npm run seed:extract`). |

## Dados

- O banco fica em `server/data/painel.db`. Na primeira execução ele é preenchido com o conteúdo da ata.
- **Backup e importação** (menu lateral) baixa e restaura o estado completo. Também aceita o backup copiado do painel HTML publicado, para migrar o andamento de lá para cá.
- "Restaurar conteúdo original da ata" volta tudo ao início (dá para desfazer).

## API

Rotas novas da versão 2 (além das abaixo): `/api/spaces`, `/api/folders`, `/api/lists`, `/api/tags`, `/api/fields`, `/api/views`, `/api/pages` (POST cria, PATCH edita, DELETE exclui); por tarefa: `PUT /assignees`, `PUT /tags`, `PUT /fields/:fid`, `POST|DELETE /deps`, `POST /attachments`, `POST /timer/start|stop`, `POST /time`; `GET /api/attachments/:id`; `POST /api/notifications/read`; pessoas: `POST|PATCH /api/users`, `POST /api/users/:id/invite`, `GET|POST /api/invite/:token`, `POST /api/me/password`; importar tarefas: `POST /api/import/tasks` `{list_id | new_list:{space_id,name}, source, tasks:[{key,t,d,tipo,priority,due,section,checklist[]}]}` (membro ou admin; uma importação = um desfazer); relatório por e-mail: `POST /api/reports/email` `{to, subject, message, summary[], files:[{filename, content(base64)}]}` (membro ou admin; .pdf/.xlsx/.docx, até 3 arquivos e 3 MB; `label` muda o título do e-mail); relatórios de projeto: `GET|POST /api/reports`, `GET|PATCH|DELETE /api/reports/:id` (PATCH com `base_version`: 409 se outra pessoa salvou antes), `POST /api/reports/:id/duplicate` `{template?, title?, space_id?}`, `GET /api/reports/:id/versions[/:vid]`, `POST /api/reports/:id/versions/:vid/restore`, `POST /api/reports-import` `{package, space_id, template?}` (o `/api/state` traz a lista em `reports`, sem o conteúdo); etapas por lista: `PATCH /api/lists/:lid/stages/:num`, `POST …/start`. Login também aceita `{email, password}`.

| Método | Rota | O que faz |
|---|---|---|
| GET | `/api/state` | Estado completo |
| GET | `/api/feed?limit=80` | Últimas mudanças |
| GET | `/api/health` | Revisão atual, modo de tempo real e estado do login (aberta) |
| POST | `/api/login` · `/api/logout` | `{password}` → cookie de sessão (abertas) |
| GET | `/api/events` | Tempo real (Server-Sent Events; só no servidor local) |
| GET | `/api/pages/:id` | Página (Doc) com conteúdo |
| POST | `/api/tasks` | Nova atividade |
| PATCH / DELETE | `/api/tasks/:id` | Editar / excluir |
| POST | `/api/tasks/:id/status` | `{status}`: backlog, todo, doing, review, blocked, done |
| POST / PATCH / DELETE | `/api/tasks/:id/subtasks[/:sid]` | Subtarefas |
| POST | `/api/tasks/:id/comments` | `{txt}` |
| PATCH | `/api/etapas/:id` · POST `/api/etapas/:id/start` | Datas e validação · iniciar etapa |
| PATCH | `/api/ac/:id` · `/api/pd/:id` | Aceite · pontos em aberto |
| PUT | `/api/cfg` | Política de SLA e horário comercial |
| POST | `/api/undo` · `/api/import` · `/api/reset` | Desfazer · importar · restaurar |
| GET | `/api/export` | Baixar backup |

O cabeçalho `X-User` identifica quem fez a mudança (o nome escolhido na entrada).
