# Publicar na Vercel

São cerca de 10 minutos. Ao final você terá um link `https://<nome>.vercel.app`, protegido por senha, com o banco na nuvem (Neon Postgres).

## 1. Importar o projeto

1. Entre em https://vercel.com/new com a sua conta do GitHub.
2. Em **Import Git Repository**, escolha `viniciuscasagrande-creator/Developer-Attack-Vinicius` e clique em **Import**.
3. Na tela de configuração:
   - **Root Directory**: clique em **Edit** e escolha **`sistema`**. Esse é o passo mais importante.
   - **Framework Preset**: deixe **Other**. O `vercel.json` já define instalação, build e saída.
4. Abra **Environment Variables** e cadastre:

   | Nome | Valor |
   |---|---|
   | `APP_PASSWORD` | a senha que a equipe vai usar para entrar (escolha uma forte) |

5. Clique em **Deploy**. O primeiro deploy sobe, mas o painel avisa "Banco não configurado". Isso é esperado, e o passo 2 resolve.

## 2. Conectar o banco (Neon Postgres)

1. No projeto da Vercel, vá em **Storage → Create Database → Neon (Serverless Postgres)** e clique em **Continue**.
2. Escolha a região mais próxima (ex.: **São Paulo, `gru1`**, ou **Washington, `iad1`**) e o plano **Free**.
3. Conecte o banco ao projeto, marcando os ambientes **Production** e **Preview**. A Vercel cria a variável `DATABASE_URL` sozinha.
4. Vá em **Deployments**, abra o menu `…` do último deploy e clique em **Redeploy**.

Na primeira requisição, o sistema cria as tabelas e carrega o conteúdo da ata. Não precisa rodar nada.

## 3. Usar

- Abra o link, digite a senha e escolha quem você é (Vinícius ou Naila).
- Mande para a Naila o link e a senha **por canais separados**.
- Cada `git push` na branch `main` do GitHub publica uma nova versão sozinho.

## Levar o andamento do computador para a nuvem

1. No sistema local (http://localhost:5518), use **Backup e importação → Baixar backup**.
2. No link da Vercel, use **Backup e importação → Escolher arquivo → Importar**.

O mesmo caminho serve para o painel HTML publicado no claude.ai: **Copiar JSON** lá e **Importar** aqui.

## Como funciona na Vercel

| Parte | Local (`npm start`) | Vercel |
|---|---|---|
| Servidor | Express, processo único | o mesmo Express, como função serverless (`api/index.js`) |
| Banco | SQLite (`server/data/painel.db`) | Postgres (Neon), via `DATABASE_URL` |
| Tempo real | SSE: atualiza na hora | consulta a revisão a cada 3 s, só com a aba visível |
| Senha | opcional (`APP_PASSWORD`) | **obrigatória**: sem ela o sistema não abre |
| Tela (React) | servida pelo Express | arquivos estáticos da Vercel (CDN) |

## Variáveis de ambiente

| Nome | Obrigatória | O que é |
|---|---|---|
| `APP_PASSWORD` | sim, na Vercel | Senha da equipe. Trocar a senha desconecta todo mundo. |
| `DATABASE_URL` | sim, na Vercel | Conexão Postgres. A integração Neon preenche. `POSTGRES_URL` também é aceita. |
| `SESSION_SECRET` | não | Segredo das sessões. Se ficar vazio, o sistema cria um aleatório e guarda no banco (nunca derivado da senha). |
| `PG_POOL_MAX` | não | Conexões por instância (padrão 3). |

## Se algo der errado

| O que aparece | O que fazer |
|---|---|
| "Banco não configurado" | Faça o passo 2 e depois **Redeploy**. |
| "Sistema sem senha configurada" | Cadastre `APP_PASSWORD` em **Settings → Environment Variables** e faça **Redeploy**. |
| "Servidor indisponível · Erro 404" ou link terminando em `-client.vercel.app` | O Root Directory ficou `sistema/client`. Em **Settings → Build and Deployment**, mude para `sistema`, ponha **Framework Preset = Other** e faça **Redeploy**. Para um link sem `-client`, renomeie o projeto em **Settings → General**. |
| Erro 500 | Veja em **Logs** no projeto da Vercel. |
