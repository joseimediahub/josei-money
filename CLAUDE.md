# JOsei Money — notes for Claude Code

Owner: George Kwame Nyarko Osei, JOsei Media Hub (photo/video studio), Bolgatanga, Ghana.
Currency is Ghana cedis, written `GH₵`. He uses an iPhone 17 Pro Max, an iPad and a Windows PC.
He's not a developer, so explain steps in plain language and run commands for him when asked.

## What it is
An installable web app (PWA), built with Vite and vanilla JS with no framework. It is modelled on the "Tiles" money app
(dark UI, coloured tiles sized by amount, budgets that fill up, quick logging, AI questions).

## Layout
- `src/main.js`: all UI. Screens are `home`, `money` (day/month), `budget` (limits), and ledger sections
  (`cashIn`, `toPay`, `equip`, `hold`, `setup`, `projects`, `pending`). Rendering is template strings into `#main`.
  Values from data must go through `esc()`. Sheets (bottom dialogs) use `open()` / `close()`.
  Every state change goes through `change(fn, msg)`, which saves and supports Undo.
- `src/parse.js`: categories, keyword rules, `parseQuick` ("50 fuel momo") and `parseAlerts` (MoMo / Access Bank SMS).
  Pure functions, tested in `tests/parse.test.js`. Add a test for every new alert format.
- `src/store.js`: saves to localStorage first, then syncs the whole state as one JSON row in Supabase `ledgers`
  (last write wins, compared by `updated_at`). It also handles the SMS `inbox`, Shortcut keys and the `ask` function.
- `supabase/schema.sql`: tables with row-level security. `supabase/functions/inbox` takes POSTs from iPhone Shortcuts
  (header `x-inbox-key`; only its SHA-256 hash is stored). `supabase/functions/ask` calls the Claude API with
  `ANTHROPIC_API_KEY` (model in `ANTHROPIC_MODEL`, default `claude-sonnet-5-5`). It checks the caller's login itself
  (`auth.getUser`), because the gateway's JWT check also accepts the public anon key; `ASK_EMAILS` can limit it further.
- `public/sw.js`: offline cache. Bump `VERSION` when changing the caching rules.
- `seed/josei-november-2026.json`: his November workbook. PRIVATE: git-ignored and never built into the online app.
  It loads only under `npm run dev` on a device with no data; sign in there and it syncs to Supabase.

## Data model (state `st`)
`month, goal, budgets{cat:amt}, limits{day,month,strict}, accts{MoMo|Access Bank|Cash:{bal,at}}, seen[] (alert hashes),
spend[] {id,amt,acct,cat,note,date,over?,reason?}, inc[] {id,amt,acct,src,note,date}`, plus the ledger arrays.
`norm()` in main.js cleans anything loaded. Keep new fields backward compatible there.

## Rules
- Never store account numbers or full raw SMS text in the state. `parseAlerts` strips 6+ digit and masked numbers.
- Net balance = Cash in − (To pay remaining + Equipment + New setup + Big projects). Daily spending is tracked
  against budgets and limits, not subtracted from net balance (that would count debts twice).
- Strict mode cannot block real payments. Say so honestly.

## Commands
`npm run dev` · `npm test` · `npm run build` · deploy happens through GitHub Actions on push to `main`.
Supabase: `npx supabase functions deploy inbox --no-verify-jwt`, `npx supabase functions deploy ask`,
`npx supabase secrets set ANTHROPIC_API_KEY=...`.

## Setup checklist (README has the details)
1. GitHub repo + Pages (Source: GitHub Actions)
2. Supabase project → run schema.sql → Site URL → sign-in is email + password (`signIn`/`signUp` in store.js); after the owner's account exists, turn off new sign-ups → paste URL/anon key in app Settings
3. Install to home screen (Safari → Share → Add to Home Screen)
4. Deploy `inbox`, make Shortcut key, set up the Shortcuts (docs/iphone-shortcuts.md)
5. Optional: `ANTHROPIC_API_KEY` secret + deploy `ask`
