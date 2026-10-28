# To do

Usability gaps to build later, from the review on 2026-10-25. Decisions already made are noted.

## Users

- [ ] Choose when the check-in comes. Today it is fixed: one question a day, the evening one from 7 pm
      (`notify.CHECK_IN_FROM`).
- [ ] Faster voice notes. Decided: any OpenAI-style transcription API (Groq, OpenAI, OpenRouter) when a key is set,
      today's local Whisper when not.
- [ ] Import old journals: Day One JSON, plain text and Markdown files. Export exists (`/me/export`), import doesn't.
- [ ] Google Calendar. Decided: Google sign-in (OAuth). Needs a Google Cloud app, and Google's review before public
      use. Events show on their day and reach the chat; repeated ones count toward interests (PLAN.md weights: 0.8
      for a repeated block, 0.3 for a one-off).
- [ ] Offline: open the app and read recent days without signal; messages and voice notes wait, then send when back
      online.

## Parked

- Urdu screens: the audience is English for now. Urdu recall is also weaker than English (`recall.py`).
- Maps: Google Timeline lives only on the phone now, with no API.
- Push notifications on real Android phones and iPhones (tested only in desktop Firefox so far).
- A Play Store / App Store wrapper (TWA).
