# Torre de Controle

Módulo transversal da **DEVELOPER-ATTACK-VINICIUS**: monitora, antecipa e orienta a operação de **todos os projetos** cadastrados.
A plataforma gerencia, os projetos são gerenciados e a Torre monitora. Nenhuma regra está ligada a um projeto específico: um espaço novo entra sozinho nos indicadores, respeitando as permissões de quem vê. A marca e a logo não mudam.

Este documento traz os quatro formatos combinados: **1. wireframe**, **2. mapa de telas e navegação**, **3. backlog funcional por prioridade** e **4. estrutura técnica**.

---

## 1. Wireframe

### Tela principal (`#/torre`, aba Visão geral)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Inteligência, monitoramento e tomada de decisão · N projetos   [Hoje|7d|30d] │
│ TORRE DE CONTROLE                                                            │
├──────────────────────────────────────────────────────────────────────────────┤
│ Visão geral │ Projetos │ Alertas (n) │ SLA e riscos │ Capacidade │ Cronogramas│
│ Aceite e governança │ Relatórios executivos │ Recomendações                  │
├──────────────────────────────────────────────────────────────────────────────┤
│ FAIXA 1 · RESUMO EXECUTIVO (10 cards, cada um leva à aba certa)              │
│ [Saúde 92/100] [Projetos ativos] [Em atraso] [Bloqueadas] [SLA em risco]     │
│ [SLA violado]  [Entregas do dia] [Aceite pendente] [Capacidade %] [Alertas]  │
├──────────────────────────────────────────────────────────────────────────────┤
│ Nível: [Estratégico | Tático | Operacional]                                  │
│                                                                              │
│ ESTRATÉGICO                                                                  │
│ ┌ Saúde dos projetos ───────────┐ ┌ Saúde operacional ─────────────────────┐ │
│ │ ■ Projeto A   ▓▓▓▓░ Crítico 62│ │ saudáveis % · atenção % · críticos %   │ │
│ │ ■ Projeto B   ▓▓▓▓▓ Atenção 78│ │ SLA % · prazos % · bloqueio % ·        │ │
│ │ ■ Projeto C   ▓▓▓▓▓ Saudável 9│ │ reabertura % · progresso · backlog     │ │
│ └───────────────────────────────┘ └────────────────────────────────────────┘ │
│ ┌ Desempenho no período ────────┐ ┌ Recomendações (3) ─────────────────────┐ │
│ │ throughput · lead · cycle ·   │ │ ▌Projeto A: saúde crítica · evidências │ │
│ │ MTTR · homologação · aceite   │ │ ▌Sobrecarga: Fulano · redistribuir     │ │
│ └───────────────────────────────┘ └────────────────────────────────────────┘ │
│                                                                              │
│ TÁTICO: projetos em atenção · capacidade · régua de SLA · etapas compromet.  │
│ OPERACIONAL: fila de ação · alertas críticos · vencem em 8 h · bloqueios     │
├──────────────────────────────────────────────────────────────────────────────┤
│ Metodologia: gestão por SLA (ITIL) · P1–P4 · horas úteis · relógio pausado   │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Alerta (linha da central)

```
▌[Crítico] Violação de SLA · T12 Ajustar filtro                     ⚑P2  [Tratar] [Encerrar]
▌ SLA · Projeto A · Fulano · 104% de 16 h úteis consumidos. Prazo de resolução descumprido.
▌ Ação: Registrar e tratar o desvio · tratar até 15/12 13:00 · Em tratamento por Vinícius: em análise
```

### Ficha do projeto (aba Projetos monitorados)

```
┌ ■ Projeto A ───────────────────── [Atenção] 78 ┐
│ ▓▓▓▓▓▓▓▓░░░░                                   │
│ Status ............ 12 aberta(s)               │
│ Progresso ......... 64% · 21/33                │
│ Responsável ....... Fulano                     │
│ Prazo final ....... 16/12                      │
│ SLA ............... 93,8%                      │
│ Risco ............. 2 atrasada(s) · 1 bloq.    │
│ Pendências ........ 1 em validação · 3 aceites │
│ Alertas ........... 4                          │
│ Último movimento .. 14/12 10:41                │
│ [Abrir][Cronograma][Tarefas][Relatório][Investigar]
│ Investigar → barras das 5 dimensões do Health  │
│ Score + alertas do projeto                     │
└────────────────────────────────────────────────┘
```

