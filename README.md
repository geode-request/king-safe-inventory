# KING SAFE — Inventory Management System

React + Vite + TypeScript + Tailwind frontend (GitHub Pages) with Supabase (Auth, PostgreSQL, Row Level Security, Edge Functions) as the backend.

```
src/                 React app (pages, components, contexts, hooks, lib)
supabase/migrations/ 001_schema.sql  (tables, RLS, functions, triggers)
                     002_assign_super_admin.sql (one-time Super Admin setup)
supabase/functions/  admin-users (Edge Function: create/manage accounts)
.github/workflows/   deploy.yml (GitHub Pages)
```

## How security works

| Concern | Enforcement |
|---|---|
| Who is Super Admin | A row in `profiles` with `role='super_admin'`, bound to the Supabase **user id**. Typing the email grants nothing. A unique index allows only one such row, and a trigger only lets `lukelabrador05@gmail.com` hold it. |
| Account creation | Only the `admin-users` Edge Function, which verifies the caller's JWT **and** their Super Admin row, then uses the service-role key (server-side env only). No insert policy on `profiles` exists, so the browser cannot create accounts. |
| Public sign-up | Disabled in Supabase settings (step 3 below). Even if enabled, a user without a `profiles` row is signed straight out and RLS returns nothing. |
| Negative stock | `CHECK (quantity >= 0)` plus a row-locked RPC `record_stock_transaction` that updates stock and history in one transaction. A per-submission idempotency key blocks double posts. |
| Staff permissions | RLS: staff can read inventory and call the stock RPC, but cannot write `products`. |
| Logs | `activity_logs` / `stock_transactions` have no client INSERT/UPDATE/DELETE privileges; rows are written only by `SECURITY DEFINER` functions and triggers. |
| Deleted products | `stock_transactions.product_id` is `ON DELETE SET NULL` and each row stores a `product_name` snapshot, so history survives. |

Roles: **Super Admin** (everything) · **Administrator** (inventory, stock, reports, history; no user management) · **Staff** (view inventory, Stock In/Out, history).

---

## 1. Create the Supabase project and database

1. Create a project at <https://supabase.com>.
2. **SQL Editor** → paste and run `supabase/migrations/001_schema.sql`.

## 2. Create the Super Admin (once)

1. **Authentication → Users → Add user → Create new user**: email `lukelabrador05@gmail.com`, a strong password, tick **Auto Confirm User**.
2. **SQL Editor** → run `supabase/migrations/002_assign_super_admin.sql`. Step A shows the user's id, step B assigns the role to that id, step C must return exactly one row with `ids_match = true`.

## 3. Lock down authentication

- **Authentication → Sign In / Providers → Email**: turn **Allow new users to sign up** **off** (disables public registration).
- **Authentication → URL Configuration**
  - **Site URL**: `https://<your-github-username>.github.io/<repo-name>/`
  - **Redirect URLs**: add `https://<your-github-username>.github.io/<repo-name>/reset-password` (and `http://localhost:5173/reset-password` for local work).

## 4. Deploy the Edge Function (separate from GitHub Pages)

