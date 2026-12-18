# CLAUDE.md — Developer Attack Vinicius

Painel de acompanhamento (estilo ClickUp) dos ajustes do **Radar de Talentos** combinados na reunião de 04/12/2026 entre a **Naila** (validação e produto) e o **Vinícius** (desenvolvimento). Responda em português.

Este repositório é o **painel de acompanhamento**, não o código do Radar de Talentos. Ver [README.md](README.md) para abrir e rodar.

## Arquivos

- `index.html` — o painel inteiro (HTML + CSS + JS num arquivo só, sem build, sem dependências).
- `README.md` — guia de uso e de onde editar.
- `Developer Attack Vinicius.code-workspace` — tarefas do VS Code (`Ctrl+Shift+B` sobe `python -m http.server 5517`).
- `.claude/launch.json` — mesma configuração de servidor local (porta 5517).
- `sistema/` — versão Node.js + React + SQLite (ver seção abaixo).

## Sistema Node.js + React (`sistema/`)

Reimplementação do painel com servidor próprio. Detalhes em [sistema/README.md](sistema/README.md).

- Stack: Express 5 · banco SQLite (`node:sqlite`, local) **ou** Postgres (`pg`, quando há `DATABASE_URL`) · React 19 + Vite 8 · JavaScript (sem TypeScript).
- `server/src/db.js` dá a mesma interface assíncrona aos dois bancos (`all/get/run/exec/tx`, marcador `?`). SQL novo precisa rodar nos dois: os testes rodam em SQLite e em PGlite.
- Web: Vercel (`sistema/api/index.js` + `sistema/vercel.json`, Root Directory = `sistema`) + Neon Postgres. Na Vercel não há SSE: o cliente consulta `/api/health` a cada 3 s. `APP_PASSWORD` é obrigatória lá. Guia: `sistema/DEPLOY-VERCEL.md`.
- Modelo v2 (estilo ClickUp): espaços → pastas → listas (status próprios por lista, com tipo backlog/open/active/pause/done; o status concluído sempre tem chave `done`), tarefas com responsáveis, tags, campos personalizados, dependências, anexos (base64 no banco, até 4 MB), tempo, recorrência, subtarefas (`parent_id`) e checklist; notificações (@menção), visões salvas, Docs (`pages`), pessoas com papéis admin/member/guest/viewer (viewer = somente visualização) e convites; `users.invite_only` impede usar a pessoa pela senha da equipe (vale também para quem já criou conta própria). O sistema é a central de atividades do Vinícius (vários projetos): convidado/visualização só vê os espaços liberados em `space_members` (Pessoas → botão de projetos); solicitações de tarefa (`requests`) e notificações por e-mail (Resend, `RESEND_API_KEY`). Esquema e migração automática v1→v2 em `server/src/schema.js` (rodada por `Store.open`). Snapshot do Neon antes da migração: `snap-lucky-art-b61qbsfg`.
- Integração DevCentral (`devcentral-api.vercel.app`, outra conta da Vercel, ligado ao repositório GitHub `devcentral`, branch main: envio publica sozinho). Mesma chave nos dois sentidos: `DEVCENTRAL_TOKEN` na Central = `CENTRAL_WEBHOOK_TOKEN` no DevCentral. Código da Central em `server/src/devcentral.js` + `Store.*Devcentral*`; no DevCentral, `src/lib/central.ts` e `/api/central`.
  - Fase 1: alerta → `POST /api/integrations/devcentral` → tarefa no espaço "DevCentral · Operações" / lista "Alertas" (sem duplicar, `external_links`); recuperado → "Recuperado · validar"; reincidência reabre.
  - Fase 2: espaço ligado a um projeto (cfg `devcentral_links`) mostra deploy, último commit e alertas; o espaço de operações lista todos os projetos.
  - Fase 3: proposta de manutenção → solicitação (`requests.source = 'devcentral'`); aceitar aprova no DevCentral e abre o PR draft.
  - Fase 4: "Importar tarefas" traz `project_tasks` para a lista "Tarefas do DevCentral" (sem duplicar).
