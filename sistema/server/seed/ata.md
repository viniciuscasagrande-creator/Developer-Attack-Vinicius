# Radar de Talentos: relatório de ajustes

**Reunião:** 04/12/2026, das 17:03 às 17:34 (Google Meet, 31 min)
**Participantes:** Naila (validação e produto) e Vinícius Casagrande (desenvolvimento)
**Fonte:** gravação da reunião. A transcrição automática completa está em `transcricao-reuniao-2026-12-04.txt`, e os tempos `[mm:ss]` abaixo apontam para ela.

---

## 1. Resumo executivo

A Naila revisou a tela **Radar de Talentos** (aba *Descobrir Talentos*), a aba **Artistas Monitorados** e os cards de indicadores do topo (*Talentos monitorados 173 · Perfis confirmados 646 · Coletas recentes 2.776 · Qualidade dos dados*). Ela comparou essas telas com a versão anterior do Radar, que ela usava.

As conclusões foram estas:

1. A tela *Descobrir Talentos* deve ter **apenas os filtros e a lista de artistas encontrados**. A Ficha 360° que aparece embutida abaixo dos filtros deve sair dali e abrir **em outra tela** ao clicar no artista.
2. O **filtro por faixa de seguidores está incorreto**. A opção "+100 mil" puxa todos os artistas e mascara as outras faixas, e o critério (qual rede define a faixa) precisa ser definido.
3. Os **números dos cards do topo não fecham entre si** e a tela de coletas está confusa. É preciso redefinir o fluxo **Coletados → Perfis confirmados → Monitorados**.
4. **Foco total nesses ajustes.** *Ranking e Crescimento* e *Mapa de Oportunidades* só serão vistos depois que estes ajustes forem validados.
5. Ela pediu **entregas por etapa**, cada uma validada antes de passar à próxima, para evitar retrabalho, **a partir de segunda-feira (07/12/2026)**.

Contexto que a Naila deu: o projeto é tratado como **muito importante pela diretoria**, e esses dados vão alimentar depois um **agente de IA**, que ela já projetou. Ela pediu para **reduzir a tela ao máximo** [09:53 a 10:23].

---

## 2. Ajustes por tela

### 2.1 Descobrir Talentos: lista "Artistas Encontrados"

| # | Ajuste | Prioridade | Ref. |
|---|---|---|---|
| A1 | **Corrigir o botão do artista**: clicar no artista na lista está travado ou lento. | Alta | [00:00], [00:48] |
| A2 | **Remover a Ficha 360° / "Evolução do artista" embutida** abaixo dos filtros. Hoje ela mostra um artista fixo (Camila Farani, Afonso Padilha) que não tem relação com o filtro aplicado. | Alta | [00:18 a 00:57], [08:42 a 09:15] |
| A3 | A tela fica só com **os filtros (em cima) e a lista de artistas encontrados (embaixo)**. *"Mais nada nessa tela."* | Alta | [08:51 a 09:00] |
| A4 | **Ao clicar no artista, abrir outra tela** (a Ficha 360° completa), e não um painel na mesma página. | Alta | [09:01 a 09:15] |
| A5 | **Seletor de quantidade de resultados**: hoje aparecem só 5. É preciso poder escolher 50 ou "Todos". Durante a reunião foi visto que a opção existe dentro de *Filtros avançados*. Ela precisa ficar mais visível, ou ser validada com a Naila. | Média | [01:03 a 02:20] |
| A6 | O **resumo da pesquisa** (contagem de resultados) precisa ficar **mais destacado**, porque ela "não viu na hora". | Média | [08:13 a 08:36] |
| A7 | *"Cinco está sendo até pouco"*: a Ficha 360° (tela nova) pode receber mais informações. É para revisar depois. | Baixa | [00:57 a 01:00] |

### 2.2 Filtro de faixa de seguidores (crítico)

| # | Ajuste | Prioridade | Ref. |
|---|---|---|---|
| F1 | **Remover a opção "+100 mil"** das faixas. Ela puxa todos os artistas acima de 100 mil e, com isso, a Camila Farani aparece mesmo quando a faixa escolhida é 200 a 400 mil. Ao desmarcar "100 a 200 mil" ela some, como esperado. | **Crítica** | [06:02 a 07:29] |
| F2 | "Personalizado" = sem limites, ou seja, todos. Nesse caso **não é preciso criar um botão "Todos"**, basta tirar o "+100 mil". Remover também o que estava antes do "Todos" (confirmar com a Naila o item exato). | Alta | [07:11 a 07:45] |
| F3 | **Definir o critério de enquadramento na faixa.** Hoje não está claro qual rede é usada (Instagram, YouTube ou outra). Exemplo da reunião: a Camila Farani tem cerca de 1,16 mi no Instagram e cerca de 99,9 mil no YouTube e entra na faixa de 400 mil. Decidir se vale a maior rede, a soma ou uma rede-padrão por categoria. | **Crítica** | [02:51 a 03:56], [04:39 a 05:52] |
| F4 | **Sessão conjunta Naila e Vinícius** para analisar "situação por situação" por categoria. Exemplo: Infantil deveria ficar só em 200 a 400 mil, mas faltam dados de Instagram de vários perfis. | Alta | [04:54 a 05:49] |

