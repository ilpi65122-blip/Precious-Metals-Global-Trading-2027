# Set up and try the demo on Windows (m1 Spine + m2 Requests and quotes + m3 Compare and correct + m4 Discussion room + m5 JARVIS (simulated))

SYNTHETIC DEMO: every person, organization and case is fictional. Nothing is sent, no prices, no trades.
All commands are for **PowerShell**. Lines starting with `#` are comments; do not type them.

## 0. Get the latest version

In your main folder of the repo (the folder that holds `CLAUDE.md`):

```powershell
git fetch
git switch m6-release-check
git pull
```

m1 to m5 are on `main`. m6, the release check, is on the review branch `m6-release-check` until I have your yes. If an older demo is still running, stop it first (Ctrl+C).

m2, m3, m4 and m5 add database tables, so an older demo database must be rebuilt once. After step 2 (`npm install`) and before
step 3, run this in `app`:

```powershell
npm run demo:reset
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
When it prints `Open http://localhost:3027`, open **http://localhost:3027** in your browser.
Leave PowerShell open while you use the demo.

`npm run demo` also starts **JARVIS (simulated)** as a second program (it prints a line that starts `JARVIS worker (simulated, rule-based)`).
JARVIS is rule-based: no AI model, no paid service, nothing sent anywhere. It talks to the demo only over
`http://localhost:3027/jarvis-api` with a token made new at each start, and has no database access. To run the demo
without it: `$env:PMGT_JARVIS = "off"; npm run demo`. To run it by hand in a second PowerShell, set the same
`PMGT_JARVIS_TOKEN` in both windows (any made-up text), start the demo with `PMGT_JARVIS=off`, then `npm run jarvis`.

## 4. Walk through m2 (Task steps 1 to 10)

Everything of m1 still works (public page, sign-in, organization console, control tower). Sign out with **Sign out**
(top right) between people. Amounts are synthetic (`SYN`), never market prices. Times are demo days: `D2 17:00`.

1. **Start**: done in step 3. Sign in as before.
2. **Ana Buyer**: click **Open a new case as Ardent Vale Bullion (A)** (`PMGT-2027-001`). Fill in the request:
   Metal and form `Gold bars`, Gross mass `1000.000`, Fineness `999.0`, Region `Region North`, Delivery window from `D5`
   to `D9`, Quote deadline `D2 17:00`, Decide by `D4 17:00`. Tick **Quillstone Refining (B)** and **Velmora Metals (C)**.
   Click **Save draft**: you see "Fine g 999.000 (server)" and, below, **Preview as supplier** ("Never the invite list.").
   Click **Publish to 2 suppliers as Ardent Vale Bullion (A)**. The ribbon reads
   `PMGT-2027-001 · Request issued · Invited suppliers · Submit your quote · D2 17:00 · v3 · gaps 0`.
3. **Ben Seller**: the desk shows the case as "Invited to quote". Open it: the lot, delivery and deadlines, not who else
   is invited. Fill in: Unit price `50.10`, Freight `150.00`, Insurance `in freight`, Tax status `excluded`, Valid until
   `D3 17:00`. Click **Submit revision 1 as Quillstone Refining (B)**: "Goods total 50,049.90 SYN (server)".
4. **Ben** again: change Unit price to `49.80` and Freight to `120.00`, click **Submit revision 2**. Under "Your quote",
   History ("amounts in SYN") shows `r1 … (50.10, freight 150.00) → superseded` and `r2 … → current`.
5. **Cara Seller**: open the case, Unit price `49.70`, Valid until `D2 12:00`, leave Freight, Insurance and Tax status
   blank (each says it "will show as a GAP to the buyer"). Submit: "3 gaps: freight, insurance, tax."
6. **Ana**: the case page shows one block per supplier with its revisions. Velmora's blanks read "GAP · not stated" and
   "No total: this quote has gaps." The ribbon reads
   `Quotes under review · Ana (A) · Compare and decide · D2 17:00 · v6 · gaps 3`.
7. **Privacy**: as Ben you see nothing of Velmora; as Cara nothing of Quillstone. As **Bo Finance** or **Dev Outsider**
   the desk says "No cases" and `http://localhost:3027/cases/PMGT-2027-001` says "Not found".
