# JOsei Money

Money app for George Osei / JOsei Media Hub, styled like the "Tiles" app.

- **Home:** net balance and goal bar, today's spending against your daily limit, MoMo / Access Bank / Cash balances, and tiles for money coming in and going out.
- **Money:** income and spending by **day** or **month**, a daily chart with your limit drawn on it, a day-by-day table, and spending by category.
- **Limits:** daily limit, monthly limit, budgets for each category, and **Strict mode**, which stops you logging past a limit unless you give a reason.
- **Alerts (bell):** overspending, underspending, close to a limit, over budget, and spending more than you receive.
- **Ledger:** your November workbook: Cash in, To pay, Equipment, On hold, New setup, Big projects, Pending jobs.
- **Logging:** type "50 fuel momo yesterday", paste a MoMo / Access Bank SMS, or let your iPhone send alerts in automatically.
- **Ask:** questions about your money, and budget suggestions, answered by Claude.

It runs on **iPhone, iPad and PC** as an installable web app and works offline.

---

## Setup, step by step

You can do these yourself, or open this folder in **Claude Code** and say:
*"Help me finish the setup in README.md."* Claude Code will run the commands for you.

### Step 1 — Put the app online (free, GitHub Pages)
1. Create a free account at github.com.
2. Create a new **private** or public repository called `josei-money`, and upload this folder. In Claude Code you can just say *"push this to a new GitHub repo called josei-money"*.
3. In the repository, go to **Settings → Pages → Source** and choose **GitHub Actions**.
4. Wait about 2 minutes. Your app is at `https://<your-github-name>.github.io/josei-money/`.

> Without the next steps the app already works, but your data stays on each device separately.

### Step 2 — Sync between iPhone, iPad and PC (free, Supabase)
1. Create a free account at supabase.com, then **New project** (choose a region close to Ghana, such as Europe (London) or South Africa).
2. Open **SQL Editor → New query**, paste everything in `supabase/schema.sql`, and press **Run**.
3. (Nothing to change in the email templates: sign-in uses your email and a password.)
4. Go to **Authentication → URL Configuration** and set **Site URL** to your app address from Step 1.
5. Go to **Project Settings → API** and copy the **Project URL** and the **anon public** key.
6. In the app, tap the **gear (Settings)**, paste both, tap **Connect**. Type your email and a password (8+ characters) and tap **Create account**.
   Open the email from Supabase and tap its link once, then come back to the app and tap **Sign in**.
   Then, in Supabase, go to **Authentication → Sign In / Providers** and turn off **Allow new users to sign up**, so nobody else can make an account.
7. Sign in on your iPad and PC with the **same email and password**. They will now show the same figures.

*Optional:* in GitHub **Settings → Secrets and variables → Actions → Variables**, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` so you never need to paste them again.

### Step 3 — Install it like an app
- **iPhone / iPad:** open your app address in **Safari** → **Share** → **Add to Home Screen**.
- **PC:** open it in **Chrome or Edge** → the **Install** icon in the address bar.

### Step 4 — Auto-log MoMo and Access Bank alerts on iPhone
First deploy the inbox function (in Claude Code, or a terminal in this folder):
```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>      # the xxxx in https://xxxx.supabase.co
npx supabase functions deploy inbox --no-verify-jwt
```
Then in the app: **Settings → Make Shortcut key**, and follow **[docs/iphone-shortcuts.md](docs/iphone-shortcuts.md)**.

### Step 5 — Turn on "Ask" (optional, uses your Claude API key)
1. Get an API key at console.anthropic.com (pay-as-you-go; each question costs a fraction of a US cent).
2. Run:
```bash
npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
npx supabase functions deploy ask
```
The key stays on Supabase and never goes onto your phone. The **Ask** button appears once you're signed in.

---

## For development
```bash
npm install
npm run dev      # local app at http://localhost:5173
npm test         # checks the MoMo / Access Bank alert reader
npm run build    # production build in dist/
```
Project notes for Claude Code are in `CLAUDE.md`.

## Things to know
- An iPhone app can't read your SMS directly; that's an Apple rule. The Shortcuts automation in Step 4 is how alerts get in.
- Strict mode can't block a real MoMo or bank payment. It stops you logging past your limit and asks why. For a real block, use any limit setting your MoMo or Access Bank app offers.
- If an alert isn't read correctly, copy it (remove the account number and name), add it to `tests/parse.test.js`, and ask Claude Code to fix the reader.