- **O sistema trabalha sobre SLA e ITIL (regra permanente).** Toda funcionalidade nova (telas, relatórios, e-mails, integrações) deve respeitar e registrar isso: tipo ITIL, prioridade impacto × urgência (P1–P4), prazos de resposta/resolução em horas úteis, relógio pausado em espera.
- Relatórios (`client/src/report/`): botão "Relatórios" no topo; níveis Completo/Médio/Resumo; PDF (jsPDF, logo obrigatória na capa e em cada página) e Excel (ExcelJS, planilhas como tabela com filtros); envio por e-mail em `POST /api/reports/email` (`reportMail` em `server/src/mail.js`). Todo relatório traz a seção "Metodologia: gestão por SLA (ITIL)" (`methodology()` em `report/data.js`). A mensagem da janela (até 20.000 caracteres, aceita Markdown simples: títulos, listas, tabelas) sai como "Observações" no PDF, numa planilha própria do Excel e no corpo do e-mail (`shared/richtext.js`).
- Importar documento (`client/src/importer/`): botão "Importar" no topo; Word/PDF/Excel/CSV/texto lidos no navegador viram tarefas revisáveis; tipo ITIL e prioridade por `suggestItil()` em `shared/domain.js`; `POST /api/import/tasks` → `Store.importTasks` (uma mudança, tags por seção, checklist, sem duplicar via `external_links` source `doc-import`); imagens anexadas depois por `/tasks/:id/attachments`. O relatório "Radar de Talentos com evidências e ajustes 01" (RT-01 a RT-10) foi importado em 09/12/2026 na lista "Análise de 08/12 · RT-01 a RT-10" (espaço Radar, tarefas T3–T12).
- Relatórios de projeto (avulsos) (`client/src/relatorios/` + `shared/reportdoc.js`): rota `#/relatorios` e `#/r/<id>`; documentos independentes de tarefas, ligados a um espaço (ou gerais), tabelas `reports` + `report_versions` (esquema v9, até 40 versões, `base_version` evita sobrescrever). Seções: text, kpis, table, chart, items (ITIL com prioridade e meta de SLA), checklist, image (base64, até 1,5 MB cada, 20 por relatório, 4 MB no total), signatures, pagebreak. Modelos em `TEMPLATES` + modelos salvos (`template = 1`, código `MOD`). Exporta PDF/Word (`docx`)/Excel/pacote `.dav-relatorio.json`/Markdown, todos com logo e "Metodologia: gestão por SLA (ITIL)"; importa o pacote (exato) e Word/PDF/Excel/CSV/Markdown (`io.js`). Validação única em `cleanDoc()` (servidor e cliente). E-mail usa `POST /api/reports/email` com `label: 'Relatório de projeto'`. "Colar texto" (`readPastedText` em `io.js`, rota `#/relatorios/colar`): texto livre (resumo de entrega, e-mail, saída de terminal, Markdown) vira relatório no navegador: títulos → seções, tópicos → itens ITIL (`suggestItil`), linhas "181 talentos · 0 conflitos" → indicadores, datas → período. Navegação: grupo "Relatórios" expansível no menu lateral esquerdo, dentro da área com rolagem (`ReportsNav` em `App.jsx`, estado em `localStorage` `dav-rpnav`: relatórios, novo, colar, importar, modelos, 3 recentes e o relatório de atividades; rotas `#/relatorios/novo|colar|importar|modelos`); no editor, menu fixo à esquerda (salvar/status, Estrutura, Exportar, E-mail, Versões).
- Torre de Controle (`client/src/views/Tower.jsx` + motor `shared/tower.js`, rota `#/torre/<aba>`, primeiro item do menu; guia completo, wireframe, mapa, backlog e estrutura técnica em `sistema/TORRE-DE-CONTROLE.md`): camada transversal sobre todos os espaços que a pessoa pode ver (o servidor já filtra o estado por `space_members`), sem regra ligada a projeto específico: espaço novo entra sozinho. 9 abas (visão geral com níveis estratégico/tático/operacional, projetos, alertas, SLA e riscos, capacidade, cronogramas, aceite, relatórios executivos, recomendações). `buildTower(S, { now, since })` consolida tudo; regras de base em `shared/domain.js` (`SLA_LEVELS`/`slaLevel`, `projectHealth` + `HEALTH_W`, `isBlockedStatus`, `WIP_DEFAULT`). Alertas com chave `<espaço>|<origem>|<ref>`, severidade → prazo de tratamento pela política de resposta P1–P4; tratamento (`PUT /api/tower/alerts/:key`, aberto/em tratamento/encerrado + histórico) guardado em `cfg` chave `tower_alerts` (sem migração); WIP em `cfg.settings.wip` (`PUT /api/cfg { wip }`). Copiloto de IA ainda não implementado. A logo e a marca não mudam. Convidado e somente visualização entram na Torre; a navegação global (menu, título da aba, tecla N) não tem atalho preso a projeto nenhum.
- Login: senha da equipe (`APP_PASSWORD`, depois escolhe a pessoa) **ou** conta própria (e-mail + senha criada pelo link `/#/convite/<token>`). Cliente: rotas por hash `#/home`, `#/inbox`, `#/s/<id>`, `#/l/<id>/<visão>`, `#/p/<id>`, `#/pessoas`, `#/atividade`.
- HTML gerado de Markdown escrito por usuário passa **sempre** por `mdToHtml()` (`client/src/markdown.js`, DOMPurify) antes de `dangerouslySetInnerHTML`.
- Regras de negócio (status, prioridade, horas úteis, SLA, transição de status) ficam **só** em `sistema/shared/domain.js`, usado pelo servidor e pelo React (alias `@shared`). Não duplicar essa lógica.
- Toda escrita passa por `Store.mutate()` em `server/src/store.js`: snapshot para desfazer → transação → evento no feed. A revisão é o id do último evento (vale com várias instâncias).
- Comandos (em `sistema/`): `npm run dev` (Vite 5173 + API 5518), `npm run build && npm start` (produção, porta 5518), `npm test`.
- Dados iniciais em `server/seed/`, gerados do `index.html` por `npm run seed:extract`. O banco local fica em `server/data/painel.db` (fora do git).
- Repositórios: GitHub `origin` (ligado à Vercel) e GitLab `gitlab`. Enviar para os dois.
- Depois de mudar o servidor, rodar `npm test`; depois de mudar o React, rodar `npm run build`.

