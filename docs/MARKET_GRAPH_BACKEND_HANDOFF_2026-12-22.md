# Market graph: what the frontend needs from the backend

For John, from Kayode (frontend), 22 Dec 2026. Everything below is yours: feeds, pricing, history storage and APIs,
and volume. It follows product's "Market graph implementation" requirements (P0/P1/P2) and the Aston Villa v Leeds
screenshots.

When you're done, send me a response doc as described in "When you're done" at the end.

## Where the frontend is

The match chart (event page, Home / Draw / Away) is rebuilt on the current API:

- Plots only what `GET /lobby/markets/:id/history` returns. When there is no history it says "No price history yet" and
  draws nothing. Before this change it drew a flat line at today's price across the whole range. That made up history,
  and it is likely part of why our screenshot looks flat while Polymarket's moves.
- The Y axis zooms to the visible data (never outside 0–100%). Labels are large and spread apart with leader lines, so
  Draw and Leeds stay readable on the same value. Colours and line styles stay fixed per outcome.
- Also: a crosshair listing every outcome, show/hide per outcome, 1H 6H 1D 1W 1M ALL (and Live when in play), a
  %/implied-odds toggle marked indicative, an expand view, opening/high/low/24h figures, the series source, and
  "Times in WAT".
- Values are no longer rounded to 0.1 before plotting. Labels round only when they print.
- The home page featured carousel and the single-market page chart follow the same rules: no made-up history, a
  zoomed scale, stepped lines for chances, the source, and (on the market page) opening/high/low/24h and implied odds.

What it can't do without you is below. Each item says what the chart does until then.

## P0: data correctness

### 1. Is there real history behind this match?

We need to know why Villa v Leeds is flat for us. I can't reach the API from my machine to check, so please confirm for
that event's three markets (Villa / Draw / Leeds, Yes outcome):

- How many candles `history?interval=1h` returns, their `at` range, and whether `close` actually changes.
- Whether any candles are synthetic. A candle written at a time when we had no observation, carrying a later price
  backwards, must not exist. Only store and return real observations, or verified backfill.
- Whether we import Polymarket's own price history for imported markets, or only what we've seen since import. If
  only since import, say so: the chart will show "History from <date>" (see item 4).

### 2. 43 / 28 / 28 (us) vs 43 / 29 / 29 (Polymarket)

Our labels show `round(outcome.price × 100)` from the event feed. Please compare, for the same moment:

- Our stored `price` for Draw and Leeds, unrounded, and its timestamp.
- Polymarket's displayed value. Polymarket shows the midpoint of the order book, or the last trade when the spread is
  wider than 10¢.

If `outcome.price` is a different number (last trade, best bid, or our House price with margin), tell us which one,
and whether the label should show it or the reference midpoint. Don't normalise the three to 100%. Rounded independent
prices don't have to add up.

### 3. One series per pricing source, labelled

Today the chart reads one history per outcome, whatever book the player is looking at: Polymarket candles for imported
markets, our trades for native ones. Product wants Polymarket reference prices, SantiBet Exchange prices and House odds
never mixed together.

Proposed: a `book` parameter on the history call.

| `book` | Series |
|---|---|
| `reference` | The external feed's prices (Polymarket / Kalshi). |
| `exchange` | SantiBet Exchange matched prices (or midpoint, say which). |
| `house` | The House's offered chance over time, if we keep that history. If we don't, say so and the chart won't offer it. |

Default `reference` for imported markets, so nothing changes until we switch. Always return `source` (already there) as
a stable value we can map to words. Please list the possible values.

**Until then:** the chart shows the source under it, e.g. "Polymarket reference prices · for reference, not the odds
you bet at", when the player is on House or Exchange.

### 4. Availability flags

Please add these to the history response (all optional, so the frontend works before and after):

```json
{
  "marketId": "…",
  "source": "polymarket",
  "book": "reference",
  "unit": "PROBABILITY",
  "candles": [{ "at": "2026-12-19T09:00:00.000Z", "open": 0.401, "high": 0.43, "low": 0.40, "close": 0.428 }],
  "trades": [],
  "historyStartsAt": "2026-12-17T14:00:00.000Z",
  "lastUpdatedAt": "2026-12-22T08:41:12.000Z",
  "stale": false,
  "gaps": [{ "from": "2026-12-20T02:00:00.000Z", "to": "2026-12-20T05:00:00.000Z" }]
}
```

- `historyStartsAt`: earliest stored observation for this outcome and book, whatever the interval.
- `lastUpdatedAt`: last real observation from the feed (not the last time we wrote a candle).
- `stale`: true when the feed has stopped updating for longer than its normal cadence. You decide the threshold per
  source; tell us what it is.
- `gaps`: periods where the feed was down. The chart will break the line there instead of joining across.

