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

O **Bot Aliados** é um sistema automatizado para organização de partidas de Counter-Strike 2 via WhatsApp. Esqueça a bagunça de listas manuais que ninguém respeita: o bot gerencia entradas, saídas, reservas, completes, trocas de vaga, horários, estatísticas e ainda mantém a rapaziada informada com jogos da HLTV, patch notes do CS2 resumidos por IA e novidades do servidor Aliados Gaming.

---

## 🚀 Tecnologias Core

O projeto foi construído com foco em estabilidade e performance para grupos de alta rotatividade:

- **Node.js (CommonJS):** Runtime assíncrono para processamento de mensagens e execução de testes nativos via `node --test`.
- **whatsapp-web.js:** Biblioteca principal para interação com o WhatsApp Web via Puppeteer.
- **SQLite:** Banco de dados relacional para persistência de lobbies, participantes, nicks, grupos e estatísticas sem precisar de servidor externo.
- **Google Gemini API:** Resume automaticamente os Patch Notes oficiais do CS2 da Valve em português gamer para todos os grupos autorizados.
- **Cheerio & RSS Parser:** Coleta jogos/resultados de CS2 na HLTV (com destaque para times brasileiros) e monitora o feed oficial da Valve.

---

## 🕹️ Sistema de Lobbies e Partidas

O coração do bot é o gerenciamento de filas. O sistema controla titulares, suplentes (até 5 na fila de espera), completes e liderança da sala automaticamente.

- **`!eu`** *(aliases: `!entrar`, `!join`)* — Entra na lobby ativa como titular. Se a sala estiver cheia e houver **completes** na lista, o membro real assume automaticamente o lugar do complete mais recente; caso contrário, entra na fila de suplentes. Também valida conflitos de horário (`1h30` entre partidas).
- **`!sair`** *(alias: `!quit`)* — Remove você da partida. Se você era titular e havia reserva, o primeiro suplente sobe automaticamente. Se você era o dono da sala, a coroa passa ao próximo titular real; se não restar nenhum jogador real, a lobby é cancelada.
- **`!passarvaga @jogador`** *(alias: `!cedervaga`)* — Transfere sua vaga de titular diretamente para outro membro do grupo (validando conflito de agenda, transferindo a coroa se você for o dono da sala e sem contar arregada).
- **`!complete <nick>`** — Adiciona um jogador avulso/complete na partida ativa (máx. **2** em `LOBBY` e **5** em `MIX`). Exclusivo do líder da sala ou SuperAdmin, com trava anti-troll e sem sujar as tabelas principais de jogadores/estatísticas.
- **`!start`** — Fecha a lobby, marca o início do jogo e contabiliza **+1 partida** nas estatísticas apenas para os titulares reais (completes são ignorados).
- **`!kick [posição | nick | @jogador]`** — Remove um titular ou complete da lista. Se o dono da sala sofrer kick, a coroa é transferida para o próximo titular real.

> A identidade visual das listas é centralizada em [listFormatter.js](src/utils/listFormatter.js), exibindo completes com a tag `[Complete]` sem tentar consultar contatos inexistentes no WhatsApp.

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

Em grupos movimentados, vários jogadores podem mandar `!eu` no mesmo instante para a última vaga. O bot combina duas camadas de proteção em [player.js](src/commands/player.js):

- **Debounce por jogador (`jogadoresEmOperacao`):** bloqueia spam repetido do mesmo usuário por 3 segundos.
- **Fila sequencial por grupo (`comTravaGrupo`):** serializa operações que alteram vagas (`!eu`, `!sair`, `!kick`, `!complete`, `!passarvaga`), impedindo que dois usuários diferentes ultrapassem `max_players`.

### 🧩 Isolamento de Completes (`is_complete`)

Completes existem apenas na tabela `jogadores_partida` com `is_complete = 1`, `nick_complete` e ID sintético `complete_<timestamp>_<rand>`:

- Não criam registros fantasmas na tabela `nicks` nem entram no ranking/estatísticas (`estatisticas`).
- São filtrados automaticamente de todas as menções (`@todos`, alteração de horário, alarme da Hora H) em [mentions.js](src/utils/mentions.js).
- O nick passa por sanitização (remove `@`, quebras de linha e espaços extras, exige 2 a 18 caracteres e bloqueia duplicidade case/acento-insensitive na sala).
- Ao dar `!start`, `!cancelar` ou na limpeza da vassoura, os completes se encerram junto com a partida.