---

## 2. Mapa de telas e navegação

```
Menu lateral / trilho / celular
└── Torre de Controle (#/torre) ── primeiro item; convidado e somente visualização entram aqui
    ├── Visão geral        #/torre/visao        faixa de KPIs + níveis estratégico / tático / operacional
    ├── Projetos           #/torre/projetos     fichas (filtro por saúde) → Abrir #/s/<id> · Cronograma #/l/<id>/cronograma
    │                                           · Tarefas #/l/<id>/lista · Relatório (janela) · Investigar (na ficha)
    ├── Alertas            #/torre/alertas      filtros status/severidade/origem/projeto · tratar/encerrar/reabrir · histórico
    │                                           → clique abre a tarefa (painel lateral) ou a tela de origem
    ├── SLA e riscos       #/torre/riscos       régua de SLA · vencem em 8 h úteis · sem atualização · gargalos agrupados
    │                                           por motivo / projeto / responsável / prioridade / tipo ITIL
    ├── Capacidade         #/torre/capacidade   por pessoa (carga, atrasos, bloqueios, P1/P2, horas, estado) · WIP editável
    │                                           (administrador) · distribuição pessoa × projeto
    ├── Cronogramas        #/torre/cronogramas  etapas de todos os projetos (atrasada / em risco / no prazo / aprovada)
    ├── Aceite             #/torre/aceite       taxa de aprovação · etapas em validação/aprovadas/reprovadas · homologação
    ├── Relatórios         #/torre/relatorios   resumo executivo copiável · relatório geral e por projeto (PDF/Excel/e-mail)
    └── Recomendações      #/torre/insights     regras com evidência e ação sugerida, sempre com decisão humana

Aprofundamento: Torre → projeto → lista → tarefa (painel com histórico, SLA e checklist).
```

---

## 3. Backlog funcional por prioridade

Legenda: ✅ feito · 🔜 próximo · 🧭 evolução

| # | Item | Prioridade | Situação |
|---|---|---|---|
| 1 | Consolidação genérica de todos os espaços visíveis (sem regra de projeto) | Crítica | ✅ |
| 2 | Indicadores de SLA consistentes (em aberto × histórico × cumprimento) | Crítica | ✅ |
| 3 | Faixa de 10 KPIs com período (hoje / 7 / 30 dias) | Crítica | ✅ |
| 4 | Central de alertas: severidade (informativo/atenção/crítico/emergencial), origem, projeto, responsável, prioridade, impacto, ação, prazo de tratamento | Crítica | ✅ |
| 5 | Tratamento de alertas (aberto → em tratamento → encerrado) com histórico e autor | Alta | ✅ |
| 6 | Health Score por projeto (SLA 25, prazos 25, aceite 20, capacidade 15, riscos 15) e regra de P1 crítico | Alta | ✅ |
| 7 | Projetos monitorados com ficha completa e modo investigação | Alta | ✅ |
| 8 | Capacidade por pessoa e limite WIP configurável | Alta | ✅ |
| 9 | Riscos e gargalos agrupáveis; itens sem atualização; reaberturas; sem responsável | Alta | ✅ |
| 10 | Cronogramas críticos (atrasada / em risco) de todos os projetos | Alta | ✅ |
| 11 | Aceite e governança (etapas, critérios, homologação) | Alta | ✅ |
| 12 | Níveis estratégico / tático / operacional | Alta | ✅ |
| 13 | Indicadores evolutivos: throughput, lead time, cycle time, MTTR, reabertura, aderência, homologação | Média | ✅ |
| 14 | Resumo executivo automático (texto) e atalhos de relatório | Média | ✅ |
| 15 | Recomendações por regras com evidência | Média | ✅ |
| 16 | Aviso por e-mail/notificação quando um alerta crítico abre ou vence o prazo de tratamento | Alta | 🔜 |
| 17 | Escalonamento automático ao gestor (régua 90% / 100%) | Alta | 🔜 |
| 18 | Tendências e comparação histórica (gráficos por semana/mês) | Média | 🔜 |
| 19 | Calibração dos pesos do Health Score pela tela de configuração | Média | 🔜 |
| 20 | Equipes (agrupamento de pessoas) para capacidade por equipe | Média | 🔜 |
| 21 | Dependências entre tarefas no caminho crítico do cronograma | Média | 🔜 |
| 22 | Previsão de violação de SLA (complexidade, histórico, disponibilidade) | Evolutiva | 🧭 |
| 23 | Copiloto com IA (perguntas em linguagem natural, resumo, causa raiz) | Evolutiva | 🧭 |
| 24 | Automação de decisões supervisionadas (redistribuir, replanejar com aprovação) | Estratégica | 🧭 |

