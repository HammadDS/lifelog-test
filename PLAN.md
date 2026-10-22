# Lifelog plan

## What it is

A journal you keep by talking. The conversation is the main screen: the user tells it about his day. It remembers, asks follow-ups, writes the day's entry, and notices when something drops off.

Buddy first, helper only when asked.

## Architecture

```
Signals (maps, search, calendar)
        |
        v
Interest extractor  ->  Profile store
        |                    ^
        v                    |
Trigger engine  -->  Conversation (LLM)
        |                    |
        v                    v
   Notification         Engagement log
```

## Data model

Four tables. That's the whole thing.

**interests**
```
id, name, source, confidence, first_seen, last_confirmed,
last_mentioned, status (active | fading | dropped)
```

**facts**
```
id, interest_id, key, value, learned_at
```
His favourite shot. The player he likes. His backhand is weak. Free text keys - don't build a taxonomy.

**conversations**
```
id, started_by (user | bot), trigger_reason, transcript, at
```

**engagement**
```
conversation_id, replied (bool), reply_length, session_seconds
```
This is what tells you if the bot is working. Without it you're guessing.

## Signal handling

Weight by commitment, not volume:

| Source | Weight | Why |
|---|---|---|
| User said it | 1.0 | He told you directly |
| Calendar (repeated block) | 0.8 | Committed time |
| Maps (repeated visit) | 0.7 | Actual behaviour |
| Calendar (one-off) | 0.3 | Could be anything |
| Search history | 0.2 | Noisy as hell |

An interest needs 0.6 combined confidence before the bot mentions it. One search doesn't make a hobby.

Run extraction nightly, not live. No reason to be real-time.

## The decay check

The pruning mechanism. Runs daily:

```
for each interest where status = active:
    days = now - last_confirmed
    if days > threshold(interest):
        queue a check-in
```

Threshold scales with how often he does it. Weekly activity -> check at 14 days. Monthly -> check at 60.

Three outcomes when he answers:
- "Yeah, been busy" -> refresh `last_confirmed`, stay active
- "I just tried it once" -> mark dropped, never ask again
- No reply, twice -> mark fading, stop asking

Anything marked dropped stays dropped. That's the whole point.

## Trigger engine

Build this before the LLM. Four trigger types:

**Follow-up** - he mentioned something with a future edge ("match on Saturday", "starting a course"). Set a reminder, ask after.

**Decay check** - as above.

**External hook** - something he cares about is happening. His player has a match. A tournament's on. Needs a fetch job per interest type. Start with one, see if it lands.

**Nothing happened** - he's been quiet for days. Low-priority, open-ended. "How's the week going?"

Budget: one proactive message a day, plus a look back at the week on Saturdays. Hard cap. Spend it in that order -
follow-ups first, then quiet interests, "nothing happened", and an evening check-in last.

If a trigger can't name its reason in one sentence, it doesn't fire.

## Conversation

Two modes, one interface.

**User opens the app** - he dumps whatever. The bot listens, pulls out facts, asks at most one follow-up. Doesn't interrogate. Doesn't summarise back at him.

**Bot opens** - one question, tied to one trigger. If he replies, it's a conversation. If not, drop it.

Never cite the source. "Do you still play table tennis?" not "I noticed in your search history..." Same knowledge, no surveillance smell.

## Boring Tuesday

The retention problem. He opens the app when there's something waiting.

After every conversation, generate one open thread - a follow-up the bot owes him. He said his backhand is weak; the thread is "ask how the backhand's going". Show it as a badge on the app icon.

One thread at a time. A list of five is homework.

## Helper mode

Reactive only. He asks, it does. Finds a court, checks a schedule, adds a calendar entry.

Never volunteers. A friend who keeps offering to fix things is a nag.

## Build order

1. Chat screen + conversation storage. User-initiated only, no signals.
2. Fact extraction from what he types. Profile builds from conversation alone.
3. Follow-up triggers + open thread badge.
4. Decay checks.
5. Calendar. Then maps. Search history last, if ever.

Steps 1-3 are the product. If they don't hold attention, the signals won't save it.

## Journal

Borrowed from the journaling apps people already use, fitted around Buddy:

- **Daily entry** (Day One). Buddy writes it from the day's chat, in his voice. If he edits it, it's his; Buddy never overwrites it.
- **Mood + activities** (Daylio). One tap, five moods. Interests from memory show up as activities to pick.
- **Calendar, streak, year of moods** (Day One, Daylio). One square per day.
- **Morning and evening prompts** (Five Minute Journal). Grateful for, what would make today great, good things, what could be better. Plus one daily prompt that starts a chat.
- **Weekly look back** (Rosebud, Reflectly). Buddy reads the week: themes, mood, wins, what to carry forward.
- **Mood insights** (Buddy's own). Average mood on days with each activity vs without. Needs 3+ days of each before it says anything.

Buddy sees today's mood and prompt answers, so the chat can use them.

- **On this day** (Day One). The same date a week, a month and one to five years ago.
- **Search + tags** (Day One). Every entry, prompt answer and chat. Activities double as tags; filter by tag or mood.
- **Passcode lock** (Penzu, Day One). 4 to 8 digits, checked by the backend on every request, photos included. Five wrong tries pause it for five minutes. Locks again when the browser closes. No email yet, so a forgotten passcode can't be reset; sign-in fixes that.
- **Photos on entries**. Six a day. Re-encoded on upload: at most 2000px, no EXIF, so no GPS location leaks.

## Accounts, chats, notifications (built)

- Real accounts: email + password, verification, password reset, JWT access + rotating refresh tokens, device list.
- Many chats instead of one endless thread; Lifelog titles each one.
- Voice notes: talk up to one minute, the words land in the message box to check before sending. Self-hosted
  Whisper (faster-whisper, `small`, CPU) on the backend; the audio is never stored.
- The trigger engine is live as a Notifications tab: follow-ups first, then checks on quiet interests, then a hello
  after a quiet spell, an evening check-in when nothing is written yet. One a day plus a Saturday look back at the
  week, a reason each, two ignored checks mark an interest as fading.
- Next: push notifications (web push or the app), with the trigger engine moved to a scheduled worker.

## How you know it's working

- Does he open it without a notification?
- After the bot asks, does he reply with more than three words?
- Do dropped interests stay dropped?

Track those three from day one. Everything else is vanity.

## The one that bites

Every proactive message spends trust you can't get back. One a day, each one able to justify itself in a sentence. The moment it sends a message that could have been a push notification from any app, he mutes it - and a muted standalone app is a deleted one.
