# Playtest notes

What we found while trying the bot in Discord, and what was done about it. Newest first.

## 2026-12-13: first live playtest (GM tutorial, new test server)

**Worked as expected**
- Inviting the bot set up a fresh server by itself: 8 steps, no problems (roles, Savage Worlds channels, DM Screen).
- `/gm tutorial start` opened the welcome step in `#dm-screen`.
- `/dm roll` stayed hidden from players.
- `/npc generate kind:Bandit count:3` made Bandit 1–3, each with stats, gear, a name, a quirk and a want.
- `/npc import` read the Practice Ogre stat block; `/npc copy` made Practice Bandit 2.
- `/gm init start`, `add` and `deal` dealt cards in the right order (Ace of hearts first).

**Gaps found, and fixes** (fixed in the code, live after the next restart)
- Step 2 didn't mention `/npc generate`. **Fixed:** added, with a "Practice" name so it's tidied up.
- Step 3 didn't explain the `label` and `edges` options of `/gm init add`. **Fixed.**
- Step 3 told you to add the Practice Hero by hand, but `party:True` (the default) already adds it, so it could end up in the fight twice. **Fixed:** the step now uses the default and says the hero joins automatically.
- Step 3 didn't say what the GM actually *does* when an NPC's card comes up. **Fixed:** new "Whose turn is it?" section (a hero's turn: ask, they roll, you describe; an NPC's turn: decide, say it, roll, `/gm init next`), plus a tip for new GMs on playing NPCs in character.
- Typing `/gm init next` after every turn is slow, and new GMs have to remember it. **Fixed with buttons** (both tutorials, `/help` and the README now mention them):
  - **Encounter started**: a menu to add several NPCs at once, and **Deal the first round**.
  - Every turn: **Next turn** (the GM, or the player whose turn it is).
  - End of a round: **Deal next round** and **End the fight** (GM).
  - Shaken or Stunned at the start of a turn: **Recover** (one roll per turn) and **Spend a Benny to recover**.
  - A hero takes Wounds: **Soak with a Benny** (that hero's player or the GM).
  - An NPC's turn: **(NPC)'s actions** opens a private panel for the GM: attack a hero (the hit is applied to their sheet), roll a skill, or Next turn.
  - `/attack` on your own turn comes with a Next turn button.
  - A hero's turn: **(hero)'s actions** opens a private panel for that player: attack a foe with a weapon (the foe's numbers stay hidden), roll a skill, or Next turn. Asked for during the second run-through, to match the GM's NPC panel.
  - **"Are you sure?"** In the second run-through, Next turn was pressed by mistake on the hero's turn and the turn was lost. Now, if a hero hasn't attacked, rolled or recovered yet, Next turn privately asks "End it anyway?" (Yes, end the turn / No, go back). NPC turns don't ask.
- After many fight turns, the GM had to scroll a long way up to find the tutorial step and press Next. **Fixed:** during the GM tutorial, the end of each round and the end of the fight show the GM a small prompt right there: **Next tutorial step** / **Show this step again** (only the GM sees it, outside #dm-screen). The same prompt now shows after each Dramatic Task round, when the task is won or lost, and when it's ended (found on step 6).
- The step footer said "Step 4 of 10" under the title "Step 3: Start a fight" (the welcome counted as step 1). **Fixed:** the footer now says "Welcome", then "Step 3 of 9", matching the titles.
  - Dramatic Tasks: **Roll for the task** (opens your own skill menu) and **Next round** (GM, when no fight is running).
  - Old buttons can't skip a turn: each one knows which round and turn it was made for.

- `/gm schedule set`: it wasn't clear how to write the date, and `Dec 20` wasn't understood. **Fixed:** written months now work either way round (`Dec 20`, `December 20th`, `20 Dec`, `20th of December`, with or without a year; without one, the next time that day comes round). `12/20` is still refused on purpose: the US and UK read it differently.
- The time zone menu showed only African zones (the first 25 of hundreds, A to Z). **Fixed:** with nothing typed it shows common zones from around the world with everyday names and the local time now ("US Eastern: New York, Miami, Toronto · 3:15 pm now"); typing "eastern", "uk", "sydney" or any city works; the saved zone comes first.
- The `remind` box wanted a number of minutes. **Fixed:** it's a menu now (15 minutes … a week before, or no early ping).
- Asked for: a read-only channel near the top that shows the schedule. **Added:** `#next-game`, made the first time a game is set (same people can see it as the table, only the bot posts). Asked next: put it at the very top of the server. **Done:** it's outside any category now, first in the list; the one made earlier was moved up on restart. Then: a 📅 in front of the name (`📅-next-game`), also applied on restart.
- Asked for: voice channels, one for the party and a private one where the GM can pull a player aside. **Added:** 🎲 Table Voice (Players and GMs) and 🔒 GM Private (GMs only) in the Savage Worlds category, made by setup and on restart. `/gm private invite player:@x` lets that player in and DMs them the link; `/gm private end` (or the button) takes it away. The bot can't drag people between voice channels (it doesn't have Move Members), so the player clicks the link themselves.
  - In the first server the bot's role lacks Connect and Speak, so it can't make them there yet ("my role needs Connect, Speak"). The invite link now asks for both, for new servers. **Open:** tick them on the Savage Dice role there, then restart the bot or run `/dm setup-server`. One card, kept up to date: the next game, the next three dates if it repeats, and "No game scheduled" after a cancel or a one-off game.
- Asked for: buttons under the #how-to-play instructions that walk a player through making their sheet. **Added:** a "🧙 Make my hero" card (with "📜 Show my hero"). Name and concept in a pop-up, then attributes (5 raises), skills (12 points, costs worked out, including 2 a step past the attribute), gear (common weapons, armor +0 to +4, other gear typed in, $500 to start), then the finished sheet with roll menus. Saved as they go; only the player sees the steps. Edges and Hindrances are left to the GM and `/sheet set`.
- Asked for: importing a campaign prepared with Claude or ChatGPT (NPCs, gear, etc.). **Added (first version):** `/prep prompt` (a prompt file with the GM's idea in it), `/prep import` (checks the JSON, then makes the NPCs with stats and saves the scenes), `/prep show` (scenes with GM notes, who's there with Parry/Toughness/attacks, loot; ◀ ▶ buttons). Its own GM-only command, because /gm is near Discord's size limit. **To try:** run the prompt through a real AI and import the result.
- Changed command hints didn't reach the second server, because commands were only sent on joining. **Fixed:** the bot updates its commands in every server each time it starts.

**Still to look at**
- `/npc generate` NPCs without "Practice" in the name aren't tidied up by the tutorial (by design, but worth a note in the step).
- ~~Could `/gm init add` take several NPCs at once?~~ Done: the menu under "Encounter started" takes several.
- The rest of the GM tutorial (steps 4–9) is still to be played through, now with the buttons.
