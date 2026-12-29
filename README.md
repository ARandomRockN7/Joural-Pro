# Journal Pro

Private day reconstruction and writing for Day One. This first release opens to a date, time zone, and chronological timeline, then lets you dictate or type what happened.

## Run

```bash
npm install
npm test
npm run dev
```

Open `http://127.0.0.1:3000`. No separate backend process is required beyond the Next.js app. Cloud drafts use Postgres when `DATABASE_URL` is set, and a local PGlite database otherwise.

## First-release workflow

1. Pick a date and time zone. Defaults follow the device, and can be changed for travel.
2. Load the synthetic samples, or import local JSON, photos, an `.ics` file, a phone Timeline export, or pasted text.
3. Review the import preview. Uncertain timestamps stay flagged.
4. Include only the items that should appear in the entry.
5. Save a session draft or a private cloud draft, then copy or download Markdown.

Demo samples live in `samples/` and `public/samples/`. They are synthetic and stay separate from personal imports.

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
