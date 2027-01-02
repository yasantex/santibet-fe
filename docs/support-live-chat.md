# Customer support — live chat

Live chat is in-house (replaced Chatwoot, 2026-11). Backend reference:
`santibet-be/docs/SUPPORT_LIVE_CHAT.md`.

| Channel | What it is | Transport |
|---|---|---|
| **Live chat** | Floating launcher → chat panel (full screen on phones), also opened from the Help Center, Contact page, suspended banner and `SUPPORT_REPLY` notifications | `/support/chat/*`, live over `/notifications/stream` |
| **Report an issue** | Structured ticket (category, description, reference, page/market context) | `POST /support/reports` — opens a conversation the player continues in chat |

## Code

- `src/support/SupportProvider.tsx` — panel open state, badge (`useChatSummary`), deep links (`?support=chat` / `?support=<conversationId>`).
- `src/support/useChatThread.ts` — one conversation: load, older pages, optimistic sends with `clientMessageId` (retry-safe), live merge, read receipts, typing pings, polling fallback when the stream is down.
- `src/components/support/ChatPanel.tsx` — thread, history, resolved/rating bar, signed-out state.
- `src/data_layer/supportChat.ts` — API calls + query keys.
- `src/data_layer/notificationStream.tsx` — `support_message` / `support_typing` / `support_conversation` events → `subscribeToSupport`.

## Menu bot

`GET /support/chat` → `newChat` says who answers a new chat: `BOT` (default),
`AI` or `PEOPLE`. For `BOT` the panel shows "Chat with us" instead of a text
box. The bot's messages have `sender: "ASSISTANT"` and `options` (buttons);
only the newest message shows them. A tap sends the label as the message with
the button's id in `context.menuOptionId`. While `menuBotState` is `ACTIVE`
there is no text box; on `DONE` (handed to an agent, an agent replied, or
resolved) it becomes a normal chat. The state arrives on `support_conversation`
events.

## AI assistant

When the backend's `support-assistant` flag is on, new chats are answered by
the AI assistant first (`GET /support/chat` → `assistant: { enabled, name }`).
Its messages have `sender: "ASSISTANT"` and show an "AI assistant" tag; while
a chat's `assistantState` is `ACTIVE` the panel shows "You're chatting with
Santi…". "Talk to a person" (`POST /support/chat/conversations/:id/handoff`)
joins it once the conversation's `canAskForPerson` is true (backend PR #495):
the AI offers a person, or the back-office setting
`support-assistant.person-after-replies` (3) is reached. On a backend that
doesn't send the field, the panel counts 3 AI replies itself. With the
`support-handoff-waits-for-ai` switch on, asking too early returns
`409 ASSISTANT_STILL_HELPING`: the panel says the AI is still helping and hides
the button. Turn that switch on only once the app version that reads
`canAskForPerson` is live.
See `SUPPORT_AI_HANDOFF_BACKEND_REQUEST_2026-12-30.md`.
`support_conversation` stream events carry the new `assistantState`, so the bar
disappears the moment a person takes over.

No env vars are needed: chat is always on for signed-in players. Signed-out
players are asked to sign in, or sent to `/contact-us`.
