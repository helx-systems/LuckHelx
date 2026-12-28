<div align="center">
  <img src="public/icon.svg" width="96" height="96" alt="LuckHelx Logo" />
  <h1>LuckHelx</h1>
  <p><strong>English</strong> · <a href="README.es.md">Español</a></p>
</div>

LuckHelx turns your daily tasks into experience points (XP). You rate how hard each task is, or let an LLM (DeepSeek) do it, and you spend the XP you earn in a personal shop, on CS2 cases with real drop odds, on trade-up contracts, or in 1v1 case battles against bots.

It is a local desktop app packaged with Electron. There are no accounts and no cloud backend: everything lives in one SQLite file on your machine.

## Tech stack

* Next.js 14 (App Router, TypeScript) for the UI and the API routes.
* Electron to ship the app as a desktop binary.
* better-sqlite3 as the local on-disk database (one file, one user).
* DeepSeek API (optional), with your own key, to estimate the XP of each task.
* Web Audio API to play the recorded clicks, fanfares and case reel sounds.
* Vitest for unit and domain tests.

## Getting started

1. Install dependencies:
   ```bash
   npm install
   ```

2. Run the desktop app in development:
   ```bash
   npm run electron:dev
   ```
   This opens an Electron window backed by the local Next.js server. In development the database lives in `.local/data.db`; the installed app uses `%APPDATA%/luckhelx/data.db`.

3. Add your DeepSeek key (optional):
   Open Settings in the app and paste your API key. It is stored in the local SQLite file. `GET /api/settings` only reports whether a key exists and never returns it.

4. Run it as a web app only:
   To try it in the browser without Electron:
   ```bash
   npm run dev
   ```
   In this mode the database lives in `.local/data.db`.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Next.js development server (web) |
| `npm run electron:dev` | Desktop app in development |
| `npm run build` | Next.js production build |
| `npm run electron:build` | Builds the Windows installer |
| `npm test` | Runs the Vitest suite |
| `node csgo/build-cases.js` | Needs `csgo/public/api/en/crates.json` from [ByMykel/CSGO-API](https://github.com/ByMykel/CSGO-API) (that single file is enough). Rebuilds `csgo/cs2-cases-preset.json` and fetches Steam prices. `--offline` uses only the cached quotes in `csgo/case-prices.json`; `--skinport` quotes from Skinport the cases Steam does not price |
| `node csgo/seed-to-db.js` | Seeds cases, skins and their links into SQLite with an idempotent UPSERT |

## How it works

1. The dashboard opens straight away, with no login screen.
2. Each new task gets its XP from the difficulty or amount you pick, or from DeepSeek if you added a key. With DeepSeek, identical descriptions hit a local cache, so the API is not called twice for the same text.
3. When you mark a task as done, SQLite updates the XP balance atomically.
4. In the catalog you define rewards you buy directly and chests that open at random.
5. The installer ships a catalog of 477 real CS2 cases, imported on first open into a database that has none. Each case only drops the skins it contains in the actual game.
6. The economy follows the CS2 market: 1 USD equals 1.00 XP (stored as 100 integer units). Official keys cost 2.49 XP. Case prices start from the Steam Market, or Skinport when Steam has none, and are raised when needed so that opening a case returns on average at most 90% of what it costs with its key.
7. Odds are set per rarity tier, not per item. The app first rolls the tier, then picks a random item inside it. The top tier, which holds knives and gloves, has a 1.5% chance.
8. You can keep the skins you unbox in your inventory, sell them at 100% of their market price, combine them in trade-up contracts (10 items of one grade for one of the next grade), or bet them in 1v1 case battles against simulated bots.
9. If Steam has no price for a skin, the app assigns a fixed value by rarity, from $0.50 for common items to $120.00 for knives and gloves, so a sale never gets blocked.
10. The app computes a CS2 Premier Rating (from 1,000 to 35,000+ points) from how consistently you complete habits over a rolling week, your active streak multiplier and daily missions. After more than two days without activity, the rating drops gradually.

## Case opening sound

Sounds are mixed from CC0 recordings (`public/sfx`, authors in `public/sfx/CREDITS.md`) and played with the Web Audio API. The reel plays one tick per cell that passes the marker: the app solves the spin curve ahead of time and schedules the ticks on the audio clock, so they stay in sync even when the browser drops frames. The spin length is set in Settings.

Press Escape or click during the spin to skip the animation. The server decides the drop as soon as the spin starts, so skipping does not change the result. If your system has `prefers-reduced-motion` enabled, the animation is skipped entirely (0 ms).

## Visual design

The interface borrows from a bookkeeping ledger: tasks are journal entries, XP is an auditable currency and rewards are stamped receipts. It uses warm ink, moss green and brass tones, with the whole interface set in Barlow.

The CS2 cases section is the one deliberate exception: it uses the game's dark background and real rarity colors to match the original opening experience.

## Security and data integrity

* One local user: there are no sessions and no other people's data to protect. The database is a local file.
* The DeepSeek key stays in the local SQLite file, and no endpoint returns it.
* Every balance change, chest redemption, trade-up contract and case battle runs inside an atomic `db.transaction()`, with a non-negative balance check enforced in SQL.
* Rows in `redemptions`, `item_sales` and `case_battles` are immutable. History is never rewritten.
