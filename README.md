# Savage Dice 🎲

**A Discord bot for playing Savage Worlds Adventure Edition (SWADE) online with your friends.**

It rolls the dice, keeps everyone's character sheets, deals the initiative cards and tracks Bennies and Wounds. The GM gets a private screen for secret rolls and monsters. The maths and bookkeeping are done for you, so the table can focus on the story.

### ⬇️ [Download Savage Dice](https://github.com/EY4O/savage-dice/releases/latest/download/Savage-Dice.zip)

Unzip it, then double-click **Install Savage Dice** ([full steps below](#the-easy-way-windows)). Free, and always the newest version. [What's new](https://github.com/EY4O/savage-dice/releases)

> Savage Dice is a free fan project. It is **not** made or endorsed by Pinnacle Entertainment Group, who own Savage Worlds. All rules explanations in the bot are short summaries in our own words. To play, you'll want the *Savage Worlds Adventure Edition* rulebook.

**Contents:** [What it does](#what-it-does) · [Set it up (step by step)](#set-it-up-step-by-step) · [Your first game](#your-first-game) · [Commands](#commands) · [Something's not working?](#somethings-not-working) · [For developers](#for-developers)

---

## What it does

- 🎲 **Dice that "ace"**: every die rerolls and adds when it hits its highest number. Trait rolls add the **Wild Die**, and the bot tells you if you succeeded, how many **raises** you got, or if it was a **critical failure**.
- 📜 **Character sheets**: attributes, skills, Edges, Hindrances, weapons, Bennies. Parry and Toughness are worked out for you. Your sheet has **roll buttons**, so you don't have to type anything. New players can press **🧙 Make my hero** in #how-to-play to build a hero step by step (attributes, skills, gear) with buttons, with the points worked out for them.
- ⚔️ **Fights**: the Action Deck deals initiative cards (Jokers and all). Hits are compared to Toughness, and Shaken and Wounds are written onto the sheet. **Buttons** run the fight: Next turn, Deal next round, Recover, Soak with a Benny, and a private actions panel for each hero (attack a foe, roll a skill) and each NPC, so nobody has to remember a command.
- 🙈 **A private GM screen**: secret rolls, NPCs and monsters (paste a stat block and it reads it), attacks against the heroes.
- 🏠 **Private character rooms**: each hero gets a channel only their player and the GMs can see, with their live sheet, backstory and any handouts the GM leaves.
- ⏳ **Dramatic Tasks, Advances, Conditions**: race-the-clock challenges, levelling up (with Rank checks), Distracted, Vulnerable, Stunned and the rest.
- 📅 **Scheduling**: set the next game once and everyone sees it in their own time zone, with a reminder ping before it starts. A read-only `📅-next-game` channel at the very top always shows when it is.
- 📖 **Prepared campaigns**: `/prep prompt` gives the GM a ready-made prompt for Claude or ChatGPT. The AI writes the campaign as a JSON file, and `/prep import` loads it: NPCs with full stats (ready for fights), and the scenes in order with GM notes and loot, shown by `/prep show`.
- 🔊 **Voice channels**: **🎲 Table Voice** for the whole party, and **🔒 GM Private**, which only GMs see. `/gm private invite player:@someone` lets one player in for a private word.
- 🎓 **Tutorials**: a 10-minute practice adventure for new players, and a hands-on tour for GMs.
- ♿ **Plain-text mode** for screen readers: results in plain words, without emoji or symbols.

## Set it up (step by step)

**How it works:** the bot is a small program that runs **on your computer**. While it's running, it's online in Discord; close it and it goes offline. So the person hosting (usually the GM) starts it before each game. It's free, and you don't need to rent a server.

You'll need:
- a **Windows, Mac or Linux** computer
- a **Discord server** where you're the owner or have "Manage Server"
- about **20 minutes**, once

### The easy way (Windows)

1. [Download **Savage-Dice.zip**](https://github.com/EY4O/savage-dice/releases/latest/download/Savage-Dice.zip) and unzip it somewhere you'll find again, such as your Documents folder.
2. Double-click **`Install Savage Dice.cmd`**. It installs Node.js if you don't have it (it asks first), gets what the bot needs, and opens a setup page in your browser.
3. Follow the four steps on that page: make your bot in Discord, paste its token, add it to your server, and press **Start**. The page checks your token with Discord and saves it on your computer, so you never edit a file by hand.

After that, open **Savage Dice Manager** (on your desktop, if you made shortcuts) whenever you play. On a Mac or Linux, run `npm install` and then `npm run setup` in the folder for the same setup page.

Prefer to do it by hand? The steps below are the same thing, one at a time.

### 1. Install Node.js

Node.js is the free program that runs the bot.

1. Go to <https://nodejs.org> and download the **LTS** version (version 22.13 or newer).
2. Run the installer and click through it with the default options.

### 2. Download Savage Dice

[Download **Savage-Dice.zip**](https://github.com/EY4O/savage-dice/releases/latest/download/Savage-Dice.zip) (always the newest version) and unzip it somewhere you'll find it again, such as your Documents folder.

*(If you use git: `git clone` this repository instead.)*

**Updating later:** download the newest zip and unzip it over your old folder. Your token (`.env`) and campaigns (`data/`) aren't in the zip, so they stay as they are.

### 3. Create your bot in Discord

Each group creates its own copy of the bot. It's free.

1. Go to the [Discord Developer Portal](https://discord.com/developers/applications) and sign in.
2. Click **New Application**, give it a name (for example "Savage Dice"), and accept.
3. On the **General Information** page, copy the **Application ID** and keep it for step 5.
4. Open the **Bot** tab and click **Reset Token**, then **Copy**. Keep it for step 5.

> 🔑 **The token is your bot's password.** Anyone who has it can control your bot. Never post it in Discord, a screenshot or GitHub. If it ever leaks, click **Reset Token** again and use the new one.

You don't need to turn on any of the "Privileged Gateway Intents" switches.

### 4. Invite the bot to your server

Copy this link, replace `YOUR_APP_ID` with the Application ID from step 3, and open it in your browser:

```
https://discord.com/oauth2/authorize?client_id=YOUR_APP_ID&scope=bot+applications.commands&permissions=271674384
```

Pick your server and click **Authorize**. This gives the bot only what it needs: reading and sending messages, pinning, and making channels and roles (for the GM screen and character rooms).

### 5. Tell the bot who it is (the `.env` file)

1. In the Savage Dice folder, find the file **`.env.example`**. Make a copy of it and name the copy **`.env`** (just ".env", nothing before the dot).
   - *Windows:* if you can't see file extensions, in File Explorer choose **View → Show → File name extensions** first.
2. Open `.env` with Notepad (or any text editor) and fill in the three lines after the `=` signs:
   - `DISCORD_TOKEN=` the token from step 3
   - `CLIENT_ID=` the Application ID from step 3
   - `GUILD_ID=` your server's ID. To get it, open Discord → **User Settings → Advanced** → turn on **Developer Mode**. Then right-click your server's icon → **Copy Server ID**.
3. Save the file.

### 6. Start the bot

- **Windows:** double-click **`Start Savage Dice.cmd`**. The first time, it installs what it needs, which takes a minute. When the window says **"Logged in as …"**, the bot is online. **Keep that window open while you play**, and close it to turn the bot off. Want desktop shortcuts (for this and for the manager below)? Right-click `scripts/make-desktop-shortcut.ps1` → **Run with PowerShell**.
- **Mac or Linux:** open a Terminal in the Savage Dice folder and run these three commands, one at a time:

  ```
  npm install
  npm run deploy
  npm start
  ```

  Keep the Terminal open while you play. Next time, just run `npm start` (or `npm run deploy` first if you've updated the bot).

Your computer has to stay awake during the game, or the bot goes offline.

**Rather use buttons?** Double-click **`Savage Dice Manager.cmd`** (or run `npm run manager`). It opens a page in your browser with **Start**, **Stop** and **Restart** buttons, shows what the bot is saying, and can restart the bot by itself if it crashes. Tick "Start the bot when this manager opens" and the manager is all you need to open. Keep its small window open (minimizing it is fine); closing it stops the bot. The page only works on your own computer, and it never shows your token.

### 7. Your server sets itself up

The first time the bot runs, it gets your server ready:

- a **GM** role (or uses yours if it's called GM, DM, Game Master, Dungeon Master or Narrator), given to the server owner
- a **Players** role (or yours, if it's called Players, Player, Party or PCs)
- a **Savage Worlds** category with `#how-to-play` (a welcome post) and `#the-table` (where you play)
- a **DM Screen** category only GMs can see: `#dm-screen` for secret rolls and `#character-sheets` with everyone's sheet
- a **Character Rooms** category, where each hero gets a private room

**Then give your players the Players role** (and co-GMs the GM role): right-click a member → **Roles**.

The bot posts a short report in `#dm-screen`. If it couldn't do something, that's usually because **its role is too low in the list**. Go to **Server Settings → Roles**, drag the bot's role **above** the GM and Players roles, then type `/dm setup-server` to try again. It only adds what's missing.

> Server admins and the owner can always see every channel. That's how Discord works, and no bot can change it. To see what players see, ask a friend, or use a second account that has only the Players role.

Your data (characters, campaigns, NPCs) is saved in **`data/bot.db`**.

**Backups happen by themselves.** While the bot runs, it saves a copy in **`data/backups`** once a day and keeps the last 14. A GM can make one any time with `/gm backup`. To go back to a backup:
1. Stop the bot.
2. Copy the backup you want (for example `bot-2026-12-20_1930.db`) into `data/`, replacing `bot.db`, and rename it to `bot.db`.
3. Start the bot.

For extra safety, now and then copy the `data/backups` folder somewhere else too, such as a USB stick or cloud storage. A backup on the same computer won't help if that computer breaks.

## Your first game

1. **GM:** type `/gm tutorial start` in `#dm-screen`. This 15-minute hands-on tour has you try every GM tool on practice characters, then tidies up after itself. Pick *Experienced GM* to skip the rules explanations.
2. **Everyone:** type `/help` for a guide with buttons, then `/tutorial start` in `#the-table` to play **"The Goblin Bridge"** together. It's a 10-minute practice adventure with ready-made heroes, where each step says exactly what to type.
3. **Make your characters** with `/sheet create`, then `/sheet view` to see them with roll buttons.
4. **GM:** set the next game with `/gm schedule set` and start each session with `/gm session start`.

## Commands

Type `/` in Discord to see them all, with a short description of each option.

### For players

| Command | What it does |
|---|---|
| `/help` | A guide with buttons: getting started, dice, player commands, GM commands, skills. Only you see it. |
| `/tutorial start` | The 10-minute practice adventure. Everyone clicks a hero; the bot plays the goblins. `/tutorial end` tidies up. |
| `/roll dice:2d6+1` | Roll any dice; all of them ace. Add `wild:True` for a Trait roll with the Wild Die. |
| `/sheet create`, `view`, `list`, `use`, `set`, `skill`, `weapon-add`, `weapon-remove`, `delete` | Make and manage characters. `view` on your own sheet adds **roll buttons** for every skill, weapon and saved roll. |
| `/sheet background` | Write your hero's backstory. It appears in their private room. |
| `/trait trait:Fighting` | Roll a skill or attribute from your sheet, with all the modifiers (unskilled, Wounds, Fatigue) applied. |
| `/attack weapon:Long sword foe:Goblin` | Attack: the bot rolls to hit, then damage, and applies it to the foe. Use `tn:` instead of `foe:` to set the number to beat yourself. |
| `/damage formula:Str+d6` | Roll damage. `raise:True` adds the extra d6. |
| `/saved save` · `/r roll:sword` | Save a roll you make a lot, then fire it with `/r`. |
| `/status damage`, `soak`, `recover`, `set`, `show` | Take a hit, spend a Benny to soak Wounds, recover from Shaken. |
| `/benny show`, `spend` | Your Bennies. |
| `/condition add`, `remove`, `recover`, `break-free`, `show`, `rules` | Distracted, Vulnerable, Stunned, Entangled, Bound, Prone. |
| `/advance edge`, `skills`, `attribute`, `hindrance`, `log`, `undo` | Spend an Advance. It warns you if something doesn't fit your Rank. |
| `/gear add item:Rope qty:2 cost:10`, `remove`, `list` | What your hero carries. `cost:` takes the money off when you buy something; `sold_for:` adds it back when you sell. Old gear written on the sheet turns into a list the first time you use `/gear`. |
| `/gear money change:-20 reason:Ferry` | Spend or gain money, or `set:500` (heroes usually start with $500). Shown on your sheet. |
| `/task roll trait:Repair` | Help with a Dramatic Task. |
| `/init show` | Who goes when in the current fight. |
| `/session note text:…` | Note something that happened; it goes in the session recap. |
| `/schedule show` | When the next game is, in your own time zone. |
| `/campaign info`, `history` | The current campaign and past ones. |
| `/skill`, `/edge`, `/power` | Plain-words cards for every skill, Edge and power. `/skill skill:sneak` finds Stealth. |
| `/accessibility plain_text:True` | Plain-text results for screen readers. |
| `/feedback text:… kind:Bug` | Report a bug, or share an idea or question. The GMs see it in `#dm-screen`. |

### For GMs

A **GM** is anyone with the GM role, or with **Manage Server**. GM results show in `#dm-screen`; anywhere else, only you see them. Add `reveal:True` to show the table a short summary.

GM-only commands live under **`/gm`** (plus `/dm` and `/npc`). All three are hidden from players, so their command list only shows what they can use. For example, players see `/init show`, while GMs also have `/gm init start`.

| Command | What it does |
|---|---|
| `/gm tutorial start` | Your private, hands-on tour of every GM tool. `/gm tutorial end` stops it and tidies up. |
| `/dm trait trait:Notice` · `/dm roll dice:2d6` | Secret rolls, for the whole party or one `target`. |
| `/npc import` | Paste a stat block; the bot reads attributes, skills, Parry, Toughness, weapons and Edges. Put ★ before the name for a Wild Card. |
| `/npc attack npc:Orc attack:Axe target:Red apply:True` | Roll an NPC's attack against a hero's Parry, then damage against their Toughness, and write the result on their sheet. |
| `/npc generate kind:Bandit count:4` | Instant NPCs when the players go somewhere you didn't plan: bandits, guards, cultists, townsfolk, merchants, a captain (a Wild Card) or wolves. Each one is a little different, and people get a name, a quirk and something they want. Groups are numbered ("Bandit 1", "Bandit 2"…). |
| `/npc trait`, `damage`, `copy`, `view`, `list`, `set`, `skill`, `add-attack`, `reset`, `delete` | Run your NPCs. `copy` makes "Orc 2", "Orc 3"… from one stat block. |
| `/gm init start`, `add`, `deal`, `next`, `remove`, `end` | Run a fight with the Action Deck. Jokers give everyone a Benny. After `start`, buttons do the rest: add NPCs from a menu, deal, next turn (the GM or the player whose turn it is), recover, soak, and each NPC's attacks. |
| `/gm task start`, `next`, `tokens`, `end` | Dramatic Tasks: tokens to earn before the rounds run out. |
| `/gm benny give`, `gm`, `reset` | Hand out Bennies; `reset` at the start of a session. |
| `/gear add item:Ruby player:@someone` | Hand out loot (or take money with `/gear money`). |
| `/condition add npc:…` | Put a condition on an NPC or a hero. |
| `/gm session start`, `end` | Track sessions; `end` posts a recap with everyone's notes. |
| `/gm schedule set date:friday time:7:30pm timezone:Europe/London repeat:Every week` | Set the next game, with reminder pings. Dates: `friday`, `tomorrow`, `Dec 20`, `20 December` or `2026-12-20`. `/gm schedule cancel` |
| `/prep prompt idea:"…" sessions:4 players:3` · `/prep import file:` · `/prep show scene:` | GM only. Get the prompt for Claude or ChatGPT, load the campaign file it writes (checked first: nothing changes if it has mistakes), and read the plan scene by scene. Importing again replaces the scenes; NPCs with the same name are kept unless `replace:True`. |
| `/gm private invite player:@someone` · `/gm private end` | Let one player into the GM-only **🔒 GM Private** voice channel (they get a direct message with the link), and shut it again. |
| `/gm campaign new`, `restore` | Start a new adventure. Old heroes are saved, not deleted, and can be brought back. |
| `/dm rooms` | Turn character rooms on or off. `clean_up:True` deletes rooms of retired heroes. |
| `/dm setup-server` | Run the server setup again (only adds what's missing). |
| `/dm setup`, `gm-role`, `refresh-sheets` | Fix up the DM Screen. |
| `/accessibility plain_text:True everyone:True` | Plain-text results for the whole server. |
| `/gm feedback` | The latest bug reports and ideas players sent with `/feedback`. |
| `/gm backup` | Save a copy of the bot's database right now. It also does this by itself once a day. |

**Want to hide more commands from players?** Go to **Server Settings → Integrations → (your bot)**. There you can choose who sees each command.

### How the bot applies the rules

- **Trait rolls:** your die and the d6 Wild Die both ace; the higher one counts. Reaching the target number (usually 4) is a success; every 4 over it is a raise. Both dice showing 1 is a critical failure.
- **Unskilled:** d4 − 2. Each **Wound** or level of **Fatigue** is −1 (Wounds max −3).
- **Parry** = 2 + half your Fighting die. **Toughness** = 2 + half your Vigor die + armor.
- **Damage** equal to Toughness makes you Shaken; every 4 more is a Wound. Shaken again turns into a Wound.

## Something's not working?

| Problem | Try this |
|---|---|
| No `/` commands show up | Make sure the bot is running. Check `GUILD_ID` in `.env` is your server's ID. Restart the bot, then restart Discord (Ctrl+R). |
| The bot is "offline" | The launcher window (or Terminal) has to stay open, and the computer has to stay awake. The manager page shows what the bot last said. |
| The manager says "Running in another window" | The bot was started some other way. Press **Stop** on the manager page, then **Start**, so the manager can show its messages. |
| "Missing Permissions" or "Missing Access" in the report | Server Settings → Roles: drag the bot's role above GM and Players, then `/dm setup-server`. |
| A player can see `#dm-screen` | They probably have the GM role, or an admin role. Players should have only the Players role. |
| `@Players` reminders don't ping | Server Settings → Roles → Players → turn on "Allow anyone to @mention this role", or move the bot's role above it and run `/dm setup-server`. |
| "Node.js isn't installed" | Install it from <https://nodejs.org> (step 1), then close and reopen the launcher. |
| "An invalid token was provided" | The token in `.env` is wrong or was reset. Copy a fresh one from the Bot tab. |

---

## For developers

Built with [discord.js](https://discord.js.org) v14 and Node's built-in SQLite (`node:sqlite`), so there's nothing native to compile. ES modules, no build step. Only the **Guilds** intent is used.

```
npm install
npm run deploy    # register slash commands with your server (GUILD_ID), instantly
npm start         # run the bot
npm run manager   # control panel at http://127.0.0.1:4747 (MANAGER_PORT to change it)
npm run setup     # the same, opened on the setup wizard
npm run package   # dist/Savage-Dice.zip from the last commit, to hand to a new host (never includes .env or data/)
npm test          # node --test
```

Each time the bot starts, it brings its commands up to date in every server it's in (set `REFRESH_COMMANDS=false` to skip that; `npm run deploy` does it for your `GUILD_ID` server by hand). When the bot joins a new server, it registers its commands there and runs the setup by itself; to turn that off, set `AUTO_SETUP=false` in `.env`. Other optional settings in `.env`:

- `DB_PATH`: where the database goes (backups go in a `backups` folder next to it).
- `BACKUP_KEEP`: how many daily backups to keep (default 14). `BACKUPS=false` turns them off.
- `FEEDBACK_CHANNEL_ID`: a channel ID where you, the person running the bot, get every `/feedback` from every server.

**Never commit `.env` or `data/`**; `.gitignore` already excludes them.

```
src/
  index.js              entry point: routes commands, buttons, menus and pop-up boxes
  deploy-commands.js    registers slash commands
  dice.js               aces, the Wild Die, raises
  swade.js              attributes, skills, Parry/Toughness, damage and Wounds
  deck.js               the Action Deck
  actions.js            trait rolls, attacks, soak (shared by player and GM commands)
  statblock.js          stat block parser for /npc import
  db.js                 SQLite storage and migrations
  sheetEmbed.js         sheet and NPC cards
  sheetsChannel.js      DM Screen and #character-sheets
  rooms.js              private character rooms
  backup.js             daily database backups
  npcGenerator.js       /npc generate: archetypes, names, quirks
  serverSetup.js        roles and channels when the bot joins a server
  rollPanel.js          roll buttons under /sheet view
  combatButtons.js      fight and Dramatic Task buttons (next turn, deal, recover, soak, NPC actions)
  conditions.js         Distracted, Vulnerable, Stunned… and when they wear off
  turns.js              /gm init next
  dramatic.js           Dramatic Tasks
  schedule.js           /schedule: dates, time zones, reminders
  scheduleChannel.js    the read-only #📅-next-game channel and its live card
  voice.js              Table Voice and GM Private voice channels, /gm private
  campaignPack.js       reads and checks campaign files (format "savage-dice-campaign", version 1)
  campaignPrompt.js     the prompt for Claude or ChatGPT, with a small example file
  prep.js               /prep: prompt, import, show
  heroBuilder.js        "Make my hero": the step-by-step builder behind a button in #how-to-play
  plainText.js          plain-text versions of messages for screen readers
  skillinfo.js          /skill reference (our own summaries, not rulebook text)
  edgeinfo.js           /edge reference (ditto)
  powerinfo.js          /power reference (ditto)
  tutorialContent.js    /tutorial: "The Goblin Bridge"
  gmTutorial.js         /gm tutorial start, with its steps in gmTutorialContent.js
  pidFile.js            data/bot.pid, so the manager can tell when the bot is already running
  commands/             one file per slash command (commands/gm.js gathers the GM-only parts)
manager/                the Savage Dice Manager: a local page that starts, stops and watches the bot,
                        and the setup wizard (setup.js checks the token with Discord and writes .env)
scripts/                launcher shortcut and server-inspection helpers (they never print the token)
test/                   tests, using fake Discord objects
```

Contributions are welcome. Please keep player-facing text short and in plain words, and don't copy rulebook text.

## License

The code is [MIT](LICENSE): free to use, change and share, as long as the copyright notice stays with it. That covers Savage Dice itself, not Savage Worlds, which belongs to Pinnacle Entertainment Group (see the note at the top).
