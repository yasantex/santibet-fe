# Tournaments: back-office build brief

_11 Dec 2026. For the agent building the SantiBet back office. Backend branch `feat/tournaments`. The player app is already built against the same API (`santibet-fe`, routes `/tournaments` and `/tournaments/:slug`)._

## What tournaments are (one paragraph)

A free-to-play competition on real SantiBet markets. Players join and get free **credits** (whole numbers, no cash value, can't be bought). Every few hours the system "drops" random real markets in as **questions**. Players stake credits on an answer at the market's current odds; right picks pay credits back. The leaderboard ranks **net winnings** (credits won − credits staked); ties go to more picks won. Top **qualified** places win real prizes (cash or bonus credit), paid after Finance approves. Every setting belongs to the tournament itself. Nothing goes on the platform Settings screen.

**Units:** credits are integers. Money (prizes) is **kobo as strings**: display with the app's usual naira formatter, send back as strings.

## Permissions

Gate each action in the UI (hide or disable it) and still handle `403` from the API.

| Action | Roles |
|---|---|
| View everything | Market Ops, Product, Finance, Compliance, Admin, Super Admin |
| Create, edit, start, stop, cancel, run a drop, remove a question, adjust credits, edit categories, edit prizes | **Super Admin only** |
| Approve prizes | **Finance** |

## Navigation

Add **Tournaments** to the back-office nav. Pages:

1. `/tournaments`: list
2. `/tournaments/new`: create
3. `/tournaments/:id`: detail, with tabs **Settings · Categories · Prizes · Questions · Players · Leaderboard · Results** (and a **Drops** panel; see 4)

All endpoints below are under `/api/admin`.

## 1. List: `GET /admin/tournaments?status=`

- Table columns: name, status, players (`players`), questions (`questionCount`), created/started date if sent.
- Status filter: draft, running, stopped, cancelled (use whatever values the API returns; the player API only exposes `RUNNING` and `STOPPED`).
- "New tournament" button (Super Admin).

## 2. Create: `POST /admin/tournaments`

Only `name` is required. Also add a **`description`** textarea under it: players see it on the tournament list and page. The backend's admin section doesn't list `description` as a create/edit field, so confirm with the backend (Timi) that it's accepted, and hide the field if not.

Show **every** other field with its default prefilled, grouped:

| Group | Field | Default | Help text |
|---|---|---|---|
| Credits | `startingCredits` | 1000 | Credits each player gets on joining |
| | `maxStake` | 200 | Largest single pick. There's no minimum (always 1) |
| | `maxPayoutMultiple` | 10 | Most a pick can return, × its stake |
| Top-ups | `topUpTo` | 1000 | A top-up brings the balance up to this |
| | `topUpBelow` | 100 | Only top up when the balance is below this |
| | `topUpEvery` | `WEEKLY` | `DAILY` or `WEEKLY` (select) |
| Qualifying | `weeklyQualifyPicks` | 10 | Settled picks needed for a weekly prize |
| | `finalQualifyPicks` | 30 | Settled picks needed for a final prize |
| Drops | `questionsPerDrop` | 10 | Questions added each drop |
| | `dropEveryHours` | 24 | Hours between drops |
| | `dropStartHour` | 8 | Lagos hour (0–23) the schedule starts from |
| | `minHoursToClose` | 2 | Only markets closing at least this many hours out… |
| | `maxHoursToClose` | 168 | …and at most this many |
| | `maxPerCategoryPerDrop` | 3 | Stops one category taking a whole drop |
| | `maxOpenQuestions` | 40 | Most questions open at once |
| | `includeUpDown` | false | Allow Up/Down rounds (toggle) |

Validate on the client as well as handling the server's `400 SETTINGS_INVALID`:
- `minHoursToClose` < `maxHoursToClose`
- `topUpBelow` ≤ `topUpTo`
- `maxStake` ≤ `startingCredits`

Show the server's message next to the form on `SETTINGS_INVALID`. On success, go to the new tournament's detail page (it starts as a draft).

## 3. Detail: `GET /admin/tournaments/:id`

Returns all settings plus `categories` and `prizeTiers`. Header: name, status badge, players, question count, and the lifecycle buttons:

| Button | Endpoint | When | Confirm copy |
|---|---|---|---|
| Start | `POST /admin/tournaments/:id/start` | Draft only | "Start this tournament? Players can join straight away. The first questions drop within 15 minutes." |
| Stop | `POST /admin/tournaments/:id/stop { reason }` | Running | Reason required. "No new players or picks. Picks already made still settle, then the final board is frozen (within 48 hours)." |
| Cancel draft | `POST /admin/tournaments/:id/cancel` | Draft only | "Cancel this draft? It can't be started afterwards." |

### Settings tab
Same form as Create, saved with `PATCH /admin/tournaments/:id`. Editable while **draft or running**; read-only otherwise. Note under the Save button: "Changes apply from now on. Past picks and top-ups aren't recalculated."

### Categories tab
`PUT /admin/tournaments/:id/categories { categoryIds }`
- Reuse the existing category picker (tree).
- Empty list = **all categories**. Say so in the UI ("No categories ticked: questions can come from any category").
- Ticking a parent includes its subcategories. Show that in the picker (e.g. children shown ticked and disabled).

### Prizes tab
`PUT /admin/tournaments/:id/prize-tiers { tiers: [{ period, rankFrom, rankTo, kind, amountKobo }] }`
- Two sections: **Weekly** (`WEEKLY`) and **Final** (`FINAL`). Each is an editable list of bands: rank from, rank to, kind (`CASH` | `BONUS_CREDIT`), amount (enter naira, send kobo string).
- The PUT **replaces all bands** (both periods), so always send the full list.
- Bands in the same period can't overlap. Check on the client, and handle `PRIZE_TIERS_INVALID`.
- Show a total per period (amount × number of places).
- Help text: "Places count qualified players only."

### Questions tab
`GET /admin/tournaments/:id/questions?status=`
- Filter by status (open, locked, settled, void). Columns: title, market link, locks at, status, `picks` (count), winning outcome if settled.
- Row action **Remove** (Super Admin): `POST /admin/tournaments/:id/questions/:questionId/remove { reason }`. Confirm: "Remove this question? Every stake on it ({picks} picks) is refunded." Reason required.

### Players tab
`GET /admin/tournaments/:id/entries?limit&offset` (paginate)
- Columns: handle, balance, picks, joined at.
- Row action **Adjust credits** (Super Admin): `POST /admin/tournaments/:id/entries/:entryId/adjust { delta, reason }`. `delta` is a signed integer; reason required. The balance can never go below zero, so show the server's error if it refuses. Players see this in their credit history as "Adjustment" with your reason, so write the reason for them to read.

### Leaderboard tab
`GET /admin/tournaments/:id/leaderboard?period=week|overall`
- Same as the player board (`{ period, from, qualifyPicks, total, data, me }`), plus `userId` (link to the user's back-office profile) and `prizeRank` on each row.
- Row fields: `rank`, `handle`, `netWinnings` (signed whole number), `picksWon`, `settledPicks`, `winRate` (0–1), `qualified`.
- Columns: rank, handle, net winnings (signed, + green / − red), picks won, settled picks, win rate (as %), qualified (yes/no), prize rank. Page with `limit`/`offset` against `total`.
- Note: week resets Monday 00:00 Lagos time.

### Results tab (Finance's screen)
`GET /admin/tournaments/:id/periods?period=WEEKLY|FINAL`
- One frozen board per finished week, plus the final. List them newest first, each with its prizes and their status: `AWAITING_APPROVAL`, `APPROVED`, `PAID`.
- Open one: `GET /admin/tournaments/:id/periods/:closeId` (full frozen board).
- **Approve prizes** (Finance only): `POST /admin/tournaments/:id/periods/:closeId/approve-prizes`. Confirm with the total cash and bonus credit about to be approved.
- Explain after approval: "Each prize is paid automatically once the winner's KYC is approved. Cash goes to their winnings balance, bonus credit to their trading balance." A prize can sit in `APPROVED` until then, so show that as "Approved: waiting for KYC" rather than as an error.

## 4. Drops

On the detail page (a panel on the Questions tab works well):
- **Preview next drop**: `GET /admin/tournaments/:id/drops/preview`. A dry run that saves nothing. Show the markets it would pick and, if it would come up short, `shortfallReason` (e.g. not enough markets in the time window or categories). Useful right after changing categories or hours-to-close.
- **Run a drop now** (Super Admin): `POST /admin/tournaments/:id/drops`. Markets are still picked at random. Confirm, then refresh the questions list.
- **Drop history**: `GET /admin/tournaments/:id/drops`.

## Errors to handle

| Code | Where | Show |
|---|---|---|
| `400 SETTINGS_INVALID` | create / edit | The server message beside the form |
| `PRIZE_TIERS_INVALID` | prizes | "Bands in the same period can't overlap" (+ server message) |
| `403` | any | "You don't have permission to do this" |

## Things the player app relies on (keep them consistent)

- Players choose their leaderboard name on the points boards (`PUT /api/points/leaderboard/profile`). Tournament boards show that `handle`, so search and display players by handle.
- The player app shows `nextDropAt`, `players`, the rules, and the prize bands exactly as configured here, so prize amounts and qualify-pick counts are visible to players.
- The Slack or ops links for a tournament can point to the player page `/tournaments/:slug`.
- The player list and page show the tournament's `description` under its name, so write it for players.

## Response conventions (confirmed by the backend)

- Every list comes back as `{ data: [...] }`, never a bare array.
- Questions have `id`, `marketId`, `title`, `status`, `opensAt`, `locksAt`, `category` (`{ id, name }` or null), `outcomes[]`, `winningOutcomeId`. Link `marketId` to the market's back-office page.
- Credit lines (shown to players) have `delta` (signed), `balanceAfter`, `reason`, `note`, `createdAt`. An `ADMIN_ADJUST` line shows your `reason` to the player as its note.