### 🔤 Parser com Fronteira de Palavra

Em [messageParser.js](src/utils/messageParser.js), os aliases exigem fim de mensagem ou espaço logo após o comando — evitando falsos positivos como `!euforia` acionar `!eu`.

### 🔔 Notificações Seletivas e Whitelist de Grupos

- `!silenciar` e `!notificar` permitem que cada jogador escolha se quer ser marcado no `@todos` de novas lobbies.
- Grupos não autorizados são bloqueados pelo middleware `isGrupoAutorizado` e notificados automaticamente ao owner (`ADMIN_WA_ID`) para aprovação com `!aprovar`.

### 📰 Patch Notes com IA, HLTV e Updates do Aliados Gaming

- **Patch Notes CS2 (`!novidades`):** monitora o RSS da Valve a cada 30 minutos e resume novidades em PT-BR com Google Gemini, enviando aos grupos autorizados.
- **HLTV (`!jogos`, `!jogosbr`, `!resultados`, `!resultadosbr`):** cache no SQLite com cooldown anti-spam por grupo e destaque para times brasileiros.
- **Aliados Gaming (`!aliados`):** monitora alterações em `atu_aliados.json` a cada 2 minutos (persistindo o último ID na tabela `config`) e anuncia automaticamente no grupo configurado.

### 🏃 Sistema de Arregadas com Critério Temporal

A penalidade de arregada só é registrada se o titular sair pelo `!sair` faltando **menos de 1 hora** para o horário marcado **e** com pelo menos metade das vagas preenchidas. Transferir a vaga com `!passarvaga` não gera penalidade.

---

## 🔐 Administração — Owner & Superadmins

| Nível              | Quem                       | Onde age               | Poderes                                                                                |
| :----------------- | :------------------------- | :--------------------- | :------------------------------------------------------------------------------------- |
| **Owner**          | `ADMIN_WA_ID` no `.env`    | DM + todos os grupos   | Acesso total (inclui `!atualizarjogos` nos grupos)                                     |
| **Superadmin**     | Cadastrado via `!addadmin` | Apenas nos grupos      | Moderar qualquer lobby (`!cancelar`, `!start`, `!horario`, `!titulo`, `!kick`, `!complete`) |
| **Líder da sala**  | Criador da lobby           | Na própria lobby       | `!start`, `!cancelar`, `!horario`, `!titulo`, `!kick`, `!complete`                     |
| **Admin de grupo** | Admin do WhatsApp          | Apenas o próprio grupo | `!kick`, `!setdiscord`                                                                 |

### Comandos do Owner no Privado (`!ajuda`)

Qualquer número diferente de `ADMIN_WA_ID` que enviar mensagem no privado é ignorado silenciosamente.

| Comando                      | Descrição                                                          |
| :--------------------------- | :----------------------------------------------------------------- |
| `!status`                    | Lobbies abertas em todos os grupos                                 |
| `!grupos`                    | Lista numerada dos grupos autorizados                              |
| `!admins`                    | Superadmins cadastrados com data de atribuição                     |
| `!logs [out\|error] [N]`     | Últimas N linhas do log do PM2 (padrão: `out`, 20 linhas)          |
| `!aprovar [groupId]`         | Autoriza um grupo                                                  |
| `!revogar [groupId]`         | Revoga autorização de um grupo                                     |
| `!cancelar [#grupo] [lobby]` | Cancela lobby remotamente e notifica o grupo (ex.: `!cancelar 2 1`) |
| `!addadmin [numero]`         | Adiciona superadmin (ex.: `!addadmin 5512999999999`)               |
| `!removeadmin [numero]`      | Remove superadmin                                                  |

---

## 📜 Comandos nos Grupos