## Versão publicada

- Link (privado, artifact do claude.ai): https://claude.ai/artifact/ThAoJTrxsK3X6gG8a9dMrc
- Slug do artifact: `d82964f5-a677-43e5-b234-985c6d3bac0d`
- Depois de alterar o `index.html`, **republicar no mesmo artifact** (ferramentas `claude-artifacts`: ler a versão atual com `get_artifact` e usar como `base_version`). Não criar um artifact novo.
- Compartilhar com a Naila é feito pelo usuário na página do link; as ferramentas não mudam permissões.

## Onde editar no `index.html`

- **Atividades iniciais**: `seed()`, lista `T`. Cada item: `[ID, tela, tipo ITIL, prioridade, etapa, título, descrição, tempo na reunião]`.
  - Prioridade: `C` crítica, `A` alta, `M` média, `B` baixa → mapeada para impacto/urgência por `PL={C:[1,1],A:[1,2],M:[2,2],B:[3,3]}`.
  - Etapa: número 0–6; `7` = "Depois" (fora do escopo, não conta no progresso).
- **Etapas e datas**: lista `E` dentro de `seed()`.
- **SLA e horário comercial**: `cfg` no fim de `seed()`.
- **Relatório e transcrição**: `<script type="text/plain" id="rep-src">` e `id="tr-src"` (a transcrição está embutida; não há arquivo `.txt` separado na pasta).
- **Status**: constante `STATUS`.
- Mudar `seed()` **não altera** o painel já salvo. No painel: Backup e importação → "Restaurar conteúdo original da ata" (apaga o andamento; fazer backup antes).

## Salvamento