**Already wired:** the frontend reads `stale`, `lastUpdatedAt` and `historyStartsAt` if present, and shows "Prices may
be out of date". `gaps` isn't drawn yet. I'll add it once the shape is agreed.

## P1: API contract

### 5. Ranges, especially 1M and ALL

The frontend asks for `interval` = 1m / 5m / 15m / 1h, and gets about 200 candles back. At 1h that's only about 8 days,
so 1M and ALL can't show a month or a market's full life. The chart currently says "History from <date>" rather than
pretending.

Either of these works for us:

- **Preferred:** `range=1h|6h|1d|1w|1m|all`. You pick the interval and return the whole period, downsampled to about
  300–500 points.
- Or: support `interval=6h|1d` plus `from` / `to` (ISO, UTC).

Downsampling must keep the shape: keep each bucket's high and low (min/max per bucket, or LTTB with extrema). Don't
just take each bucket's close, which hides spikes.

### 6. One call per event (nice to have)

The chart makes one history call per outcome (3 for a match, plus 3 more for the opening/high/low figures). A single
`GET /lobby/events/:id/history?range=&book=` returning every outcome's series, on the same timestamps, would halve the
calls and keep the lines in step:

```json
{
  "eventId": "…",
  "book": "reference",
  "source": "polymarket",
  "unit": "PROBABILITY",
  "series": [
    { "marketId": "…", "outcomeId": "…", "candles": [ … ], "historyStartsAt": "…", "lastUpdatedAt": "…", "stale": false }
  ]
}
```

### 7. Live updates and retention

- The non-Live ranges refetch every 30 s today. If you'd rather push price changes on the existing lobby stream, send
  `{ marketId, outcomeId, at, price }` and the chart will append it. Every point needs a stable `at` so a reconnect
  doesn't duplicate or reorder points (the frontend dedupes on `outcomeId + at`).
- Please agree how long we keep 1-minute data and how long we keep coarser data. Product asked for this before
  development.

### 8. Readable team names

Product wants "Villa / Draw / Leeds", like Polymarket. We show "Aston Villa" and "Leeds United" (the name without
"FC"), because `teams[].shortName` is empty or a 3-letter code. If the feed has a real short name (Polymarket's team
data does), please put it in `teams[].shortName`, and the chart uses it as is.

## P2: market information

### 9. Volume

The event page shows one "Vol." figure: the sum of `market.volume`, labelled in naira. Product wants SantiBet's own
activity and any external volume kept apart. Please tell us what `market.volume` is today, and add:

| Field | Meaning |
|---|---|
| `matchedVolume` | SantiBet Exchange matched volume, all time, in kobo. Each matched trade counted once, not once per side. |
| `matchedVolume24h` | The same, last 24 hours. |
| `externalVolume` | The external market's volume, in its own currency. |
| `externalVolumeCurrency` | e.g. `USD`. |
| `externalVolumeSource` | e.g. `polymarket`. |

Return `null` where a figure isn't available, never 0. The frontend will show "SantiBet volume" and "Polymarket volume
(external)" separately, and "Unavailable" for nulls. Volume needs to reconcile with matched trade records for UAT.

### 10. Opening / high / low / 24h

The frontend works these out from history: opening is the first observation; high and low across the history plus the
current price; 24h movement in points against the value 24 hours ago. When history doesn't reach back far enough it
shows "Unavailable". Nothing extra is needed, unless you'd rather compute them server-side once item 5 lands.

## Not changing

Bets, the bet slip, net odds, fees and payouts. The odds toggle only re-labels the chart (100 ÷ chance, marked
indicative). Actual odds still come from the betting engine.

## To agree before you start

1. The `book` values and the `source` values.
2. Range vs from/to, and the point budget.
3. The stale threshold per source, the refresh cadence and retention.
4. Rough dates, so Victory can plan UAT.

## When you're done

Send me a response doc (e.g. `MARKET_GRAPH_BACKEND_RESPONSE.md`) that covers every item above, numbered the same
(1–10), so I can wire the frontend without guessing. For each item:

- **Status:** done, partly done, or not doing (and why).
- **What changed:** endpoints, parameters and response fields, with a real example response from the API, not a
  hand-written one.
- **Decisions:** the values you chose. In particular:
  - the `book` and `source` values;
  - range vs from/to, and the point budget;
  - the stale threshold per source, the refresh cadence and retention;
  - which price `outcome.price` is, and which one the labels should show.
- **Findings:** for items 1 and 2, what you found for Villa v Leeds (candle counts, `at` range, whether values
  change, unrounded prices and timestamps) and what you fixed.
- **Not available:** anything the chart must keep showing as "Unavailable" (e.g. House history, a volume figure).
- **Where it's deployed:** which environment, so I can test against it.