### 2.3 Artistas Monitorados

| # | Ajuste | Prioridade | Ref. |
|---|---|---|---|
| M1 | O **botão "Ficha 360°" não funciona** nessa aba. | Alta | [11:02 a 11:18] |
| M2 | A tela que se diz "Ficha 360°" **não é a Ficha 360°**. Essa tela intermediária deve ser **eliminada**, porque o conteúdo dela passa a aparecer ao abrir o 360° do artista. | Alta | [11:25 a 11:51] |
| M3 | **Todos os artistas da aba Monitorados devem ter o selo amarelo "Monitorado".** Hoje alguns aparecem sem ele. | Alta | [13:35 a 14:10] |
| M4 | Investigar o termo **"geia" / "G-geia"** que aparece na tela e que a Naila não reconheceu. Pode ser um rótulo gerado pela IA. *(O termo saiu incerto na transcrição; confirmar na tela.)* | Média | [13:39 a 13:54] |
| M5 | Intermitência: o 360° chegou a sumir e voltou durante a reunião ("bugzinho"). Verificar estabilidade e desempenho. | Média | [12:39 a 13:12] |

### 2.4 Cards do topo e tela de Coletas (auditoria)

| # | Ajuste | Prioridade | Ref. |
|---|---|---|---|
| C1 | **Tela de Coletas confusa.** Remover ou explicar os indicadores sem significado claro para o usuário: *"128 indicadores"*, *"397 indicadores"*, *"Via API oficial direta"*, *"Última janela sincronizada: Atual"*. A instrução da Naila foi: *"Essa informação precisa estar ali? Ela tem que sair."* | Alta | [15:24 a 16:28] |
| C2 | **Ao clicar em "Coletas" (2.776), listar todas as 2.776.** Hoje a lista não chega até o final. | Alta | [14:33 a 15:13], [17:13 a 17:25] |
| C3 | Ajustar a lista para **uma linha só por item**. | Média | [15:00] |
| C4 | A **categoria selecionada deve se propagar aos cards**: ao trocar para Cantores, os cards *Perfis confirmados* e *Monitorados* devem mostrar só cantores. *"Eu mudei aqui, já tinha que mudar aqui também."* | Alta | [18:14 a 18:36], [19:06 a 19:22] |
| C5 | **Tirar da tela de Coletas o bloco que mostra um artista específico** (ex.: Alex Atala). *"Isso aqui cai fora."* | Alta | [20:46 a 20:54] |

### 2.5 Catálogo por categoria (sugestão, baixa prioridade)

| # | Ajuste | Prioridade | Ref. |
|---|---|---|---|
| S1 | O painel "Catálogo Nacional de Talentos" com contagem por categoria (Cantores 95, Palestrantes 14, Peças de teatro 12…) agradou. Uma ideia é **clicar na categoria e filtrar a tela do Radar** (ex.: clicar em Palestrantes e ver só palestrantes). A Naila disse *"está bom assim, depois a gente muda"*. | Baixa | [27:10 a 27:30] |

---

## 3. Regra de negócio: fluxo Coletados → Confirmados → Monitorados

Este é o ponto central da reunião [17:47 a 26:48]. O fluxo que a Naila descreveu:

COLETADOS (2.776)            tudo o que entrou na base por algum critério
   │  aplica filtros: faixa de seguidores + categoria + período
   ▼
PERFIS CONFIRMADOS           os coletados que ATENDEM ao filtro atual
   │  análise humana: abre o Instagram, avalia o perfil e decide
   ▼  botão "Monitorar"
TALENTOS MONITORADOS         só os que o usuário selecionou manualmente
                             (filtrável por categoria: todas ou só Cantores, etc.)

**Regras:**

1. **Coletados** são toda a base, independente de filtro. Ao clicar, aparecem todos [20:55].
2. **Perfis confirmados** são os coletados que atendem ao filtro aplicado (faixa + categoria). Exemplo: com 100 a 200 mil e Gastronomia aparecem "tantos perfis confirmados", e com todas as categorias aparecem todos. **O total deve bater com os coletados** quando não há filtro [21:01 a 21:30].
3. **Monitorados** recebem só quem o usuário marcou com "Monitorar", depois de uma análise humana. Mais tarde a IA vai ajudar nessa análise, mas isso é outra etapa [25:41 a 26:48].
4. Os **cards do topo reagem à categoria e à faixa selecionadas** (ver C4).