| Comando                                | Descrição                                                            |
| :------------------------------------- | :------------------------------------------------------------------- |
| `!lobby [hora] [titulo]`               | Cria uma fila para 5 jogadores.                                      |
| `!lobby [DD/MM] [hora] [titulo]`       | Agenda uma fila para data futura (máx. 7 dias).                      |
| `!mix [hora] [titulo]`                 | Cria um 5x5 para 10 jogadores.                                       |
| `!mix [DD/MM] [hora] [titulo]`         | Agenda um 5x5 para data futura (máx. 7 dias).                        |
| `!eu`                                  | Entra na lista (titular, substitui complete se cheia, ou suplente).  |
| `!sair`                                | Sai da partida e libera a vaga.                                      |
| `!passarvaga @jogador`                 | Passa sua vaga de titular diretamente para outro jogador.            |
| `!complete <nick>`                     | *(Líder/SuperAdmin)* Adiciona um complete na lista.                  |
| `!kick [posição \| nick \| @jogador]`  | *(Líder/Admin)* Remove jogador ou complete da lista.                 |
| `!status` *(alias: `!lista`)*          | Exibe as listas abertas no grupo.                                    |
| `!start`                               | Fecha a lista, inicia o jogo e pontua titulares reais.               |
| `!cancelar` *(aliases: `!fechar`, `!drop`)* | Cancela a lobby e reseta a fila.                                |
| `!horario [hora]`                      | Atualiza o horário da partida (validando conflitos dos titulares).   |
| `!titulo [nome]`                       | Atualiza o título da partida.                                        |
| `!nick [nome]` *(alias: `!meunick`)*   | Define seu apelido na lista.                                         |
| `!silenciar`                           | Desativa menções automáticas para você.                              |
| `!notificar`                           | Reativa menções automáticas para você.                               |
| `!setdiscord [link]`                   | *(Admin do grupo)* Define o link do Discord do grupo.                |
| `!discord`                             | Exibe o link do Discord configurado.                                 |
| `!jogos` / `!jogosbr`                  | Jogos de CS2 do dia (geral / times brasileiros).                     |
| `!resultados` / `!resultadosbr`        | Resultados de CS2 do dia (geral / times brasileiros).                |
| `!novidades`                           | Última atualização oficial do CS2 resumida por IA.                   |
| `!aliados`                             | Mostra a última atualização do Aliados Gaming.                       |
| `!config <jogador> [atualizar]` *(aliases: `!settings`, `!cfg`)* | Busca mouse, crosshair, vídeo e viewmodel de um pro no ProSettings.net (salvo no SQLite por 30 dias; `atualizar` restrito a Owner/SuperAdmin). |
| `!comandos` *(alias: `!help`)*         | Lista todos os comandos disponíveis no grupo.                        |

---

## ⚙️ Instalação, Configuração e Testes

1. Clone o repositório e instale as dependências:
   ```bash
   npm install
   ```
