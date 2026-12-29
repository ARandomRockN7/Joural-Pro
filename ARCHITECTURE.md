# Architecture

```mermaid
flowchart LR
  picker[Date and time zone] --> window[Local midnight window]
  files[JSON ICS photos text] --> preview[Import preview]
  preview --> filter[Browser day filter]
  filter --> timeline[Timeline and associations]
  window --> timeline
  timeline --> writer[Scratch notes and cleanup]
  writer --> export[Selected handoff for Day One]
  writer --> session[Session draft]
  writer --> api[Private draft API]
  api --> db[(Postgres or local PGlite)]
```

## Day bounds

Each local midnight is computed in the selected IANA zone. The day is `[start, next midnight)`. Timed calendar events are included when they overlap that interval. All-day events use the calendar date. Repeated local hours stay distinct because original UTC instants are kept.

## Evidence

Calendar items are plans. Photos do not prove attendance. Associations start as suggestions. Rejections and corrections are stored on the draft so refresh and reimport keep them.

## Storage

Session drafts stay in `sessionStorage`. Cloud drafts go through `/api/drafts`, require the published app identity, and expire. Temporary rows are removed on cleanup. Original user files are never deleted by the app.

## Connectors

This release reads supplied samples and local files, including phone Timeline exports. Timeline files are parsed in the browser and filtered to the selected local day. Coordinates stay on device. World events come from Wikipedia’s dated current-events page and are labeled public context. Outlook Graph, Google Photos Picker, Notion, and a verified Day One ZIP are follow-on integrations and are marked unavailable.