8. **Ana**: in Velmora's block type a reason and click **Revoke invitation**. The block says "Invitation revoked" and the
   ribbon shows `gaps 0`. Sign in as **Cara** and open `http://localhost:3027/cases/PMGT-2027-001`: "Not found".
9. **Priya Ops**: in the demo panel move the clock forward (24 hours, three times, to `D3 09:00`). As **Ben**, the page
   says "Quote deadline passed: no free revision." (If you skip step 8 and move only to `D2 13:00`, Ana sees Velmora's
   quote as "Validity ended at D2 12:00".) The control tower shows case, status, responsible, deadline, "stalled" and gap count
   only: no prices or terms. Move one more day (`D4 09:00`): Ben's quote has expired and the case is "Expired".
10. **Priya, demo panel**: click **Reset the demo to the seed**, then **Load the sample story**. It plays steps 2 to 5 as
    Ana, Ben and Cara and moves the clock to `D1 11:30`; sign in as any of them to see the result. The button works only
    on a fresh demo; otherwise the button is greyed out, with "Reset the demo first" beside it.

Also on Priya's tower: **Organizations**. Suspend Quillstone Refining with a reason; Ben's quote form is removed and his
page says "Supplier organization not active" (a submit posted by hand is refused with the same words), and Ana sees that on his block. Reinstate it the same way.

## 4b. Walk through m3 (Task steps 1 to 8)

1. **Priya Ops**: **Reset the demo to the seed**, then **Load the sample story** (clock `D1 11:30`; Ben has r2, Cara has
   r1 with three blanks).
2. **Ana Buyer**: open `PMGT-2027-001`. The panel **Comparison** shows one column per supplier, Quillstone (B) then
   Velmora (C), always in letter order: never sorted by price, no "best". Quillstone: "Known total 49,870.20 SYN goods +
   freight". Velmora: three "GAP · not stated" and "cannot total (3 gaps)". Below it: "Not reviewed yet."
3. Click **Mark this comparison as reviewed as Ardent Vale Bullion (A)**: "Reviewed as S-1 at D1 11:30 · current".
4. **Ben Seller**: change Unit price to `49.75`, submit revision 3. **Ana**: "A quote changed since you reviewed it. S-1
   (D1 11:30) is out of date." Click the review button again: "Reviewed as S-2 at D1 11:30 · current".
5. **Ana**: in Velmora's column type the reason `Please state freight, insurance and tax status.` and click **Request
   missing information from Velmora Metals (C)**. The ribbon reads
   `PMGT-2027-001 · Correction requested · Cara (C) · Submit revised quote · D2 17:00 · v9 · gaps 3`.
6. **Cara Seller**: the ribbon reads `Correction requested · Cara (you) · Submit revised quote · D4 17:00`; the page shows
   the buyer's reason and "Your r1 is kept as submitted (returned, not selectable)." Fill in Freight `140.00`, Insurance
   `in freight`, Tax status `excluded`, Valid until `D3 17:00`, submit revision 2.
7. **Ana**: `Revised quote under review · Ana (A) · Compare and decide · D2 17:00 · v10 · gaps 0`. Velmora's column now
   shows "Known total 49,790.30 SYN" and, under History, "r1 returned for correction".