**Referência: versão anterior do Radar** (mostrada em [21:36 a 24:17]). O resumo da pesquisa exibia:
- **talentos nos dados carregados** (ex.: 5.084), que correspondem aos **coletados**;
- **atendem aos filtros** (ex.: 1.159 acima de 1 milhão), que correspondem aos **perfis confirmados**;
- **selecionados para relatório** (Top 20 ou Todos);
- **fora dos filtros** (ex.: 3.925), **com a explicação do motivo** ("Por que alguns talentos ficaram fora?").

A Naila quer **essa mesma lógica e esse mesmo resumo** no Radar novo. *"É isso que você tem que fazer. Não tem segredo mais nenhum."* [25:10]

---

## 4. Fora do escopo agora

- **Ranking e Crescimento** e **Mapa de Oportunidades** só entram depois que os itens acima forem validados [28:03 a 28:27].
- Resumo automático do perfil do artista por IA e agente de IA ficam para uma etapa futura [25:51 a 26:14].

---

## 5. Forma de trabalho combinada

- Entregar **por etapas**. Ao concluir cada uma, avisar: *"Naila, pode olhar."* Ela valida e só então começa a próxima, para evitar retrabalho [29:23 a 30:54].
- A Naila pediu **ata, cronograma e um acompanhamento online** para ver o andamento [29:42 a 30:12].
- **Início: segunda-feira, 07/12/2026.**

---

## 6. Cronograma sugerido

As datas são uma proposta para ajustar com a Naila. Cada etapa termina com a validação dela.

| Etapa | Itens | Entrega | Validação |
|---|---|---|---|
| **0. Alinhamento de critérios** | F3, F4: definir qual rede ou regra enquadra a faixa de seguidores, por categoria | seg 07/12 | Sessão Naila e Vinícius |
| **1. Filtro de faixa** | F1, F2 (remover "+100 mil"; Personalizado = todos), aplicar o critério definido na etapa 0 | ter 08/12 | Naila |
| **2. Tela Descobrir Talentos enxuta** | A1, A2, A3, A5, A6 (só filtros + lista; botão do artista; quantidade; resumo em destaque) | qua 09/12 | Naila |
| **3. Ficha 360° em tela própria** | A4, M1, M2, M5 (abrir em outra tela; eliminar a tela intermediária; corrigir o botão em Monitorados) | qui 10/12 | Naila |
| **4. Coletados → Confirmados → Monitorados** | Seção 3 + C2, C4, M3 (listar as 2.776; cards reagindo à categoria e à faixa; selo Monitorado; resumo com "atendem", "fora dos filtros" e motivo) | seg 14/12 | Naila |
| **5. Limpeza da tela de Coletas** | C1, C3, C5, M4 (remover indicadores sem significado e o bloco de artista específico; uma linha por item; termo "geia") | ter 15/12 | Naila |
| **6. Rodada final** | Regressão das etapas 1 a 5, ajustes finos, A7 | qua 16/12 | Naila (aprovação) |
| *Depois* | Ranking e Crescimento → Mapa de Oportunidades → S1 → IA | a definir | — |

---

## 7. Checklist de aceite (para a Naila validar)

- [ ] Clicar no artista na lista responde na hora e abre a Ficha 360° **em outra tela**
- [ ] A tela *Descobrir Talentos* tem só os filtros e a lista, sem painel de artista fixo
- [ ] É possível ver 5, 50 ou **todos** os resultados
- [ ] Faixa 200 a 400 mil **não** traz artistas fora dela (ex.: Camila Farani)
- [ ] Não existe mais a opção "+100 mil"
- [ ] Sem filtro, Perfis confirmados = Coletados
- [ ] Trocar a categoria atualiza os cards Confirmados e Monitorados
- [ ] Clicar em Coletas lista **todas** as 2.776, uma linha por item
- [ ] O resumo mostra "atendem ao filtro", "fora do filtro" e **o motivo**
- [ ] Todo artista em *Monitorados* tem o selo amarelo
- [ ] O botão Ficha 360° funciona em *Artistas Monitorados*
- [ ] A tela de Coletas não mostra mais "128/397 indicadores", "Via API oficial direta" nem o bloco Alex Atala

---

## 8. Pontos em aberto

1. **Critério da faixa de seguidores** (F3): maior rede, soma ou rede-padrão por categoria? Isso depende da sessão da etapa 0.
2. O que exatamente deve sair "antes do Todos" [07:45] (fala curta, confirmar na tela).
3. Significado do termo "geia" na aba Monitorados (M4).
4. Formato do acompanhamento online pedido pela Naila (página com status por etapa).
