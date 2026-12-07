# Developer Attack Vinicius

Painel de atividades no estilo ClickUp para os ajustes do **Radar de Talentos** combinados na reunião de 04/12/2026 com a Naila. Tem SLA no padrão ITIL, etapas com validação, kanban, cronograma, checklist de aceite, ata e transcrição.

## Como abrir

1. Dê dois cliques em `Developer Attack Vinicius.code-workspace`. O VS Code abre o projeto.
2. Se o VS Code sugerir extensões recomendadas, aceite (Live Server e Prettier).
3. Rode o painel por um destes caminhos:
   - **Ctrl+Shift+B**: inicia o servidor local em http://localhost:5517/index.html
   - **Terminal → Executar Tarefa → "Abrir painel no navegador"**: sobe o servidor e abre o navegador
   - Com o Live Server: botão direito em `index.html` → **Open with Live Server**

O servidor usa Python (`python -m http.server 5517`). Para parar, feche o terminal da tarefa.

## Versão publicada (com salvamento na nuvem)

https://claude.ai/artifact/ThAoJTrxsK3X6gG8a9dMrc

Atalho: tarefa **"Abrir painel publicado (claude.ai)"**.

- Na **versão publicada**, as mudanças ficam salvas na nuvem e aparecem em qualquer computador.
- Na **versão local** (localhost), as mudanças ficam só no navegador daquele computador.
- Para levar dados de uma versão para a outra, use **Backup e importação** no rodapé do menu: copie numa versão e importe na outra.

## Arquivos

| Arquivo | O que é |
|---|---|
| `index.html` | O painel inteiro (HTML, CSS e JavaScript num arquivo só). Atividades iniciais, relatório e transcrição estão embutidos. |
| `Developer Attack Vinicius.code-workspace` | Workspace do VS Code com configurações e tarefas. |
| `README.md` | Este guia. |
| `CLAUDE.md` | Contexto do projeto que o Claude Code lê ao iniciar nesta pasta. |
| `sistema/` | **Versão Node.js + React + SQLite** do painel, com tempo real, feed da equipe, burndown e Ctrl+K. Ver [sistema/README.md](sistema/README.md). |

## Sistema Node.js + React

```bash
cd sistema
npm install
npm run build
npm start        # http://localhost:5518
```

No VS Code: **Terminal → Executar Tarefa → "Sistema: compilar e iniciar (produção)"**, ou "Sistema: desenvolvimento" para editar com recarga automática.

## Onde editar no `index.html`

- **Atividades iniciais**: função `seed()`, lista `T` (ID, tela, tipo ITIL, prioridade C/A/M/B, etapa, título, descrição, tempo na reunião).
- **Etapas e datas**: lista `E` dentro de `seed()`.
- **Prazos de SLA**: `cfg.sla` no fim de `seed()`. Também dá para editar pela aba SLA do painel.
- **Relatório e transcrição**: blocos `<script type="text/plain" id="rep-src">` e `id="tr-src"`.

Se você mudar o `seed()`, o painel já salvo não muda sozinho. Use **Backup e importação → Restaurar conteúdo original da ata** para carregar o novo conteúdo. Isso apaga o andamento registrado, então faça um backup antes.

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