2. Configure o arquivo `.env` na raiz do projeto:
   ```env
   ADMIN_WA_ID=5512999999999@c.us
   GEMINI_API_KEY=sua_chave_aqui
   # Opcionais (monitoramento Aliados Gaming):
   GRUPO_ALIADOS_ID=120363XXXXXXXXXX@g.us
   ALIADOS_JSON_PATH=./src/utils/atu_aliados.json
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

**Bot Aliados** is an automated lobby management system for Counter-Strike 2 built on top of WhatsApp. No more chaotic manual lists that nobody respects — the bot handles starters, substitutes, temporary fill-ins ("completes"), direct slot transfers, scheduling, stats, HLTV match schedules/results, AI-summarized CS2 patch notes, and Aliados Gaming server updates.

---

## 🚀 Tech Stack

Built for stability and performance in high-traffic group chats:

- **Node.js (CommonJS):** Asynchronous message processing runtime with native `node --test` support.
- **whatsapp-web.js:** Core library for WhatsApp Web interaction via Puppeteer.
- **SQLite:** Embedded relational database for persisting lobbies, participants, nicknames, groups, and stats without needing an external DB server.
- **Google Gemini API:** Automatically translates and summarizes official Valve CS2 Patch Notes into Portuguese for all authorized groups.
- **Cheerio & RSS Parser:** Scrapes HLTV CS2 matches/results (highlighting Brazilian teams) and monitors Valve's official RSS feed.

---

## 🕹️ Lobby & Match System

The core engine manages match queues, automatically handling starters, up to 5 substitutes, temporary completes, and room leadership.

- **`!eu`** *(aliases: `!entrar`, `!join`)* — Joins the active lobby as a starter. If the room is full and has **completes**, a real group member automatically replaces the most recent complete; otherwise, they are placed in the substitute queue. Also prevents overlapping matches within `1h30`.
- **`!sair`** *(alias: `!quit`)* — Leaves the match. Promotes the first substitute if available, passes room leadership (`criador_id`) to the next real starter if the creator leaves, and cancels the lobby if no real players remain.
- **`!passarvaga @player`** *(alias: `!cedervaga`)* — Transfers your starter slot directly to another group member (checking schedule conflicts, removing any substitute entry they had, transferring leadership if you were the creator, and avoiding choke penalties).
- **`!complete <nick>`** — Adds a temporary fill-in player to the active match (max **2** in `LOBBY`, **5** in `MIX`). Restricted to the room creator or SuperAdmins, with anti-troll sanitization and without polluting the main `nicks` or `estatisticas` tables.
- **`!start`** — Closes the lobby and records **+1 match played** in `estatisticas` for real starters only (completes are ignored).
- **`!kick [pos | nick | @player]`** — Removes a starter or complete by slot number, complete nickname, or `@mention`. If the room creator is kicked, leadership automatically transfers to the next real starter.

> List rendering is centralized in [listFormatter.js](src/utils/listFormatter.js), showing completes with a `[Complete]` tag without querying non-existent WhatsApp contacts.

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

### 🛡️ Anti-Race Condition (Debounce + Per-Group Queue)

When multiple players send `!eu` simultaneously for the last slot, [player.js](src/commands/player.js) protects consistency with two layers:

- **Per-user debounce (`jogadoresEmOperacao`):** Blocks repeated calls from the same sender for 3 seconds.
- **Per-group sequential lock (`comTravaGrupo`):** Serializes slot-mutating commands (`!eu`, `!sair`, `!kick`, `!complete`, `!passarvaga`) per group so concurrent users cannot exceed `max_players`.

### 🧩 Isolated Completes (`is_complete`)

Completes live exclusively inside `jogadores_partida` with `is_complete = 1`, `nick_complete`, and synthetic ID `complete_<timestamp>_<rand>`:

- Never inserted into `nicks` or `estatisticas`.
- Automatically stripped from WhatsApp `@mentions` (`@todos`, time change notices, Hour-H alarms) in [mentions.js](src/utils/mentions.js).
- Nicknames are sanitized (strips `@`, newlines, extra spaces; 2–18 characters; case/accent-insensitive duplicate protection).
- Automatically cleaned up when the match closes via `!start`, `!cancelar`, or the cleanup cron.

### 🔤 Word-Boundary Command Parser

[messageParser.js](src/utils/messageParser.js) requires whitespace or end-of-message after command aliases so words like `!euforia` never trigger `!eu`.

### 🔔 Selective Notifications & Group Whitelist

- `!silenciar` and `!notificar` let players opt in/out of `@todos` lobby notifications.
- Unauthorized groups are blocked by `isGrupoAutorizado` and automatically reported to the owner (`ADMIN_WA_ID`) for approval via `!aprovar`.

### 📰 AI Patch Notes, HLTV & Aliados Gaming Updates

- **CS2 Patch Notes (`!novidades`):** Polls Valve's official RSS every 30 minutes, summarizes updates in Portuguese via Google Gemini, and broadcasts to authorized groups.
- **HLTV (`!jogos`, `!jogosbr`, `!resultados`, `!resultadosbr`):** SQLite-cached daily CS2 matches and results with per-group cooldown and Brazilian team highlights.
- **Aliados Gaming (`!aliados`):** Polls `atu_aliados.json` every 2 minutes (tracking the latest ID in `config`) and posts updates to the configured group.

### 🏃 Time-Aware Choke Tracking

A choke penalty is only recorded when a starter leaves via `!sair` with **less than 1 hour** remaining before match time **and** at least half the slots filled. Handing over your slot via `!passarvaga` does not incur a penalty.

---

## 🔐 Administration — Owner & Superadmins

| Level           | Who                        | Scope           | Powers                                                                                     |
| :-------------- | :------------------------- | :-------------- | :----------------------------------------------------------------------------------------- |
| **Owner**       | `ADMIN_WA_ID` in `.env`    | DM + all groups | Full access (including `!atualizarjogos` in groups)                                        |
| **Superadmin**  | Registered via `!addadmin` | Groups only     | Moderate any lobby (`!cancelar`, `!start`, `!horario`, `!titulo`, `!kick`, `!complete`)    |
| **Room leader** | Lobby creator              | Own lobby       | `!start`, `!cancelar`, `!horario`, `!titulo`, `!kick`, `!complete`                         |
| **Group admin** | WhatsApp group admin       | Own group only  | `!kick`, `!setdiscord`                                                                     |

### Owner DM Commands (`!ajuda`)

Any private message from a number other than `ADMIN_WA_ID` is silently ignored.

| Command                      | Description                                                    |
| :--------------------------- | :------------------------------------------------------------- |
| `!status`                    | Open lobbies across all authorized groups                      |
| `!grupos`                    | Numbered list of authorized groups                             |
| `!admins`                    | Registered superadmins with assignment timestamp               |
| `!logs [out\|error] [N]`     | Last N lines of PM2 logs (default: `out`, 20 lines)            |
| `!aprovar [groupId]`         | Authorizes a group                                             |
| `!revogar [groupId]`         | Revokes group authorization                                    |
| `!cancelar [#group] [lobby]` | Cancels a lobby remotely and notifies the group (`!cancelar 2 1`) |
| `!addadmin [number]`         | Adds a superadmin (e.g. `!addadmin 5512999999999`)             |
| `!removeadmin [number]`      | Removes a superadmin                                           |

---

## 📜 Group Commands

| Command                                 | Description                                                           |
| :-------------------------------------- | :-------------------------------------------------------------------- |
| `!lobby [time] [title]`                 | Creates a 5-player queue.                                             |
| `!lobby [DD/MM] [time] [title]`         | Schedules a 5-player queue up to 7 days ahead.                        |
| `!mix [time] [title]`                   | Creates a 5v5 queue for 10 players.                                   |
| `!mix [DD/MM] [time] [title]`           | Schedules a 5v5 queue up to 7 days ahead.                             |
| `!eu`                                   | Joins the lobby (starter, replaces a complete if full, or substitute).|
| `!sair`                                 | Leaves the match and frees the slot.                                  |
| `!passarvaga @player`                   | Transfers your starter slot directly to another group member.         |
| `!complete <nick>`                      | *(Leader/SuperAdmin)* Adds a temporary complete player.               |
| `!kick [pos \| nick \| @player]`       | *(Leader/Admin)* Removes a player or complete from the list.          |
| `!status` *(alias: `!lista`)*           | Shows open lobbies in the group.                                      |
| `!start`                                | Closes lobby and records match stats for real starters.               |
| `!cancelar` *(aliases: `!fechar`, `!drop`)* | Cancels the lobby and resets the queue.                           |
| `!horario [time]`                       | Updates match time (checking starter schedule conflicts).             |
| `!titulo [name]`                        | Updates match title.                                                  |
| `!nick [name]` *(alias: `!meunick`)*    | Sets your display name in the list.                                   |
| `!silenciar`                            | Disables automatic mentions for you.                                  |
| `!notificar`                            | Re-enables automatic mentions for you.                                |
| `!setdiscord [link]`                    | *(Group admin)* Sets the group's Discord link.                        |
| `!discord`                              | Displays the configured Discord link.                                 |
| `!jogos` / `!jogosbr`                   | Today's CS2 matches (all / Brazilian teams).                          |
| `!resultados` / `!resultadosbr`         | Today's CS2 results (all / Brazilian teams).                          |
| `!novidades`                            | Latest official CS2 update summarized by AI.                          |
| `!aliados`                              | Shows the latest Aliados Gaming update.                               |
| `!config <player> [atualizar]` *(aliases: `!settings`, `!cfg`)* | Fetches mouse, crosshair, video & viewmodel settings of a CS2 pro from ProSettings.net (stored in SQLite for 30 days; `atualizar` restricted to Owner/SuperAdmin). |
| `!comandos` *(alias: `!help`)*          | Lists all available group commands.                                   |

---

## ⚙️ Setup & Tests

1. Clone the repository and install dependencies:
   ```bash
   npm install
   ```
2. Configure `.env` in the project root:
   ```env
   ADMIN_WA_ID=5512999999999@c.us
   GEMINI_API_KEY=your_key_here
   # Optional (Aliados Gaming updates):
   GRUPO_ALIADOS_ID=120363XXXXXXXXXX@g.us
   ALIADOS_JSON_PATH=./src/utils/atu_aliados.json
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
