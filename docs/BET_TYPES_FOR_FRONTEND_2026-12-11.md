# Bet types, labels and filter tabs: for the frontend (11 Dec 2026)

**What's new:** the API now says what kind of bet each market takes and what kind each placed bet is, so the app can label bets before and after they're placed and offer one tab per kind. The combo minimum is also now ₦100.

**Status:** built on `john/dev`; not yet deployed.

## The kinds of bet

| Value | Show as (suggested) | What it is | How it's placed |
|---|---|---|---|
| `HOUSE` | **vs SantiBet** | Against SantiBet at fixed odds. The payout is set when the bet is placed. | `POST /bets/house/quote`, then `POST /bets/house` |
| `EXCHANGE` | **Exchange** | Against other customers: back or lay at your own odds. Unmatched parts wait or are returned. | The Exchange endpoints |
| `POOL` | **Pool** | A share of a pool. The odds float until the market closes; if nobody is on the other side, stakes are returned. | `POST /bets` |
| `FIXED_ODDS` | **Fixed odds** | An older fixed-odds bet (hedged with a partner, Kalshi, or the old internal book). | `POST /bets` |
| `COMBO` | **Combo** | Several selections in one bet. | `POST /bets/combo` |

Pools and fixed-odds bets take no new bets once pools are retired (the v3.5 cutover). They still show in history.

## 1. Before the bet: label the bet slip

Every market in the lobby (`GET /lobby/events`, event detail, `GET /lobby/markets/{id}`, and so on) now has **`betTypes`**: the ways a new bet on it can be placed right now.

```json
{ "id": "…", "title": "Match Winner", "betTypes": ["HOUSE", "EXCHANGE"], "outcomes": [ … ] }
```

- **One value:** label the slip with it, for example "Pool: odds change until kick-off".
- **`["HOUSE", "EXCHANGE"]`:** the customer chooses. Show a switch ("vs SantiBet" / "Exchange"). Each choice uses its own endpoint, as in the table above.
- **Empty:** the market takes no new bets. Hide the bet button.
- **The House book is paused** (for example during a goal): `HOUSE` is still listed. The quote is then refused with `MARKET_SUSPENDED`, as today.
- **It follows the platform switches:**
  - `EXCHANGE` appears only while the Exchange is on.
  - `POOL` and `FIXED_ODDS` disappear at the cutover.

## 2. After the bet: label each row

- **Single bets** (`GET /bets` and `GET /bets/positions`) now carry **`betType`**: `HOUSE`, `POOL` or `FIXED_ODDS`.
- **Combos** already come in `combos`, with `type: "COMBO"`.
- **Exchange bets** have their own lists: `GET /exchange/orders` and `GET /exchange/positions`.

**Show which question the pick answers.** On a match with several Yes/No markets, "Yes @ 400.80x" doesn't say what "Yes" means. One customer read a losing "Jagiellonia to win: Yes" as a win, because the match ended in a draw. Show the market's question with the pick: each row's `market.title` and `outcomeLabel`, for example "Will Crystal Palace FC win? · Yes".

## 3. Filter tabs

`GET /bets` and `GET /bets/positions` take **`betType`**:

| Tab | Call |
|---|---|
| All | no `betType` (single bets in `data`, combos in `combos`, as today) |
| vs SantiBet | `?betType=house` |
| Pool | `?betType=pool` |
| Fixed odds | `?betType=fixed_odds` (history only after the cutover) |
| Combo | `?betType=combo` (`data` is empty; the combos are in `combos`, paged with `combosCursor`) |
| Exchange | `GET /exchange/orders` or `GET /exchange/positions` |

`betType` works with the existing filters (`state`, `status`, `q`, `sort`, `from`, `to`). On a single-bet tab (`house`, `pool`, `fixed_odds`) the response has no `combos`.

**Fixed:** with `state=open` and a search term (`q`) together, the search used to replace the "open" filter. Both now apply.

## 4. Combo minimum: now ₦100

The minimum combo stake is now ₦100, the same as a single bet (it was ₦500). The slip should keep reading it from `minStakeMinor` on the combo quote rather than hard-coding it.

**Ops:** this changes the default. If someone saved ₦500 for `bet.combo-min-stake-kobo` in the admin console, that saved value still applies. Check it under **Config → Betting** and set it to `10000` there.
