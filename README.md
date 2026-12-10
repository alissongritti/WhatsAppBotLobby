<p align="center">
  <a href="#-bot-aliados--gestão-de-lobbies-para-cs2">🇧🇷 Português</a> &nbsp;|&nbsp;
  <a href="#-bot-aliados--cs2-lobby-manager-for-whatsapp">🇺🇸 English</a>
</p>

---

# 🎮 Bot Aliados — Gestão de Lobbies para CS2

![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white)
![Gemini](https://img.shields.io/badge/Gemini_API-8E75B2?style=for-the-badge&logo=googlegemini&logoColor=white)
![WhatsApp](https://img.shields.io/badge/WhatsApp-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)

O **Bot Aliados** é um sistema automatizado para organização de partidas de Counter-Strike 2 via WhatsApp. Esqueça a bagunça de listas manuais que ninguém respeita: o bot gerencia entradas, saídas, reservas, completes, trocas de vaga, horários, estatísticas, cards visuais em PNG, balanceamento de times calibrado com FACEIT/Premier/GC, jogos da HLTV, patch notes do CS2 resumidos por IA e integração completa com o servidor local de CS2 (MatchZy / Painel Aliados).

---

## 🚀 Tecnologias Core

O projeto foi construído com foco em estabilidade e performance para grupos de alta rotatividade:

- **Node.js (CommonJS):** Runtime assíncrono para processamento de mensagens e execução de testes nativos via `node --test`.
- **whatsapp-web.js + Puppeteer:** Interação com o WhatsApp Web e renderização headless dos cards visuais em PNG (`!perfil`, `!x1`, `!ultimojogo`, `!partida` e pós-jogo automático).
- **SQLite:** Banco de dados relacional para persistência de lobbies, participantes, nicks, grupos, vínculos WhatsApp ↔ Steam (`player_links`), patentes externas (`player_ranks`) e estatísticas.
- **Google Gemini API:** Resume automaticamente os Patch Notes oficiais do CS2 da Valve em português gamer para todos os grupos autorizados.
- **FACEIT Data API & Leetify API:** Sincronização automática de Level/ELO da FACEIT e pontuação CS2 Premier para calibrar o balanceamento de times (`!times`).
- **Cheerio & RSS Parser:** Coleta jogos/resultados de CS2 na HLTV (com destaque para times brasileiros), configurações de pro players no ProSettings.net e feed oficial da Valve.

---

## 🕹️ Sistema de Lobbies e Partidas

O coração do bot é o gerenciamento de filas. O sistema controla titulares, suplentes (até 5 na fila de espera), completes e liderança da sala automaticamente.

- **`!eu`** *(aliases: `!entrar`, `!join`)* — Entra na lobby ativa como titular. Nos grupos padrão, se a sala estiver cheia e houver **completes** na lista, o membro real assume automaticamente o lugar do complete mais recente; caso contrário, entra na fila de suplentes. Também valida conflitos de horário (`1h30` entre partidas).
- **`!sair`** *(alias: `!quit`)* — Remove você da partida. Se você era titular e havia reserva, o primeiro suplente sobe automaticamente. Se você era o dono da sala, a coroa passa ao próximo titular real; se não restar nenhum jogador real, a lobby é cancelada.
- **`!passarvaga @jogador`** *(alias: `!cedervaga`)* — Transfere sua vaga de titular diretamente para outro membro do grupo (validando conflito de agenda, transferindo a coroa se você for o dono da sala e sem contar arregada).
- **`!complete <nick>`** — Adiciona um jogador avulso/complete na partida ativa (máx. **2** em `LOBBY` e **5** em `MIX`). Nos grupos padrão é exclusivo do líder da sala ou SuperAdmin; no grupo oficial do Aliados possui regra própria de horário (liberado para qualquer membro a partir das **15h**).
- **`!start`** — Fecha a lobby, marca o início do jogo e contabiliza **+1 partida** nas estatísticas apenas para os titulares reais (completes são ignorados).
- **`!kick [posição | S1..S5 | nick | @jogador]`** — Remove um titular, complete ou **suplente** (`S1`, `@menção` ou nick) da lista. Se o dono da sala sofrer kick, a coroa é transferida para o próximo titular real.

> A identidade visual das listas é centralizada em [listFormatter.js](src/utils/listFormatter.js), exibindo completes com a tag `[Complete]` sem consultar contatos inexistentes e sanitizando marcadores de formatação dos nicks.

---

## 🏆 Integração Exclusiva — Grupo Aliados (Painel CS2 / MatchZy)

Todos os recursos abaixo são **estritamente isolados** ao grupo configurado em `GRUPO_ALIADOS_ID` (ou via `!setaliados`) — os demais grupos autorizados continuam com o comportamento padrão inalterado.

### 🎨 Cards Visuais em PNG (Estilo FACEIT / HLTV)
Renderizados via Puppeteer em [profileCardService.js](src/services/profileCardService.js), com avatar real da Steam e arte do mapa:
- **`!perfil [nick | @jogador]`** — Card com foto da Steam, badge `★ VIP`, ELO, Level, Rating, K/D, ADR, HS%, Winrate, forma recente, resumo dos últimos 7 dias e patentes externas na legenda.
- **`!x1 <nick1> <nick2>`** *(ou `!x1 <nick>` / `!x1 @j1 @j2`)* — Card frente a frente com as duas fotos da Steam, barras comparativas e histórico direto (jogando contra e juntos).
- **`!ultimojogo` / `!partida [ID]`** — Card completo do scoreboard com fundo do mapa oficial, placar, MVP com foto da Steam, variação de ELO por jogador e link direto para download da **demo (.dem)**.

### 📊 Estatísticas, Mapas, Relações & Presenciais
- **`!ranking [elo | rating | kd | adr | hs | mvp | winrate]`** — Top 10 da temporada por critério.
- **`!zoeira`** — Ranking da Zoeira com os 5 destaques positivos ("Os Brabos") e 5 negativos ("Os Quebrados").
- **`!mapas [nick | server]`** — Melhores/piores mapas de um jogador ou os mapas mais jogados no servidor.
- **`!carrasco [nick | @jogador]`** — Maiores carrascos (contra quem mais perde) e fregueses (contra quem mais ganha).
- **`!parceiro [nick | @jogador]`** — Melhores parceiros e maiores zicas jogando no mesmo time.
- **`!presencial [ano | nick]`** — Hall dos Campeões das edições presenciais (*IEM Saint White*), com filtro por ano/edição ou jogador.
- **`!server`** — Status ao vivo do servidor CS2 (mapa, jogadores online, comando `connect` e GOTV).

### ⚖️ Balanceamento de Times (`!times`) & Calibração Externa
- **`!times [lobby]`** — Busca exata da divisão mais equilibrada possível para a lobby aberta, combinando ELO/histórico do servidor com patentes externas (FACEIT + Premier + GC), exibindo médias, probabilidade de vitória e capitães sugeridos.
- **`!faceit [1-10]`** — Sem parâmetro, puxa automaticamente Level e ELO reais da **API oficial da FACEIT** pelo SteamID vinculado; aceita cadastro manual se não houver conta vinculada.
- **`!mm [pontos]`** — Sem parâmetro, consulta automaticamente a pontuação **CS2 Premier** via **Leetify API**; aceita entrada manual (ex.: `!mm 14500` ou `!mm 14.5k`).
- **`!gc <1-21>`** — Cadastra o nível da Gamers Club para compor a calibração.
- **`!patentes`** — Lista todas as patentes cadastradas/sincronizadas usadas no `!times`.
- **`!setpatente @jogador <gc|faceit|mm|destravar> [valor]`** — *(Owner/SuperAdmin)* Corrige e trava (`🔒`) a patente de um jogador contra alterações indevidas.

### 🤖 Automações & Regras do Aliados
- **Reações no `!eu`:** ao entrar na lobby, o bot reage automaticamente quando o jogador é Top #1, está On Fire, tem título/zoeira ativo ou está em sequência negativa (1x por jogador/lobby).
- **Preview & Connect ao fechar lobby / `!start`:** exibe automaticamente ELO médio do mix, rivalidades históricas presentes na lista e o comando `connect` do servidor.
- **Resumo automático pós-jogo (`!posjogo`):** monitora novas partidas finalizadas no MatchZy a cada 60 segundos e envia o card PNG com placar, MVP e link da demo no grupo.
- **Sync semanal de patentes (`!syncpatentes`):** roda automaticamente todo **domingo às 19h50**, atualizando FACEIT/Premier dos jogadores vinculados e destacando quem subiu de nível/ELO na semana.
- **Boletim semanal (`!boletim`):** enviado automaticamente todo **domingo às 20h00** com resumo de partidas da semana, mais ativos, destaques, afunda-lobby, melhor mapa individual e Top 3.
- **Regra de Completes (Aliados):** `!complete` liberado para qualquer membro do grupo a partir das **15h** (do dia do jogo); completes titulares ficam garantidos após a liberação e excedentes entram no banco de suplentes por ordem de chegada.

---

## 📅 Agendamento, Alarme da Hora H e Vassoura

É possível criar lobbies (5 vagas) e mixes (10 vagas) para o mesmo dia ou para datas futuras com limite de **7 dias de antecedência**:

```text
!lobby 17/05 20h Ranqueada
!mix 17/05 21h Mix Semanal
```

- Partidas futuras exibem o prefixo `📅 17/05 às 20:00` nas listagens (`!eu`, `!sair`, `!status`).
- **Alarme da Hora H e Start Automático:** no horário marcado, se o time estiver completo, o bot inicia a partida automaticamente, menciona os titulares reais e contabiliza estatísticas; se estiver incompleto, envia um chamado cobrando `!start` ou `!cancelar`.
- **Vassoura Inteligente (05:00):** limpa lobbies expiradas do dia (tratando inclusive virada de ano e registros sem data) e reseta o cache da HLTV, preservando lobbies agendadas para datas futuras.

---

## 🛠️ Diferenciais Técnicos

### 🛡️ Anti-Race Condition (Debounce + Fila por Grupo)
Em grupos movimentados, vários jogadores podem mandar `!eu` no mesmo instante para a última vaga. [player.js](src/commands/player.js) protege a consistência com duas camadas:
- **Debounce por jogador (`jogadoresEmOperacao`):** bloqueia spam repetido do mesmo usuário por 3 segundos.
- **Fila sequencial por grupo (`comTravaGrupo`):** serializa operações que alteram vagas (`!eu`, `!sair`, `!kick`, `!complete`, `!passarvaga`), impedindo que dois usuários diferentes ultrapassem `max_players`.

### ✨ Sanitização de Formatação WhatsApp (`waFormat.js`)
Em [waFormat.js](src/utils/waFormat.js), nicks e nomes de times passam por sanitização antes de entrar em layouts com `*negrito*` ou `_itálico_`:
- Remove wrappers de formatação colocados no nome (`*Fulano*`, `*Meztre* 🏹`, `*_Fulano_*`, `~Nick~`) e espaços extras.
- Substitui asteriscos soltos/kaomojis por `∗` e neutraliza `_`, `~` e `` ` `` com separador invisível (`\u2060`), preservando o visual sem quebrar a formatação das mensagens.

### 🧩 Isolamento de Completes (`is_complete`)
Completes existem apenas na tabela `jogadores_partida` com `is_complete = 1`, `nick_complete` e ID sintético `complete_<timestamp>_<rand>`:
- Não criam registros fantasmas na tabela `nicks` nem entram na tabela `estatisticas`.
- São filtrados automaticamente de todas as menções (`@todos`, alteração de horário, alarme da Hora H) em [mentions.js](src/utils/mentions.js).
- O nick passa por sanitização (remove `@`, asteriscos, quebras de linha e espaços extras, exige 2 a 18 caracteres e bloqueia duplicidade case/acento-insensitive na sala).

### 🔤 Parser com Fronteira de Palavra & Patch de Mídia
- [messageParser.js](src/utils/messageParser.js) exige fim de mensagem ou espaço logo após os comandos, evitando falsos positivos como `!euforia` acionar `!eu`.
- [bot.js](src/bot.js) aplica um patch leve em runtime no `WWebJS.processMediaData` para garantir compatibilidade no envio de imagens/cards PNG em versões recentes do WhatsApp Web.

### 📰 Patch Notes com IA, HLTV e Updates do Aliados Gaming
- **Patch Notes CS2 (`!novidades`):** monitora o RSS da Valve a cada 30 minutos e resume novidades em PT-BR com Google Gemini, enviando aos grupos autorizados.
- **HLTV (`!jogos`, `!jogosbr`, `!resultados`, `!resultadosbr`):** cache no SQLite com cooldown anti-spam por grupo e destaque para times brasileiros.
- **Aliados Gaming (`!aliados`):** consulta sob demanda em `atu_aliados.json` (envio automático desligado por padrão; pode ser ativado via `ALIADOS_AUTO_POST=true`).

### 🏃 Sistema de Arregadas com Critério Temporal
A penalidade de arregada só é registrada se o titular sair pelo `!sair` faltando **menos de 1 hora** para o horário marcado **e** com pelo menos metade das vagas preenchidas. Transferir a vaga com `!passarvaga` não gera penalidade.

---

## 🔐 Administração — Owner & Superadmins

| Nível              | Quem                       | Onde age                      | Poderes                                                                                         |
| :----------------- | :------------------------- | :---------------------------- | :---------------------------------------------------------------------------------------------- |
| **Owner**          | `ADMIN_WA_ID` no `.env`    | DM + todos os grupos          | Acesso total (gestão de grupos, superadmins, vínculos, comunicados, automações e `!setpatente`) |
| **Superadmin**     | Cadastrado via `!addadmin` | Grupos + DM (vínculos)        | Moderar qualquer lobby, `!setpatente`, `!setaliados` e gerenciar vínculos na DM                 |
| **Líder da sala**  | Criador da lobby           | Na própria lobby              | `!start`, `!cancelar`, `!horario`, `!titulo`, `!kick`, `!complete`                              |
| **Admin de grupo** | Admin do WhatsApp          | Apenas o próprio grupo        | `!kick`, `!setdiscord`                                                                          |

### Comandos no Privado (DM)

Números não autorizados são ignorados silenciosamente. **SuperAdmins** têm acesso aos comandos de vínculo; os demais comandos de DM são exclusivos do **Owner** (`ADMIN_WA_ID`).

| Comando                                  | Permissão         | Descrição                                                                       |
| :--------------------------------------- | :---------------- | :------------------------------------------------------------------------------ |
| `!ajuda`                                 | Owner / SuperAdm  | Lista os comandos disponíveis na DM                                             |
| `!status`                                | Owner             | Lobbies abertas em todos os grupos                                              |
| `!grupos`                                | Owner             | Lista numerada dos grupos autorizados                                           |
| `!admins`                                | Owner             | Superadmins cadastrados com data de atribuição                                  |
| `!logs [out\|error] [N]`                 | Owner             | Últimas N linhas do log do PM2 (padrão: `out`, 20 linhas)                       |
| `!aprovar [groupId]` / `!revogar [id]`   | Owner             | Autoriza ou revoga autorização de um grupo                                      |
| `!cancelar [#grupo] [lobby]`             | Owner             | Cancela lobby remotamente e notifica o grupo (ex.: `!cancelar 2 1`)             |
| `!addadmin [num]` / `!removeadmin [num]` | Owner             | Adiciona ou remove superadmin                                                   |
| `!setaliados [#grupo \| groupId]`        | Owner             | Define o grupo oficial do Aliados (também aceito em grupo)                      |
| `!vinculos [pendentes \| site]`          | Owner / SuperAdm  | Lista vínculos bot ↔ site, jogadores pendentes no Aliados ou livres no site     |
| `!autovincular`                          | Owner / SuperAdm  | Vincula automaticamente nicks do bot aos perfis equivalentes no site            |
| `!vincular nick_bot = nick_ou_steamid`   | Owner / SuperAdm  | Vincula manualmente um jogador do WhatsApp ao SteamID/perfil do site            |
| `!desvincular nick_ou_numero`            | Owner / SuperAdm  | Remove o vínculo salvo de um jogador                                            |
| `!posjogo [on \| off]`                   | Owner             | Liga/desliga o envio automático do card PNG ao fim de cada partida              |
| `!boletim [testar \| enviar \| on \| off]` | Owner           | Gera prévia na DM, envia agora ou liga/desliga o boletim de domingo (20h00)     |
| `!syncpatentes [testar \| status \| on \| off]` | Owner      | Sincroniza FACEIT/Premier de todos os vinculados ou liga/desliga o cron (19h50) |
| `!comunicado [todos] <mensagem>`         | Owner             | Envia comunicado oficial no grupo do Aliados (opcionalmente marcando `@todos`)  |

---

## 📜 Comandos nos Grupos

### Gerais (todos os grupos autorizados)

| Comando                                                          | Descrição                                                                                            |
| :--------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------- |
| `!lobby [hora] [titulo]` / `!lobby [DD/MM] [hora] [titulo]`      | Cria ou agenda uma fila para 5 jogadores (máx. 7 dias).                                              |
| `!mix [hora] [titulo]` / `!mix [DD/MM] [hora] [titulo]`          | Cria ou agenda um 5x5 para 10 jogadores (máx. 7 dias).                                               |
| `!eu`                                                            | Entra na lista (titular, substitui complete quando aplicável, ou suplente).                          |
| `!sair`                                                          | Sai da partida e libera a vaga.                                                                      |
| `!passarvaga @jogador`                                           | Passa sua vaga de titular diretamente para outro jogador.                                            |
| `!complete <nick>`                                               | Adiciona um complete na lista (Líder/SuperAdmin nos demais grupos; liberado a partir das 15h no Aliados). |
| `!kick [posição \| S1 \| nick \| @jogador]`                      | *(Líder/Admin)* Remove titular, complete ou suplente da lista.                                       |
| `!status` *(alias: `!lista`)*                                    | Exibe as listas abertas no grupo.                                                                    |
| `!start`                                                         | Fecha a lista, inicia o jogo e pontua titulares reais.                                               |
| `!cancelar` *(aliases: `!fechar`, `!drop`)*                      | Cancela a lobby e reseta a fila.                                                                     |
| `!horario [hora]` / `!titulo [nome]`                             | Atualiza horário (validando conflitos) ou título da partida.                                         |
| `!nick [nome]` *(alias: `!meunick`)*                             | Define seu apelido na lista (limpa formatação automaticamente).                                      |
| `!silenciar` / `!notificar`                                      | Desativa ou reativa menções automáticas (`@todos`).                                                  |
| `!setdiscord [link]` / `!discord`                                | Configura *(Admin)* ou consulta o link do Discord do grupo.                                          |
| `!jogos` / `!jogosbr` / `!resultados` / `!resultadosbr`          | Agenda e resultados de CS2 do dia na HLTV (geral / times BR).                                        |
| `!novidades`                                                     | Última atualização oficial do CS2 resumida por IA.                                                   |
| `!aliados`                                                       | Mostra a última atualização do Aliados Gaming.                                                       |
| `!config <jogador> [atualizar]` *(aliases: `!settings`, `!cfg`)* | Busca mouse, crosshair, vídeo e viewmodel de um pro no ProSettings.net (cache SQLite de 30 dias).    |
| `!comandos` *(alias: `!help`)*                                   | Lista todos os comandos disponíveis no grupo.                                                        |

### Exclusivos do Grupo Aliados (`GRUPO_ALIADOS_ID`)

| Comando                                                 | Descrição                                                                       |
| :------------------------------------------------------ | :------------------------------------------------------------------------------ |
| `!perfil [nick \| @jogador]`                            | Card PNG com foto da Steam, ELO, Level, Rating, forma e patentes.               |
| `!x1 <nick1> <nick2>`                                   | Card PNG de duelo comparativo + confronto direto (contra e juntos).             |
| `!ultimojogo`                                           | Card PNG com scoreboard, MVP, delta de ELO e link da demo da última partida.    |
| `!partida [ID]`                                         | Lista IDs recentes ou gera o card PNG de uma partida específica.                |
| `!ranking [elo\|rating\|kd\|adr\|hs\|mvp\|winrate]`     | Top 10 da temporada por critério.                                               |
| `!zoeira`                                               | Ranking da Zoeira (5 melhores e 5 piores da temporada).                         |
| `!mapas [nick \| server]`                               | Estatísticas de mapas do jogador ou do servidor.                                |
| `!carrasco [nick \| @jogador]`                          | Maiores carrascos e fregueses no histórico.                                     |
| `!parceiro [nick \| @jogador]`                          | Melhores parceiros e maiores zicas jogando juntos.                              |
| `!times [lobby]`                                        | Sugestão de times balanceados (ELO do servidor + FACEIT/Premier/GC).            |
| `!faceit [1-10]` / `!mm [pontos]` / `!gc <1-21>`        | Puxa automático (FACEIT/Premier) ou registra patente manual para o `!times`.    |
| `!patentes`                                             | Lista as patentes calibradas da galera.                                         |
| `!setpatente @jogador <gc\|faceit\|mm\|destravar> [v]`  | *(Owner/SuperAdmin)* Define e trava a patente de um jogador.                    |
| `!presencial [ano \| nick]`                             | Lista campeões e edições presenciais (*IEM Saint White*).                       |
| `!server`                                               | Status ao vivo do servidor CS2, mapa, jogadores online e `connect`.             |

---

## ⚙️ Instalação, Configuração e Testes

1. Clone o repositório e instale as dependências:
   ```bash
   npm install
   ```
2. Copie o modelo de variáveis de ambiente e preencha seu `.env` (nunca commite o `.env` real):
   ```bash
   cp .env.example .env
   ```
   Principais variáveis:
   ```env
   DISCORD_LINK=https://discord.gg/seu-link-aqui
   ADMIN_WA_ID=5511999999999@c.us
   GEMINI_API_KEY=
   PANDASCORE_TOKEN=

   # Integração exclusiva do Grupo Aliados (Painel CS2 local)
   GRUPO_ALIADOS_ID=SEU_GRUPO_ALIADOS@g.us
   CS2_PANEL_URL=http://127.0.0.1:8888
   ALIADOS_SITE_URL=https://seu-painel.exemplo.com
   ALIADOS_AUTO_POST=false

   # Calibração automática de patentes externas (!times / !faceit / !mm)
   FACEIT_API_KEY=
   LEETIFY_API_KEY=
   ```
3. Execute a suíte de testes automatizados (SQLite em memória via `node --test`):
   ```bash
   npm test
   ```
4. Inicie o bot:
   ```bash
   npm start
   ```
5. Escaneie o QR Code no terminal e bora pro game!

---

_Desenvolvido para quem não aguenta mais perder tempo organizando mix. Se for pra trollar, nem entra no lobby._ 🔫💨

---

---

# 🎮 Bot Aliados — CS2 Lobby Manager for WhatsApp

![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white)
![Gemini](https://img.shields.io/badge/Gemini_API-8E75B2?style=for-the-badge&logo=googlegemini&logoColor=white)
![WhatsApp](https://img.shields.io/badge/WhatsApp-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)

**Bot Aliados** is an automated lobby management system for Counter-Strike 2 built on top of WhatsApp. No more chaotic manual lists that nobody respects — the bot handles starters, substitutes, temporary fill-ins ("completes"), direct slot transfers, scheduling, stats, visual PNG cards, FACEIT/Premier/GC-calibrated team balancing, HLTV match schedules/results, AI-summarized CS2 patch notes, and deep integration with a local MatchZy CS2 stats panel.

---

## 🚀 Tech Stack

Built for stability and performance in high-traffic group chats:

- **Node.js (CommonJS):** Asynchronous message processing runtime with native `node --test` support.
- **whatsapp-web.js + Puppeteer:** WhatsApp Web automation plus headless Chromium rendering for visual PNG cards (`!perfil`, `!x1`, `!ultimojogo`, `!partida`, and automated post-match recaps).
- **SQLite:** Embedded relational database persisting lobbies, participants, nicknames, groups, WhatsApp ↔ Steam links (`player_links`), external ranks (`player_ranks`), and stats.
- **Google Gemini API:** Automatically translates and summarizes official Valve CS2 Patch Notes into Portuguese for all authorized groups.
- **FACEIT Data API & Leetify API:** Automatic sync of FACEIT Level/ELO and CS2 Premier rating to calibrate team balancing (`!times`).
- **Cheerio & RSS Parser:** Fetches HLTV CS2 matches/results (highlighting Brazilian teams), ProSettings.net pro configs, and Valve's official RSS feed.

---

## 🕹️ Lobby & Match System

The core engine manages match queues, automatically handling starters, up to 5 substitutes, temporary completes, and room leadership.

- **`!eu`** *(aliases: `!entrar`, `!join`)* — Joins the active lobby as a starter. In standard groups, if the room is full and has **completes**, a real group member automatically replaces the most recent complete; otherwise, they enter the substitute queue. Prevents overlapping matches within `1h30`.
- **`!sair`** *(alias: `!quit`)* — Leaves the match. Promotes the first substitute if available, passes room leadership (`criador_id`) to the next real starter if the creator leaves, and cancels the lobby if no real players remain.
- **`!passarvaga @player`** *(alias: `!cedervaga`)* — Transfers your starter slot directly to another group member (checking schedule conflicts, clearing any substitute entry they had, transferring leadership if you were the creator, and avoiding choke penalties).
- **`!complete <nick>`** — Adds a temporary fill-in player to the active match (max **2** in `LOBBY`, **5** in `MIX`). Restricted to the room creator or SuperAdmins in standard groups; in the Aliados group, open to any member starting at **15:00** on match day.
- **`!start`** — Closes the lobby and records **+1 match played** in `estatisticas` for real starters only (completes are ignored).
- **`!kick [pos | S1..S5 | nick | @player]`** — Removes a starter, complete, or **substitute** (`S1`, `@mention`, or nickname). If the room creator is kicked, leadership transfers to the next real starter.

> List rendering is centralized in [listFormatter.js](src/utils/listFormatter.js), displaying completes with a `[Complete]` tag and sanitizing WhatsApp markdown markers in nicknames.

---

## 🏆 Aliados Group Exclusive Integration (CS2 Panel / MatchZy)

All features below are **strictly scoped** to the group configured via `GRUPO_ALIADOS_ID` (or `!setaliados`) — other authorized groups remain completely unaffected.

### 🎨 Visual PNG Cards (FACEIT / HLTV Style)
Rendered via Puppeteer in [profileCardService.js](src/services/profileCardService.js) with real Steam avatars and map backgrounds:
- **`!perfil [nick | @player]`** — Profile card with Steam avatar, `★ VIP` badge, ELO, Level, Rating, K/D, ADR, HS%, Winrate, recent form, 7-day summary, and external ranks in the caption.
- **`!x1 <nick1> <nick2>`** *(or `!x1 <nick>` / `!x1 @p1 @p2`)* — Head-to-head comparison card with both Steam avatars, stat bars, and direct match history (against & together).
- **`!ultimojogo` / `!partida [ID]`** — Full scoreboard card with map background, final score, MVP card with Steam avatar, per-player ELO deltas, and direct **demo (.dem)** download link.

### 📊 Stats, Maps, Rivalries & LAN Champions
- **`!ranking [elo | rating | kd | adr | hs | mvp | winrate]`** — Season Top 10 by metric.
- **`!zoeira`** — Fun awards leaderboard (Top 5 best and Top 5 worst seasonal awards).
- **`!mapas [nick | server]`** — Player map stats or most-played server maps.
- **`!carrasco [nick | @player]`** — Nemeses (highest loss rate against) and favorite opponents.
- **`!parceiro [nick | @player]`** — Best teammates and worst duo synergy.
- **`!presencial [year | nick]`** — Hall of Champions for in-person LAN editions (*IEM Saint White*), filterable by year or player.
- **`!server`** — Live CS2 server status (map, online players, `connect` command, and GOTV).

### ⚖️ Team Balancing (`!times`) & External Rank Calibration
- **`!times [lobby]`** — Exact combinatorial optimizer for the fairest 5v5 split, blending server ELO/phase with FACEIT, CS2 Premier, and GC ranks, displaying team averages, win probabilities, and suggested captains.
- **`!faceit [1-10]`** — With no args, auto-fetches official **FACEIT API** Level & ELO via linked SteamID64; also accepts manual entry.
- **`!mm [rating]`** — With no args, auto-fetches **CS2 Premier** rating via **Leetify API**; also accepts manual entry (e.g. `!mm 14500` or `!mm 14.5k`).
- **`!gc <1-21>`** — Registers Gamers Club level for calibration.
- **`!patentes`** — Lists all calibrated external ranks.
- **`!setpatente @player <gc|faceit|mm|destravar> [value]`** — *(Owner/SuperAdmin)* Overrides and locks (`🔒`) a player's rank.

### 🤖 Aliados Automations & Rules
- **Smart `!eu` reactions:** reacts when a joining player is #1, On Fire, holds a Zoeira award, or is on a losing streak (once per player per lobby).
- **Full-lobby / `!start` preview:** automatically appends average ELO, head-to-head rivalries in the lobby, and the server `connect` command.
- **Automated post-match recap (`!posjogo`):** polls MatchZy every 60s and posts the match PNG card + MVP + demo link as soon as a match ends.
- **Weekly rank auto-sync (`!syncpatentes`):** runs every **Sunday at 19:50**, refreshing linked FACEIT/Premier ranks and highlighting weekly climbers.
- **Weekly bulletin (`!boletim`):** sent every **Sunday at 20:00** summarizing weekly matches, most active players, top riser/faller, best single-map performance, and Top 3.
- **15:00 Complete rule (Aliados):** `!complete` opens to any group member at **15:00** on match day; starter completes are protected once allowed, and overflow joins the substitute queue in arrival order.

---

## 📅 Scheduling, Hour-H Alarm & Cleanup Job

Lobbies (5 players) and mixes (10 players) can be scheduled for today or up to **7 days in advance**:

```text
!lobby 17/05 20h Ranked Night
!mix 17/05 21h Weekly Mix
```

- Future matches display a `📅 17/05 às 20:00` prefix across interactions (`!eu`, `!sair`, `!status`).
- **Hour-H Alarm & Auto-Start:** When the scheduled time arrives, full lobbies auto-start and credit stats to real starters; incomplete lobbies notify starters with `!start` / `!cancelar` prompts.
- **Smart Cleanup Job (05:00):** Cancels expired matches (handling New Year rollover and missing dates) and clears HLTV cache while preserving future scheduled lobbies.

---

## 🛠️ Technical Highlights

- **Anti-Race Condition ([player.js](src/commands/player.js)):** Combines 3s per-user debounce with a per-group sequential queue lock (`comTravaGrupo`) so concurrent joins never exceed `max_players`.
- **WhatsApp Markdown Nickname Sanitization ([waFormat.js](src/utils/waFormat.js)):** Strips user-added `*bold*`/`~strike~` wrappers and extra spaces, replaces stray `*` with `∗`, and appends Word Joiners (`\u2060`) after `_`, `~`, and `` ` `` so nicknames never break message formatting.
- **Isolated Completes (`is_complete`):** Stored solely in `jogadores_partida` with synthetic IDs, automatically excluded from WhatsApp `@mentions` and player stats tables.
- **Word-Boundary Command Parser ([messageParser.js](src/utils/messageParser.js)):** Prevents false positives like `!euforia` matching `!eu`.
- **Runtime Media Patch ([bot.js](src/bot.js)):** Wraps `WWebJS.processMediaData` to ensure reliable PNG card delivery on recent WhatsApp Web versions.
- **Time-Aware Choke Tracking:** Choke penalties only trigger when leaving via `!sair` within 1 hour of match time with at least half the slots filled (`!passarvaga` never penalizes).

---

## 🔐 Administration — Owner & Superadmins

| Level           | Who                        | Scope                   | Powers                                                                                   |
| :-------------- | :------------------------- | :---------------------- | :--------------------------------------------------------------------------------------- |
| **Owner**       | `ADMIN_WA_ID` in `.env`    | DM + all groups         | Full control (groups, superadmins, links, announcements, automations, `!setpatente`)     |
| **Superadmin**  | Registered via `!addadmin` | Groups + DM (links)     | Moderate any lobby, `!setpatente`, `!setaliados`, and manage player links via DM         |
| **Room leader** | Lobby creator              | Own lobby               | `!start`, `!cancelar`, `!horario`, `!titulo`, `!kick`, `!complete`                       |
| **Group admin** | WhatsApp group admin       | Own group only          | `!kick`, `!setdiscord`                                                                   |

### Private DM Commands

| Command                                         | Permission       | Description                                                                   |
| :---------------------------------------------- | :--------------- | :---------------------------------------------------------------------------- |
| `!ajuda`                                        | Owner / SuperAdm | Lists available DM commands                                                   |
| `!status` / `!grupos` / `!admins`               | Owner            | Inspect open lobbies, authorized groups, and superadmins                      |
| `!logs [out\|error] [N]`                        | Owner            | Tail PM2 logs (default: `out`, 20 lines)                                      |
| `!aprovar [id]` / `!revogar [id]`               | Owner            | Approve or revoke a group                                                     |
| `!cancelar [#group] [lobby]`                    | Owner            | Remotely cancel a lobby and notify the group                                  |
| `!addadmin [num]` / `!removeadmin [num]`        | Owner            | Add or remove a superadmin                                                    |
| `!setaliados [#group \| groupId]`               | Owner            | Set the official Aliados group (also supported inside a group)                |
| `!vinculos [pendentes \| site]`                 | Owner / SuperAdm | List linked players, unlinked Aliados members, or unlinked panel players      |
| `!autovincular`                                 | Owner / SuperAdm | Automatically match bot nicknames to CS2 panel profiles                       |
| `!vincular bot_nick = site_nick_or_steamid`     | Owner / SuperAdm | Manually link a WhatsApp user to a SteamID64 / panel profile                  |
| `!desvincular nick_or_number`                   | Owner / SuperAdm | Remove a player's saved link                                                  |
| `!posjogo [on \| off]`                          | Owner            | Toggle automated post-match PNG recaps                                        |
| `!boletim [testar \| enviar \| on \| off]`      | Owner            | Preview in DM, send immediately, or toggle the Sunday 20:00 weekly bulletin   |
| `!syncpatentes [testar \| status \| on \| off]` | Owner            | Run FACEIT/Premier sync or toggle the Sunday 19:50 weekly auto-sync           |
| `!comunicado [todos] <message>`                 | Owner            | Post an announcement in the Aliados group (optionally mentioning `@todos`)    |

---

## ⚙️ Setup & Tests

1. Clone the repository and install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your values (never commit `.env`):
   ```bash
   cp .env.example .env
   ```
3. Run the automated test suite (in-memory SQLite via `node --test`):
   ```bash
   npm test
   ```
4. Start the bot:
   ```bash
   npm start
   ```
5. Scan the QR code in the terminal and queue up!

---

_Built for people who are tired of wasting 10 minutes organizing a lobby before every match. If you're going to troll, don't join._ 🔫
