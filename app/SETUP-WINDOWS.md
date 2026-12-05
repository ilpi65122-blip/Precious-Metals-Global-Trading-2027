# Set up and try the demo on Windows (m1 Spine)

SYNTHETIC DEMO: every person, organization and case is fictional. Nothing is sent, no prices, no trades.
All commands are for **PowerShell**. Lines starting with `#` are comments; do not type them.

## 0. Get the review branch

In your main folder of the repo (the folder that holds `CLAUDE.md`):

```powershell
git fetch
git switch m1-spine
```

## 1. Check Node.js (and, optionally, PostgreSQL)

```powershell
node -v
# Needs v20.11 or newer (v22 recommended). If it says "not recognized": install Node.js LTS from nodejs.org, then open a new PowerShell.
psql --version
# Optional. Not needed for the demo: the default database is PGlite, inside the app, with nothing to install.
```

## 2. Install

```powershell
cd app
npm install
```

This downloads the packages into `app\node_modules` (a few minutes the first time). No browser or database is downloaded.

## 3. Start

```powershell
npm run demo
```

It creates the database if needed (`app\.pglite\`), applies the migrations, writes the seed, and starts the server.
When it prints `Open http://localhost:3000`, open **http://localhost:3000** in your browser.
Leave PowerShell open while you use the demo.

## 4. Walk through it (Task steps 1 to 8)

1. **Start**: done in step 3.
2. **Public page**: the "SYNTHETIC DEMO" marker, the sunset image with "Illustration only. Not inventory, not a supplier,
   not an office.", the sentence about the proposed service, and the links How it works · Eligibility · Service boundaries · Contact.
   Click **Request access**: it says nothing is sent or stored. Go back and click **Sign in**.
3. **Sign in**: a list of synthetic people with organization and role, and "No passwords: this is a synthetic demo."
4. **Ana Buyer**: the trade desk says "No cases". Click **Open a new case as Ardent Vale Bullion (A)**. You see case
   `PMGT-2027-001` with the ribbon `PMGT-2027-001 · Draft · Ana (A) · Publish request (comes in m2) · — · v1 · gaps 0`.
   Go **Back to the trade desk** and open a second case (`PMGT-2027-002`). On it, type a reason (optional) and click
   **Cancel case**: its ribbon changes to `Cancelled · — · none · — · v2`. `PMGT-2027-001` stays in Draft.
   Click **Sign out** (top right).
5. **Ben Seller, Bo Finance, Dev Outsider**: each sees "No cases". Type `http://localhost:3000/cases/PMGT-2027-001`
   in the address bar: "Not found" (404).
6. **Bea Admin** (Quillstone Refining, B): click **Organization console**. Next to Ben Seller, type a reason and click
   **Revoke**. Ben's status turns "revoked". Then sign in as **Ben**: "Your access has ended." and no data.
   (Tip: to see it mid-session, sign in as Ben in a private window first, revoke him as Bea in the normal window,
   then click anything in Ben's window.)
7. **Priya Ops**: the control tower shows case metadata only (Case, Status, Responsible, Deadline, Gaps, Stalled),
   the line "No prices, terms, notes or messages here.", the denied-requests count with **View audit metadata**,
   and "JARVIS: not built yet (m5)".
8. **Priya, demo panel**: choose hours and click **Move clock forward**; the header clock changes (for example
   `Clock D1 09:00`). Click **Reset the demo to the seed**: no cases, clock back to `D0 09:00`, Ben active again.

Rui Reviewer and Rhea Reviewer see "Nothing here yet: the review queue comes later."

## 5. Reset from PowerShell

Stop the demo first (Ctrl+C), then:

```powershell
npm run demo:reset
npm run demo
```

The reset drops and rebuilds the demo database from the migrations and the seed; the audit history does not survive it.

## 6. Run the tests

On PGlite (nothing to install):

```powershell
npm test
```

On PostgreSQL (only if you have it; use a database that may be **wiped**, not your demo database):

```powershell
# Create it once, for example:  psql -U postgres -c "CREATE DATABASE pmgt_test;"
$env:DATABASE_URL = "postgres://postgres:YOUR_LOCAL_PASSWORD@localhost:5432/pmgt_test"
npm run test:pg
Remove-Item Env:DATABASE_URL
```

Accessibility test T21 in a real browser (optional, downloads Chromium once, about 150 MB; or set
`$env:PMGT_CHROMIUM_PATH` to the full path of a Chrome or Edge `.exe` you already have to skip the download):

```powershell
npx playwright install chromium
npm run test:a11y
```

To run the demo itself on PostgreSQL instead of PGlite: copy `.env.example` to `.env` and set `DATABASE_URL` to a
database for the demo (for example `pmgt_demo`), then `npm run demo`.

## 7. Stop

Press **Ctrl+C** in the PowerShell window that runs the demo (answer `Y` if Windows asks "Terminate batch job").

## 8. Port 3000 is taken

The demo says `Port 3000 is already in use`. Either stop the other program, or start on another port:

```powershell
$env:PORT = "3001"
npm run demo
# then open http://localhost:3001
```

To see which program holds port 3000: `Get-NetTCPConnection -LocalPort 3000 | Select-Object OwningProcess`, then
`Get-Process -Id <that number>`.

## If something goes wrong

- `npm` or `node` "not recognized": open a new PowerShell after installing Node.js.
- "The demo database (app/.pglite) is already open in another program": only one program can open `app\.pglite` at a
  time, so the demo refuses to start a second time (this protects the database). Stop the other demo with Ctrl+C in its
  PowerShell window, or close that window, then start again. `npm run demo:reset` also needs the demo stopped.
- The demo crashes at start with `RuntimeError: Aborted()`: the local database is damaged. Delete the folder `app\.pglite`
  and run `npm run demo` again (this resets the demo to the seed).
- Undo everything: delete `app\.pglite`, then `git switch main`.
