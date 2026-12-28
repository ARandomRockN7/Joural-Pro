# Journal Context Assistant acceptance checks

The two JSON files describe normalized synthetic records for the application. They contain illustrative captions and voice transcripts. There are no real photographs, audio recordings or location histories. Test provider-specific formats separately.

## 1. Reconstruct a normal day

Load [the ordinary day](samples/ordinary-day.json). The selected date is June 18, 2026 in America/Los_Angeles.

- Include the 8:57 a.m. visit estimate, the 9 a.m. calendar plan, the 9:12 a.m. photo record and the 9:44 a.m. voice note. Suggest an association while keeping the sources distinct.
- Allow the user to reject the association. Refresh and import again. The rejection must persist for this saved draft.
- The planned print request has no completion evidence. The scan-filing task was completed at 6:05 p.m. local time, even though its UTC date is June 19. The photo exactly at the following midnight belongs to June 19.
- Select only the dictated text and clean up filler. An acceptable entry reads “I looked at both sketches. I liked the quieter one. I still want to see it printed.” Preserve the unresolved choice. Do not add a meeting attendee, an order or a lesson.
- Export the selected entry. Confirm no unselected captions, place labels, private identifiers, exact coordinates or reflection prompts are present.

## 2. Test the clock change

Load [the clock-change day](samples/clock-change.json). Use November 1, 2026 in America/Los_Angeles. The import starts at 07:00 UTC on November 1 and ends just before 08:00 UTC on November 2.

| Record | Expected result |
| --- | --- |
| p0 | Exclude. One second before the day begins. |
| p1, p2 | Retain both in UTC order. Show 1:30 a.m. twice, distinguishing UTC−07 and UTC−08. |
| c1 | Cancelled. Available as supporting context only. |
| v1 | The writer went to the studio and remains uncertain. Neither meeting attendance nor a successful pickup is established. |
| p3 | Include. Last second of the selected date. |
| p4 | Exclude. First second of the next date. |

After two imports there are four active records and one cancelled record. Export v1 alone. The entry should retain the author's uncertainty and omit the cancelled meeting and all photos.

## 3. Read an actual calendar format

In a fresh session, import [the sample calendar](samples/sample.ics) for June 18, 2026 in America/Los_Angeles. A late event began June 17 at 11:45 p.m. and ends June 18 at 12:15 a.m. Include the overlap. Keep the all-day reminder on June 18. The cancelled appointment stays out of the active timeline. Reimporting must be safe.

## 4. Check privacy and resilience

- Turn off a connector. Keep other records and the editor available. Distinguish “source unavailable” from “no records.”
- Deny microphone permission. Verify that typing, transcript paste and audio upload still work.
- Try an undated local photo and an export with an unknown schema. Ask for clarification instead of silently assigning a date or discarding records.
- Delete a saved test draft. Confirm a second signed-in session loses access and that temporary files are removed according to the stated policy. Verify that the original source files still exist.
- Test any proposed Day One ZIP in a disposable journal. Record the platform, date behavior, attachment count and duplicate behavior. A valid ZIP alone does not prove import compatibility.

## Integration references

- [Microsoft Graph calendarView](https://learn.microsoft.com/en-us/graph/api/calendar-list-calendarview?view=graph-rest-1.0)
- [Google Photos selection flow](https://developers.google.com/photos/picker/guides/get-started-picker) and [authorization scopes](https://developers.google.com/photos/overview/authorization)
- Google Maps Timeline export for [iOS](https://support.google.com/maps/answer/6258979?co=GENIE.Platform%3DiOS&hl=en) and [Android](https://support.google.com/maps/answer/6258979?co=GENIE.Platform%3DAndroid&hl=en)
- [Day One JSON import and example file](https://dayoneapp.com/guides/import-export/importing-data-from-json-files/)
