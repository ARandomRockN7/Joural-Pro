# Journal Pro

Gather one day of context for Day One. Pick a date, pull in what happened, then copy or download the selected notes. The writing pane is a scratchpad, not the journal.

## Run

```bash
npm install
npm test
npm run dev
```

Open `http://127.0.0.1:3000`. No separate backend process is required beyond the Next.js app. Cloud drafts use Postgres when `DATABASE_URL` is set, and a local PGlite database otherwise.

## First-release workflow

1. Pick a date and time zone. Defaults follow the device, and can be changed for travel.
2. Import a phone Timeline export, calendar, photos, or notes. Samples stay available for a dry run.
3. Uncertain timestamps stay flagged for review. Recognized imports go straight onto the day.
4. Include only the items that should go to Day One. Name any Timeline visit that arrived without a place.
5. Copy or download Markdown. The handoff keeps the scratch notes and the included items. Session and cloud drafts remain available.

Demo samples live in `samples/` and `public/samples/`. They are synthetic and stay separate from personal imports.

## Design

Journal Pro uses the Editorial skill. The interface reads tokens from `design/skills/editorial/DESIGN.md`. Later interface work should follow `design/skills/editorial/SKILL.md`. The other files under `design/` are shared design collections, not a Journal Pro-only restyle.

## Checks

`npm test` runs the acceptance checks from `samples/TESTS.md`, plus time-zone and import tests.

## Privacy

- Imported files are filtered in the browser to the chosen day when practical.
- Coordinates are not sent to an external map unless you consent, and this release still does not load third-party tiles.
- Draft APIs send `Cache-Control: private, no-store`.
- Cloud drafts are keyed to the signed-in viewer, expire after the retention window, and can be deleted.
- Day One ZIP export is not offered as verified. Copy and Markdown are the supported handoff.

## Configuration

Copy `.env.example`. Do not commit secrets. Optional `OPENAI_API_KEY` enables the transcription adapter after explicit consent.

## Gaps

Outlook, Google Photos Picker, Notion tasks, and a tested Day One ZIP are follow-on work. Phone Timeline exports can be imported and filtered to the selected day. See `ARCHITECTURE.md`.
