# Request: let the AI decide when a chat needs a person (30 Dec 2026)

**From:** frontend. **For:** backend.

**What support wants:** players ask for a person before the AI has tried. In chat SB-10364 the player sent "My deposit hasn't arrived" and the chat was with an agent within a minute. The way to a person should open only once the AI has run out of ways to help, and the AI should make that call.

**Why the backend:** the app can hide a button, but it can't judge whether the AI has tried everything. It also can't change what the AI does when a player types "agent", or stop a direct call to the handoff endpoint.

## 1. New field: `canAskForPerson`

A boolean on the player's conversation object, everywhere it is returned:

- `GET /support/chat` (`active`)
- `GET /support/chat/conversations` and `/conversations/:id`
- `POST /support/chat/messages` (`conversation`)
- `POST /support/chat/conversations/:id/handoff`
- the `support_conversation` stream event, sent when the value changes

| Value | Player sees |
|---|---|
| `false` | "You're chatting with Santi, our AI assistant", with no button |
| `true` | The same line, with **Talk to a person** |

- It starts `false` on a new AI chat, and only matters while `assistantState` is `ACTIVE`.
- Once `true`, keep it `true` until the chat is resolved, so the button doesn't come and go.
- If an agent hands the chat back to the AI, set it to `true`. The player has already needed a person once.

## 2. When the AI should set it to `true`

When it has genuinely tried and the player still isn't helped. For example:

- it has looked up the player's own details (the deposit, withdrawal, bet or verification) and explained the result, and the player says that doesn't solve it
- it has asked for the details it needs and still can't find the answer
- it is repeating itself

Please also add a safety net that doesn't rely on the AI's judgement: `true` after a set number of AI replies, as a setting ops can change. We suggest 3.

## 3. When the player types "agent" or "talk to a human"

Today we believe this hands over straight away (`PLAYER_ASKED`). Instead:

1. **First time, before the AI has tried:** it says it can bring in the team, and asks for or looks up what it needs to help first.
2. **If the player asks again:** hand over. Nobody should have to ask three times.

## 4. Always hand over straight away

These must not wait for the AI to run out of options:

| `handoffReason` | Why |
|---|---|
| `SENSITIVE` | Gambling harm or wellbeing |
| `SECURITY` | Account security or possible fraud |
| `COMPLAINT` | A complaint or dispute |
| `NEEDS_ACTION` | Only staff can do it |
| `ASSISTANT_ERROR` | The AI failed to reply |
| `REPLY_LIMIT` | The AI reached its reply limit |

`CANNOT_HELP` stays as it is: the AI has decided it can't answer, so it hands over itself.

## 5. The handoff endpoint

`POST /support/chat/conversations/:id/handoff` while `canAskForPerson` is `false`: return `409` with code `ASSISTANT_STILL_HELPING` and leave the chat with the AI.

**Release this check last.** Until `canAskForPerson` is being sent, the app shows the button by its own rule (section 6), and those requests must still work.

## 6. What the app does now

- **Player app:** reads `canAskForPerson` when it's there. Until then, it shows the button after 3 AI replies. No app release is needed when you add the field.
- **Back office, blank AI messages:** this was a frontend dark-mode bug (near-white text on a pale bubble) and is fixed. The API already returns the AI's messages, so nothing is needed from you.

## 7. Please check: status after a handoff

SB-10364 had been handed over a minute earlier, but showed **Waiting on player** (`PENDING`). If an agent had already replied, that's right. If not, a handed-over chat should be `OPEN`: the desk's default "Open" list only asks for `status=OPEN`, so agents could miss it.

## 8. Decision needed: the menu bot

This request covers the AI only. The menu bot also offers "Talk to an agent" on its menus. If support wants the same rule there, tell us which topics should hold it back.

## Acceptance checks

1. New AI chat, "My deposit hasn't arrived": `canAskForPerson` is `false`, and the AI looks up the deposit.
2. The player says it still isn't solved after the AI has tried: it turns `true`, and a `support_conversation` event carries it.
3. "Agent" as the first message: the AI tries first. Asked again: handed over with `PLAYER_ASKED`.
4. A message about gambling harm: handed over at once with `SENSITIVE`.
5. The AI fails to reply: handed over with `ASSISTANT_ERROR`, never left waiting.
6. Handoff endpoint while `false`: `409 ASSISTANT_STILL_HELPING`, and the chat stays with the AI.