8. **Privacy and the window**: as **Ben** you see nothing of Velmora's correction or its reason, and no comparison;
   `http://localhost:3027/api/cases/PMGT-2027-001/comparison` answers "Not found" for everyone but Ana. To see the
   window: repeat step 1, then as Ana return **Quillstone's** quote (valid until `D3 17:00`) with a reason. As Priya
   move the clock to after `D2 17:00` (the quote deadline). Ben can still answer the correction with a new revision
   until `D4 17:00`; without an open correction the page says "Quote deadline passed: no free revision." (Velmora's
   first quote is valid only until `D2 12:00`: after that it reads "Validity ended at D2 12:00. An expired quote is
   final.", also with an open correction.) After `D4 17:00` the case is "Expired".
   A supplier who posts one of Ana's two actions by hand gets "You do not have permission for this action" and nothing
   changes.

## 4c. Walk through m4 (Task steps 1 to 8)

1. **Priya Ops**: **Reset the demo to the seed**, then **Load the sample story**. **Ana Buyer**: open `PMGT-2027-001`.
   Under each column: "To open a discussion with … mark this comparison as reviewed first." Click **Mark this
   comparison as reviewed as Ardent Vale Bullion (A)**: each column now has a link **Open discussion with …**.
2. Click **Open discussion with Velmora Metals (C)**. The page "Open discussion with Velmora Metals (C)?" shows
   "Snapshot S-1 · checked just now: current, valid, 3 gaps to acknowledge", what opening does and does not do (it does
   not accept the quote, sign, order or move funds), and one tick box per gap. Tick only two and submit: the browser asks
   for the missing tick and nothing opens (a form posted without it is refused with "Acknowledge 1 open gap to
   continue").
3. Tick all three and click **Open discussion as Ardent Vale Bullion (A)**. The room opens. Ribbon:
   `PMGT-2027-001 · Discussion open · Ana (A) and Cara (C) · Discuss; close with a reason · — · v7 · gaps 0`.
   The agenda holds "Freight not stated in r1 (acknowledged gap)", and the same for Insurance and Tax status.
4. In the room as **Ana**: type a message and click **Message as Ardent Vale Bullion (A)**; add an agenda item (**Add to the agenda as
   Ardent Vale Bullion (A)**); save a private note (**Save note for Ardent Vale Bullion (A)**).
5. **Cara Seller**: the case reads `Discussion open · Ana (buyer) and Cara (you)`. Click **Go to the room**: the same
   thread and agenda, without Ana's private note and without any snapshot. Answer with a message, click **Mark
   resolved** on an agenda item, save your own note.
6. **Ben Seller**: `PMGT-2027-001 · Not selected · — · none` and "Closed by the buyer · Not selected. You are not told
   who was selected, or at what price." `http://localhost:3027/cases/PMGT-2027-001/room` answers "Not found", also for
   Bo, Bea, Dev and Priya. Priya's tower shows "Discussion open" and "Ana (A) and Cara (C)" only.
7. **Ana**: the case page says the comparison is read-only and offers no second discussion (a second one posted by
   hand answers "Another quote is already selected"). In the room, under Participants, type a reason and click
   **Revoke participant** for Cara: Cara's next read or post of the room answers "Not found".
8. Close: in the room, under "Close the discussion", type a reason and click **Close discussion as Ardent Vale Bullion (A)** (before step
   7's revoke, Cara can close it the same way). The case is "Closed", the room read-only.

## 4d. Walk through m5 (Task steps 1 to 8)

1. **Priya Ops**: **Reset the demo to the seed**, then **Load the sample story**. After a moment (reload), the control
   tower shows `JARVIS: online · events behind 0 · drafts pending 0 · refused posts 0 · tasks written 5`.
2. **Ana Buyer**: the desk shows the card "JARVIS queue" with "1 for you (1 revision comparison) · JARVIS: online". Open `PMGT-2027-001`. The JARVIS
   panel says `SYNTHETIC DEMO · SIMULATED JARVIS · rule-based · not advice`, shows "Revision comparison · B r1 → r2"
   with its citation and a "Deadline watch" for the request (not counted in the queue line), and "To ask JARVIS for an explanation, mark the comparison as reviewed first".
3. Click **Mark this comparison as reviewed as Ardent Vale Bullion (A)**, then **Ask JARVIS to explain S-1 as Ardent
   Vale Bullion (A)**. Reload after a moment: six lines, each with its citations (same basis; C's goods total 99.90
   lower; "C left freight, insurance and tax status blank: 3 gaps."; B's known total 49,870.20 and the 219.90
   threshold; B's revision; C's validity). No ranking, no advice.
4. Under it, the draft "from JARVIS 02, to Cara (C)": "Please state freight, insurance and tax status for RFQ-0001.
   Your revision 1 is kept unchanged." Edit the text if you like, then **Approve and request correction as Ardent Vale
   Bullion (A)**: the ribbon reads `Correction requested · Cara (C) · Submit revised quote`. (**Reject this draft**
   instead requests nothing: status, responsible person and gaps stay; only the version number goes up by one.)
5. **Cara Seller**: the desk shows a notification preview with the buyer's reason only (a preview on the screen; no
   message is sent). Her case shows "JARVIS · your completeness check" for her own r1 (3 gaps): no explanation, no
   draft, nothing about B. Submit a revised quote with freight, insurance and tax status filled in.
6. **Ana**: "Revision comparison · C r1 → r2"; the S-1 explanation is marked "out of date". Review again and ask
   again: "Both totals known. C r2 49,790.30 SYN is 79.90 lower than B r2 49,870.20 SYN. Both exclude tax."
7. **Priya**: **Pause JARVIS**. Review, correction by the m3 button and the discussion still work by hand; an "Ask
   JARVIS" waits ("JARVIS is paused by the operator"). **Resume JARVIS**: the waiting answer appears after a reload.
8. **Ben Seller** sees only the completeness checks of his own revisions. Priya sees counts only, never a JARVIS text.

Not built yet, and said so on the screens: editing a published request, notification previews other than the
correction request, adding a further participant to a room, the other 14 JARVIS specialists (their roles stay open). No message is sent to anyone: a room message is a row
in the demo database that the two participants see on the room page. Opening a discussion accepts nothing and orders
nothing; there is no button, route or table for orders, payments, title, custody, signatures or fees.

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

## 6b. The release check in one command (m6)

Stop nothing and change nothing: this runs beside a running demo and never touches your demo database (its live walk
uses a throw-away folder). It takes about 5 minutes and sends nothing anywhere.

```powershell
npm run release-check
```

It runs seven steps and prints "passed", "FAILED" or "skipped" for each: repo hygiene (no secrets or database files
in Git), type check, all tests on PGlite, all tests on PostgreSQL, migrations down and up again, a live walk (the real
demo program with JARVIS as its own program: sample story, review, ask, cited answer, draft, approval, privacy checks,
pause and resume), and the browser tests T21. The result is also written to `app\release-check-result.md` (not
committed): paste it into the chat, or just tell me the last line.

- The PostgreSQL step is skipped unless you name a test database that may be **wiped** (never your demo database):
  `$env:PMGT_TEST_DATABASE_URL = "postgres://postgres:YOUR_LOCAL_PASSWORD@localhost:5432/pmgt_test"` before the command.
- The browser step uses Edge or Chrome if it finds one (no window opens); otherwise it is skipped and says how to add
  a browser.
- A faster pass without the long steps: `npm run release-check -- --quick`. One step only: `npm run release-check -- --only=6`.

Then walk the story yourself once, sections 4 to 4d, or the short way in 4d (Priya: **Load the sample story**).

## 7. Stop

Press **Ctrl+C** in the PowerShell window that runs the demo (answer `Y` if Windows asks "Terminate batch job").

## 8. Port 3027 is taken

The demo says `Port 3027 is already in use`. Either stop the other program, or start on another port:

```powershell
$env:PORT = "3028"
npm run demo
# then open http://localhost:3028
```

To see which program holds port 3027: `Get-NetTCPConnection -LocalPort 3027 | Select-Object OwningProcess`, then
`Get-Process -Id <that number>`.

## If something goes wrong

- `npm` or `node` "not recognized": open a new PowerShell after installing Node.js.
- "The demo database (app/.pglite) is already open in another program": only one program can open `app\.pglite` at a
  time, so the demo refuses to start a second time (this protects the database). Stop the other demo with Ctrl+C in its
  PowerShell window, or close that window, then start again. `npm run demo:reset` also needs the demo stopped.
- The demo crashes at start with `RuntimeError: Aborted()`: the local database is damaged. Delete the folder `app\.pglite`
  and run `npm run demo` again (this resets the demo to the seed).
- "relation … does not exist" or an error right after switching branches: the database is from an earlier job. Stop the demo, run
  `npm run demo:reset`, start again.
- Undo everything: delete `app\.pglite`, then `git switch main`.
