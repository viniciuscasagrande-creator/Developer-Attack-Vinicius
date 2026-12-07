# Developer Attack Vinicius

Painel de acompanhamento dos ajustes do **Radar de Talentos**, combinados na reunião de 04/12/2026 entre a Naila (validação e produto) e o Vinícius (desenvolvimento).

São 29 atividades em 7 etapas, de 07/12 a 16/12/2026. Cada atividade tem SLA no padrão ITIL, e cada etapa só termina com a validação da Naila.

O projeto tem duas versões:

| Versão | Onde | Para quê |
|---|---|---|
| **Sistema** (Node.js + React + SQLite) | [`sistema/`](sistema/) | Versão principal: servidor próprio, banco de dados, tempo real entre navegadores |
| **Painel HTML** (arquivo único) | [`index.html`](index.html) · [versão publicada](https://claude.ai/artifact/ThAoJTrxsK3X6gG8a9dMrc) | Versão leve, abre direto no navegador |

## Início rápido

Precisa do [Node.js](https://nodejs.org) 22.13 ou mais novo.

```bash
git clone https://github.com/viniciuscasagrande-creator/Developer-Attack-Vinicius.git
cd Developer-Attack-Vinicius/sistema
npm install
npm run build
npm start
```

Abra **http://localhost:5518**, escolha quem você é (Vinícius ou Naila) e pronto. Na primeira execução o banco é preenchido com o conteúdo da ata.

Para desenvolver com recarga automática: `npm run dev`, que abre em http://localhost:5173. Para rodar os testes: `npm test`.

## O que o sistema faz

- **Visão geral**: % concluído, itens em andamento, itens aguardando a Naila, SLAs violados, atrasos, progresso por etapa e por tela, e burndown com previsão de término.
- **Lista e Quadro (kanban)**: filtros, agrupamento por etapa, tela, status ou prioridade, e cartões que se arrastam entre colunas.
- **Cronograma**: gráfico de Gantt em dias úteis. Cada etapa tem datas editáveis e uma validação (Pendente, Em validação, Aprovada ou Reprovada).
- **SLA ITIL**:
  - prioridade P1 a P4 pela matriz impacto × urgência;
  - prazos de resposta e resolução em horas úteis, editáveis;
  - o relógio pausa em "Aguardando validação" e "Bloqueado".
- **Detalhe da atividade**: subtarefas, comentários, histórico com autor e link para o trecho da reunião.
- **Checklist de aceite** (12 itens) e **pontos em aberto**, com registro de cada decisão.
- **Ata e transcrição**: o relatório completo, em que cada `[mm:ss]` leva ao trecho da transcrição, que também tem busca.
- **Tempo real**: uma mudança feita por alguém aparece na hora em todos os navegadores abertos.
- **Atividade da equipe**: feed com quem mudou o quê e quando.
- **Ctrl+K** abre a busca por atividades, telas e ações. `N` cria uma atividade e `/` vai para a busca.
- **Desfazer** as últimas 60 mudanças, **exportar CSV** e fazer **backup/importação em JSON**.
- **Mensagem para a Naila**: gera o texto "Naila, pode olhar" da etapa atual.

## Publicar na web

O sistema está pronto para a **Vercel** com banco **Neon Postgres** e senha de acesso para a equipe. O passo a passo está em [sistema/DEPLOY-VERCEL.md](sistema/DEPLOY-VERCEL.md).

> Localmente, sem `APP_PASSWORD`, quem acessa o endereço pode editar. Na Vercel a senha é obrigatória.

## Cronograma

| Etapa | Itens | Entrega |
|---|---|---|
| 0. Alinhamento de critérios | G1, F3, F4 | seg 07/12 |
| 1. Filtro de faixa | F1, F2 | ter 08/12 |
| 2. Tela Descobrir Talentos enxuta | A1, A2, A3, A5, A6 | qua 09/12 |
| 3. Ficha 360° em tela própria | A4, M1, M2, M5 | qui 10/12 |
| 4. Coletados → Confirmados → Monitorados | B1, B2, C2, C4, M3 | seg 14/12 |
| 5. Limpeza da tela de Coletas | C1, C3, C5, M4 | ter 15/12 |
| 6. Rodada final | A7, Q1 | qua 16/12 |
| Depois | S1, Ranking e Crescimento, Mapa de Oportunidades, IA | a definir |

## Estrutura do repositório

```
├── sistema/                    Node.js + React + SQLite (ver sistema/README.md)
│   ├── shared/domain.js        regras de negócio: status, prioridade ITIL, horas úteis, SLA
│   ├── server/                 API Express, banco SQLite, testes, dados iniciais (seed/)
│   └── client/                 React + Vite (uma tela por arquivo em src/views/)
├── index.html                  painel HTML em arquivo único
├── CLAUDE.md                   contexto do projeto para o Claude Code
└── Developer Attack Vinicius.code-workspace   workspace do VS Code com tarefas prontas
```

Detalhes da API, das variáveis de ambiente e do banco estão em [sistema/README.md](sistema/README.md).

## VS Code

Abra `Developer Attack Vinicius.code-workspace` e use **Terminal → Executar Tarefa**:

| Tarefa | O que faz |
|---|---|
| Sistema: instalar dependências | `npm install` |
| Sistema: desenvolvimento (React + API) | `npm run dev` |
| Sistema: compilar e iniciar (produção) | `npm run build` + `npm start` |
| Sistema: testes | `npm test` |
| Abrir painel no navegador | serve o `index.html` em http://localhost:5517 |

## Painel HTML

O `index.html` funciona sozinho, sem instalar nada: abra pela tarefa do VS Code ou rode `python -m http.server 5517`.

- Rodando no computador, as mudanças ficam salvas no navegador.
- Na [versão publicada](https://claude.ai/artifact/ThAoJTrxsK3X6gG8a9dMrc), as mudanças ficam salvas na nuvem.
- Para migrar o andamento para o sistema, use **Backup e importação**: copie o JSON no painel HTML e importe no sistema.

Para editar o conteúdo inicial do painel HTML:
- as atividades ficam na função `seed()`, lista `T`;
- as etapas ficam na lista `E`;
- os prazos de SLA ficam em `cfg.sla`;
- o relatório e a transcrição ficam nos blocos `rep-src` e `tr-src`.

Depois de alterar o `index.html`, rode `npm run seed:extract` em `sistema/` para levar as mudanças ao sistema.