---

## 4. Estrutura técnica

### Frontend (React)
- `client/src/views/Tower.jsx`: tela e as 9 abas (`TOWER_TABS`), componentes `KpiBand`, `ProjectRow`, `AlertRow`, `SlaRuler`, `LoadBars`, `InsightList`.
- Rota em `App.jsx`: `#/torre/<aba>` → `<Tower tab open setModal prompt />`. Entrada no menu lateral, no trilho e no menu do celular.
- Preferências locais: nível da visão geral em `localStorage` `dav-torre-nivel`.
- Estilos: bloco "Torre de Controle" em `client/src/styles.css` (classes `tw-*`).

### Regras (compartilhadas servidor + cliente)
- `shared/domain.js`: `SLA_LEVELS`/`slaLevel` (régua 0/50/75/90/100%), `projectHealth` + `HEALTH_W` + `HEALTH_ST`, `isBlockedStatus`, `WIP_DEFAULT`.
- `shared/tower.js`: `buildTower(S, { now, since })` → `{ rows, open, projects, alerts, history, people, schedule, acceptance, kpi, insights, queue, next8, levels, wip }`; `executiveSummary(T)`; `addBiz` (soma horas úteis); `ALERT_SEV`, `ALERT_ORIGINS`, `ALERT_STATUS`, `LEVELS`.
- Chave do alerta: `"<espaço>|<origem>|<referência>"` (estável enquanto a condição existir). Prazo de tratamento = início da condição + tempo de **resposta** da política para a prioridade da severidade (emergencial P1, crítico P2, atenção P3, informativo P4), em horas úteis.

### Backend (Express)
- `PUT /api/tower/alerts/:key` `{ status: open|ack|closed, note, title }` (membro ou administrador; o espaço precisa estar liberado para a pessoa) → `Store.setTowerAlert` via `Store.mutate` (evento `tower` no feed).
- `PUT /api/cfg` `{ wip }` (administrador, 1–50) → `cfg.wip`.
- O estado (`GET /api/state`) traz `tower.alerts`, só com as chaves dos espaços que a pessoa vê.

### Banco
- Sem tabela nova (sem migração de esquema): tratamento dos alertas em `cfg` chave `tower_alerts` (JSON `{ chave: { st, note, by, at, title, hist[≤20] } }`, até 500 alertas mais recentes); limite WIP em `cfg.settings.wip`.
- Os indicadores são calculados na hora a partir de `tasks`, `logs`, `stages`, `ac`, `time_entries`, `users` e `spaces`: nada duplicado.

### Testes
- `server/test/store.test.js`: "Torre de Controle (regras)" e "Torre de Controle (motor e tratamento de alertas)" em SQLite e Postgres (PGlite): consolidação, chave e prazo dos alertas, horas úteis, tratamento com histórico, permissão de convidado e WIP.

### Metodologia
Toda a Torre trabalha sobre **SLA e ITIL**: tipo ITIL, prioridade impacto × urgência (P1–P4), prazos de resposta e resolução em horas úteis, relógio pausado em espera.