Install the [Supabase CLI](https://supabase.com/docs/guides/cli), then:

```powershell
supabase login
supabase link --project-ref YOUR-PROJECT-REF
supabase functions deploy admin-users
```

`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically into the function. Optionally restrict CORS:
`supabase secrets set ALLOWED_ORIGIN=https://<your-github-username>.github.io`.

## 5. Run locally

Requires Node.js 20+.

```powershell
copy .env.example .env.local   # fill in URL + anon key (Project Settings → API)
npm install
npm run dev
```

Only the **anon (public)** key belongs in the frontend. Never put the service-role key in `.env*` or any `VITE_` variable.

## 6. Publish on GitHub Pages

1. **Create a repository** on GitHub (e.g. `king-safe-inventory`).
2. **Push the code**:
   ```powershell
   git init
   git add .
   git commit -m "King Safe inventory system"
   git branch -M main
   git remote add origin https://github.com/<you>/<repo>.git
   git push -u origin main
   ```
3. **Repository secrets**: Settings → Secrets and variables → Actions → New repository secret:
   `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. **Enable Pages**: Settings → Pages → **Source: GitHub Actions**.
5. **Deploy**: every push to `main` runs `.github/workflows/deploy.yml` (install → build → copy `index.html` to `404.html` for SPA routing → publish). You can also run it from the Actions tab. The base path is set automatically from the repository name.
6. Open `https://<you>.github.io/<repo>/login` (regular) or `/admin-login` (Administrators and Super Admin).

GitHub Pages hosts only the static frontend; all data, authentication and account management run on Supabase.

---

## Android app (synced with the website)

The app is the same React code wrapped with Capacitor, talking to the **same Supabase project**, so accounts, inventory and history are shared. Changes made on one device appear on the others within about a second (Supabase Realtime, migration `003_realtime.sql`), and the app re-syncs whenever it returns to the foreground.

**Option A — install the website (no APK):** open the site in Chrome on Android → ⋮ menu → **Install app** / **Add to Home screen**.

**Option B — real APK, built in the cloud:**
1. GitHub → **Actions** → **Build Android APK** → **Run workflow**.
2. When it finishes, open the run and download the **king-safe-android** artifact (a zip containing `app-debug.apk`).
3. Copy the APK to the phone and open it. Android will ask to allow installs from your browser/files app (a one-time setting). It is a *debug*-signed build, fine for your own devices but not for the Play Store.

Password-reset emails open the website, then you sign in again in the app.

**Windows desktop app:** Actions → **Build Windows App** → Run workflow → download **king-safe-windows**. It contains `King-Safe-Setup-1.0.0.exe` (installer) and `King-Safe-Portable-1.0.0.exe` (no install). Unsigned, so SmartScreen warns: *More info → Run anyway*. Same Supabase backend and live sync as the website.

**iPhone / iPad:** open the site in **Safari** → Share button → **Add to Home Screen**. It runs fullscreen with the King Safe icon and the same live sync. 

**iOS .ipa:** Actions → **Build iOS IPA (unsigned)** → Run workflow → download the **king-safe-ios** artifact. The IPA is *unsigned*: install it by re-signing with your own Apple ID (AltStore / Sideloadly) or sign it with a paid Apple Developer certificate. TestFlight / App Store distribution needs a paid developer account.

---

## Inventory Register (spreadsheet) cheat-sheet

| Action | How |
|---|---|
| Move / extend selection | Arrow keys / Shift+Arrows, click-drag, Shift+click, Ctrl+A |
| Edit | Double-click, Enter, F2, or just start typing; edit also in the formula bar |
| Save / cancel | Enter (saves, moves down) · Tab (saves, moves right) · Esc (cancels) |
| Copy / paste | Ctrl+C / Ctrl+V (tab-separated, works with Excel); one value pasted over a range fills it |
| Undo / redo | Ctrl+Z / Ctrl+Y (cell edits and pastes; add/delete/import are not undoable) |
| Select rows | Click the row number (Ctrl/Shift for several) |
| Resize columns | Drag the header edge |
| Delete | Select row(s) or cells → Delete button → confirm |

Direct quantity edits are recorded in Stock History as **Adjustment** entries; Stock In/Out pages are the normal path for movements.

Import (.xlsx / .csv) requires exactly these headers: `Product Name, Quantity, Unit, Cost Price, Selling Price, Minimum Stock` (`Last Updated` optional, ignored). Unknown columns are rejected, a preview is shown, name duplicates (in the file or already in inventory) are flagged and you choose skip/overwrite per row.

## Status of verification — please read

This code was written without the ability to run it in the authoring environment (no Node.js, no Supabase project available), so **nothing has been executed or tested yet**. Before relying on it, work through this checklist after setup:

- [ ] `npm run typecheck` and `npm run build` succeed
- [ ] `/login` and `/admin-login` (staff is rejected on admin login)
- [ ] Super Admin sees User Management; creating Administrator and Staff accounts works and the Super Admin stays signed in
- [ ] Staff cannot edit products (inventory is read-only) and cannot open `/reports` or `/users`
- [ ] Product add / inline edit / delete; copy-paste; undo-redo
- [ ] Excel and CSV import + export
- [ ] Stock In / Stock Out, including rejection of an over-sized Stock Out and double-click submissions
- [ ] History keeps rows after a product is deleted
- [ ] Direct API calls with a Staff token cannot insert into `products`, `stock_transactions`, or `activity_logs`

Currency symbol defaults to ₱ and can be changed in Settings. Display and spreadsheet preferences are stored per browser.
