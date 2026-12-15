# Request: filter lobby events by bet type (11 Dec 2026)

**From:** frontend. **For:** backend.

**What we want:** tabs on the market and category pages (All · vs SantiBet · Exchange · Pool) that show only events you can bet on in that way. We need the lobby endpoints to filter by bet type, the way `GET /bets` already does.

**Why the backend:** every lobby market already returns `betTypes`, so the app could filter on its own, but only within the pages it has loaded. Those pages are cursor-paged, so a tab would come back half-empty or empty while matching events sit on later pages, and "Load more" would act strangely. This would be worst for Exchange, where few markets qualify. The filter has to be applied before paging.

## 1. A new `betType` parameter

Add **`betType`** to:

| Endpoint | Used for |
|---|---|
| `GET /lobby/events` | Markets dashboard, category pages, league pages |
| `GET /lobby/live` | Live page |

Values are lowercase, matching the `betType` filter on `GET /bets`:

| Value | Keeps events with at least one market whose `betTypes` includes |
|---|---|
| `house` | `HOUSE` |
| `exchange` | `EXCHANGE` |
| `pool` | `POOL` |
| `fixed_odds` | `FIXED_ODDS` |

- **No `betType`:** works as today.
- **It works with the existing filters:** `category`, `league`, `status`, `live`, `featured`, `q`, `sort`, `limit`, `cursor`. Paging and sorting apply after the filter.
- **The same rules as `betTypes`:** an event counts only if one of its markets takes that kind of bet *right now*. So `exchange` is empty while the Exchange is off, and `pool` and `fixed_odds` are empty after the cutover. A market with empty `betTypes` (no new bets) never matches.
- **An unknown value:** `400` with the usual validation error. We'd rather see the mistake than get every event back.

## 2. Which markets come back inside a matching event

**Our preference:** with `betType` set, each event's `markets` lists only the markets that match. On the Exchange tab, a football match would show its Exchange lines and not its House-only ones.

If that's costly, returning all of the event's markets is fine: we can hide the others using each market's `betTypes`. Tell us which way you go.

## 3. Which tabs to show (nice to have)

We'd like to hide a tab that would be empty, such as Exchange while it's switched off. Either of these works for us:

- a count per bet type on `GET /lobby/categories`, for example `"betTypeCounts": { "house": 412, "exchange": 38, "pool": 0, "fixed_odds": 0 }`; or
- a small `GET /lobby/bet-types` that returns the kinds of bet currently on offer: `["HOUSE", "EXCHANGE"]`.

Without either, we'll show the House and Exchange tabs whenever they're switched on, and drop Pool and Fixed odds once pools are retired.

## Out of scope

- **Combo:** a combo is a type of bet, not something a market offers, so it doesn't belong in this filter. If you add a "can go in a combo" flag to markets one day, it could become `betType=combo` here.
- **`GET /lobby/home`** and **`GET /lobby/search`:** no change needed for now.

## Example

```
GET /lobby/events?category=football&betType=exchange&sort=most_bets&limit=20
```

```json
{
  "data": [
    {
      "id": "…",
      "title": "Arsenal vs Chelsea",
      "markets": [
        { "id": "…", "title": "Match Winner", "betTypes": ["HOUSE", "EXCHANGE"], "outcomes": [ … ] }
      ]
    }
  ],
  "cursor": "…"
}
```

## Frontend once it ships

The tabs go on the markets dashboard and category pages, pass `betType` through to the existing events query, and reset to the first page whenever the tab changes. That's a small change for us once the parameter is live on staging.
