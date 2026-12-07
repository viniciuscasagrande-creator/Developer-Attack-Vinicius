# Developer Attack Vinicius — sistema (Node.js + React + SQLite)

Versão completa do painel de atividades do **Radar de Talentos**, com servidor próprio e banco de dados.
Tudo o que o painel HTML faz, e mais:

- **Tempo real**: quando alguém muda algo, todos os navegadores abertos atualizam na hora, com aviso de quem mudou.
- **Atividade da equipe**: feed com cada mudança, quem fez e quando, filtrável por pessoa.
- **Burndown** do escopo, com previsão de término no ritmo atual.
- **Desfazer no servidor**: as últimas 60 mudanças podem ser desfeitas, por qualquer usuário.
- **Paleta de comandos** (`Ctrl+K`): busca atividades, telas e ações. Atalhos: `N` nova atividade, `/` buscar, `Esc` fechar.
- **Ata com tempos clicáveis**: cada `[mm:ss]` do relatório leva ao trecho da transcrição.
- **Exportar CSV** da lista filtrada (abre no Excel) e **backup JSON** para baixar e importar.
- Tema claro, escuro ou automático.

## Rodar

Precisa do **Node.js 22.13 ou mais novo** (o banco usa o SQLite que já vem no Node, sem instalar nada).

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

Para outras pessoas da rede acessarem, abra `http://<ip-do-seu-computador>:5518`. Variáveis: `PORT` (padrão 5518), `HOST` (padrão 0.0.0.0) e `DB_FILE` (padrão `server/data/painel.db`).

> Não há login: quem acessa o endereço pode editar. Antes de expor na internet, coloque o servidor atrás de um acesso autenticado.

## Estrutura

| Pasta | O que é |
|---|---|
| `shared/domain.js` | Regras de negócio usadas pelo servidor e pelo React: status, prioridade ITIL, horas úteis, relógio de SLA. |
| `server/src/db.js` | Abre o SQLite e cria as tabelas. |
| `server/src/store.js` | Todas as operações (status, subtarefas, comentários, etapas, aceite, SLA, desfazer, importar). |
| `server/src/app.js` | API REST em `/api` e eventos em tempo real em `/api/events`. |
| `server/seed/` | Conteúdo inicial: atividades, ata e transcrição, extraídos do `../index.html`. |
| `server/test/` | Testes (`node --test`). |
| `client/src/` | React: `App.jsx` (layout, atalhos, paleta), `Drawer.jsx` (detalhe da atividade), `views/` (uma tela por arquivo). |
| `scripts/extract-seed.mjs` | Gera `server/seed/` a partir do `../index.html` (`npm run seed:extract`). |

## Dados

- O banco fica em `server/data/painel.db`. Na primeira execução ele é preenchido com o conteúdo da ata.
- **Backup e importação** (menu lateral) baixa e restaura o estado completo. Também aceita o backup copiado do painel HTML publicado, para migrar o andamento de lá para cá.
- "Restaurar conteúdo original da ata" volta tudo ao início (dá para desfazer).

## API

| Método | Rota | O que faz |
|---|---|---|
| GET | `/api/state` | Estado completo |
| GET | `/api/feed?limit=80` | Últimas mudanças |
| GET | `/api/events` | Tempo real (Server-Sent Events) |
| GET | `/api/docs/ata`, `/api/docs/transcricao` | Documentos |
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