- Publicado: nuvem via `window.claude.use('db')`, documento `board/state`, e também `localStorage`.
- Local (localhost): só `localStorage`, chave `radar-atividades-v1` (+ `-ui` para preferências de tela).
- Para migrar dados entre as duas versões: Backup e importação (JSON).

## SLA (ITIL)

- Prioridade pela matriz impacto × urgência (1 alto … 3 baixo): soma ≤2 → P1, 3 → P2, 4 → P3, ≥5 → P4.
- Prazos padrão em **horas úteis** (resposta / resolução): P1 1h/8h · P2 4h/16h · P3 8h/24h · P4 16h/40h.
- Horário comercial: 09:00–18:00, dias úteis, **sempre no horário de Brasília** (`wall`/`atWall`/`dayAt` em `shared/domain.js`): o servidor na Vercel roda em UTC e precisa contar as mesmas horas do navegador.
- Tipos: Incidente, Problema, Requisição de mudança, Requisição de serviço.
- Relógio **pausa** em "Aguardando validação" e "Bloqueado", e também quando a atividade volta para o Backlog depois de iniciada. Antes do início planejado da etapa mostra "Inicia dd/mm 09:00"; se a atividade for colocada em andamento antes, conta na hora.
- Status: Backlog → A fazer → Em andamento → Aguardando validação → Bloqueado → Concluído.

## Cronograma (validação da Naila ao fim de cada etapa)

| Etapa | Itens | Entrega |
|---|---|---|
| 0. Alinhamento de critérios | G1, F3, F4 | seg 07/12 (sessão Naila + Vinícius) |
| 1. Filtro de faixa | F1, F2 | ter 08/12 |
| 2. Tela Descobrir Talentos enxuta | A1, A2, A3, A5, A6 | qua 09/12 |
| 3. Ficha 360° em tela própria | A4, M1, M2, M5 | qui 10/12 |
| 4. Coletados → Confirmados → Monitorados | B1, B2, C2, C4, M3 | seg 14/12 |
| 5. Limpeza da tela de Coletas | C1, C3, C5, M4 | ter 15/12 |
| 6. Rodada final | A7, Q1 | qua 16/12 (aprovação) |
| Depois | S1, X1 Ranking e Crescimento, X2 Mapa de Oportunidades, X3 resumo/IA | a definir |

Forma de trabalho: entregar por etapa, avisar "Naila, pode olhar", só começar a próxima depois da validação.

## Regras de negócio do Radar (resumo da reunião)

- **Descobrir Talentos**: só filtros (em cima) e lista de artistas (embaixo). A Ficha 360° sai da tela e abre **em outra tela** ao clicar no artista. Seletor 5 / 50 / Todos visível; resumo da pesquisa em destaque.
- **Faixa de seguidores**: remover "+100 mil"; "Personalizado" = todos (sem botão "Todos"). Critério de enquadramento **definido** na sessão de 07/12 (etapa 0) e já implementado no código do Radar (F3 concluída).
- **Fluxo**: Coletados (toda a base, 2.776) → Perfis confirmados (coletados que atendem a faixa + categoria + período; sem filtro, igual aos coletados) → Monitorados (só os marcados manualmente com "Monitorar" após análise humana).
- Cards do topo reagem à categoria e à faixa. Resumo como no Radar antigo: nos dados carregados / atendem aos filtros / selecionados / fora dos filtros **com o motivo**.
- Monitorados: todos com selo amarelo "Monitorado"; botão Ficha 360° funcionando; eliminar a tela intermediária "Ficha 360°".
- Coletas: listar todas as 2.776, uma linha por item; remover "128/397 indicadores", "Via API oficial direta", "Última janela sincronizada" e o bloco de artista específico (Alex Atala).

## Pontos em aberto

1. ~~Critério da faixa de seguidores (F3)~~ — concluído em 07/12/2026 (implementado no Radar).
2. O que exatamente sai "antes do Todos" (F2).
3. Significado do termo "geia" em Monitorados (M4).
4. Formato do acompanhamento online — atendido por este painel, falta a Naila confirmar.
