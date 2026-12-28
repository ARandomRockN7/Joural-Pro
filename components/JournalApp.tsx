"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_SOURCES, describeDayState } from "@/lib/connectors";
import { DAYONE_EXPORT_STATUS } from "@/lib/dayone";
import { buildExport, REFLECTION_PROMPTS } from "@/lib/export";
import { associationLabel, evidenceNote } from "@/lib/group";
import { parseIcs } from "@/lib/import/ics";
import { parseNormalizedJson, looksLikeNormalizedJson } from "@/lib/import/json";
import { recordFromPhotoMeta } from "@/lib/import/photo-meta";
import { detectTimelineExport, looksLikeTimeline } from "@/lib/import/timeline";
import { mergeRecords } from "@/lib/merge";
import {
  activeTimeline,
  contextRecords,
  emptyDraft,
  reconstructDay,
} from "@/lib/reconstruct";
import {
  addCalendarDays,
  deviceLocalDate,
  deviceTimeZone,
  formatLocalTime,
  recordInstant,
} from "@/lib/time";
import { cleanDictation } from "@/lib/transcript";
import type { DayDraft, ImportIssue, JournalRecord, SourceStatus } from "@/lib/types";

const STORAGE_KEY = "journal-pro-session";
const ZONES = [
  "America/Los_Angeles",
  "America/Denver",
  "America/Chicago",
  "America/New_York",
  "UTC",
  "Europe/London",
  "Asia/Tokyo",
];

type HistorySnap = Pick<
  DayDraft,
  | "records"
  | "associations"
  | "corrections"
  | "rejectedAssociationIds"
  | "confirmedAssociationIds"
  | "hiddenIds"
  | "selectedIds"
  | "outline"
  | "body"
>;

export function JournalApp() {
  const [date, setDate] = useState("2026-06-18");
  const [timeZone, setTimeZone] = useState("America/Los_Angeles");
  const [draft, setDraft] = useState<DayDraft>(() => emptyDraft("2026-06-18", "America/Los_Angeles"));
  const [sources, setSources] = useState<SourceStatus[]>(DEFAULT_SOURCES);
  const [issues, setIssues] = useState<ImportIssue[]>([]);
  const [preview, setPreview] = useState<JournalRecord[]>([]);
  const [mobilePane, setMobilePane] = useState<"timeline" | "write">("timeline");
  const [mapConsent, setMapConsent] = useState(false);
  const [history, setHistory] = useState<HistorySnap[]>([]);
  const [metrics, setMetrics] = useState<{ timelineMs?: number; draftMs?: number }>({});
  const [micState, setMicState] = useState("Microphone idle");
  const [viewer, setViewer] = useState("Checking sign-in…");
  const [storage, setStorage] = useState<"session" | "cloud">("session");
  const [exportText, setExportText] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const started = useRef(performance.now());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const localDate = deviceLocalDate();
    const localZone = deviceTimeZone();
    const saved = sessionStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as { date: string; timeZone: string; draft: DayDraft };
      setDate(parsed.date);
      setTimeZone(parsed.timeZone);
      setDraft(parsed.draft);
    } else {
      setDate(localDate);
      setTimeZone(localZone);
      setDraft(emptyDraft(localDate, localZone));
    }
    setReady(true);
    fetch("/api/me")
      .then((res) => res.json())
      .then((data) => setViewer(data.signedIn ? `Signed in as ${data.name || "viewer"}` : "Session only"))
      .catch(() => setViewer("Session only"));
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ date, timeZone, draft }));
  }, [date, timeZone, draft, ready]);

  const day = useMemo(
    () =>
      reconstructDay({
        date,
        timeZone,
        incoming: [],
        existing: draft.records,
        corrections: draft.corrections,
        rejectedAssociationIds: draft.rejectedAssociationIds,
        confirmedAssociationIds: draft.confirmedAssociationIds,
      }),
    [date, timeZone, draft.records, draft.corrections, draft.rejectedAssociationIds, draft.confirmedAssociationIds],
  );

  const timeline = activeTimeline(day.dayRecords);
  const context = contextRecords(day.dayRecords);
  const dayState = describeDayState({ recordCount: timeline.length, sources });

  function snapshot() {
    setHistory((items) => [
      ...items,
      {
        records: draft.records,
        associations: draft.associations,
        corrections: draft.corrections,
        rejectedAssociationIds: draft.rejectedAssociationIds,
        confirmedAssociationIds: draft.confirmedAssociationIds,
        hiddenIds: draft.hiddenIds,
        selectedIds: draft.selectedIds,
        outline: draft.outline,
        body: draft.body,
      },
    ]);
  }

  function undo() {
    const last = history.at(-1);
    if (!last) return;
    setHistory((items) => items.slice(0, -1));
    setDraft((current) => ({ ...current, ...last, updatedAt: new Date().toISOString() }));
  }

  function changeDay(nextDate: string, nextZone = timeZone) {
    setDate(nextDate);
    setTimeZone(nextZone);
    setDraft((current) => ({
      ...emptyDraft(nextDate, nextZone, current.storage),
      records: current.records,
      corrections: current.corrections,
      rejectedAssociationIds: current.rejectedAssociationIds,
      confirmedAssociationIds: current.confirmedAssociationIds,
      hiddenIds: current.hiddenIds,
      selectedIds: current.date === nextDate ? current.selectedIds : [],
      outline: current.date === nextDate ? current.outline : "",
      body: current.date === nextDate ? current.body : "",
      originalDictation: current.date === nextDate ? current.originalDictation : "",
      cleanedDictation: current.date === nextDate ? current.cleanedDictation : "",
      entryDate: nextDate,
      storage: current.storage,
    }));
  }

  function ingest(records: JournalRecord[], nextIssues: ImportIssue[], nextDate = date, nextZone = timeZone) {
    snapshot();
    setIssues(nextIssues);
    setPreview(records);
    setDraft((current) => {
      const merged = mergeRecords(current.records, records);
      const rebuilt = reconstructDay({
        date: nextDate,
        timeZone: nextZone,
        incoming: [],
        existing: merged,
        corrections: current.corrections,
        rejectedAssociationIds: current.rejectedAssociationIds,
        confirmedAssociationIds: current.confirmedAssociationIds,
      });
      return {
        ...current,
        date: nextDate,
        timeZone: nextZone,
        entryDate: nextDate,
        selectedIds: current.date === nextDate ? current.selectedIds : [],
        outline: current.date === nextDate ? current.outline : "",
        body: current.date === nextDate ? current.body : "",
        records: rebuilt.records,
        associations: rebuilt.associations,
        updatedAt: new Date().toISOString(),
      };
    });
    if (!metrics.timelineMs) setMetrics((value) => ({ ...value, timelineMs: Math.round(performance.now() - started.current) }));
  }

  async function loadSample(kind: "ordinary" | "clock" | "ics") {
    setSources((items) => items.map((item) => (item.id === "demo" ? { ...item, state: "loading" } : item)));
    if (kind === "ordinary") {
      setDate("2026-06-18");
      setTimeZone("America/Los_Angeles");
      const raw = await fetch("/samples/ordinary-day.json").then((res) => res.json());
      const result = parseNormalizedJson(raw, {
        date: "2026-06-18",
        timeZone: "America/Los_Angeles",
        source: "demo",
      });
      ingest(result.records, result.issues, "2026-06-18", "America/Los_Angeles");
    } else if (kind === "clock") {
      setDate("2026-11-01");
      setTimeZone("America/Los_Angeles");
      const raw = await fetch("/samples/clock-change.json").then((res) => res.json());
      const result = parseNormalizedJson(raw, {
        date: "2026-11-01",
        timeZone: "America/Los_Angeles",
        source: "demo",
      });
      ingest(result.records, result.issues, "2026-11-01", "America/Los_Angeles");
    } else {
      setDate("2026-06-18");
      setTimeZone("America/Los_Angeles");
      const text = await fetch("/samples/sample.ics").then((res) => res.text());
      const result = parseIcs(text, { date: "2026-06-18", timeZone: "America/Los_Angeles" });
      ingest(result.records, result.issues, "2026-06-18", "America/Los_Angeles");
    }
    setSources((items) => items.map((item) => (item.id === "demo" ? { ...item, state: "ready" } : item)));
  }

  async function onFiles(files: FileList | File[]) {
    const list = Array.from(files);
    const collected: JournalRecord[] = [];
    const nextIssues: ImportIssue[] = [];
    for (const file of list) {
      if (file.name.endsWith(".ics") || file.type === "text/calendar") {
        const result = parseIcs(await file.text(), { date, timeZone });
        collected.push(...result.records);
        nextIssues.push(...result.issues);
        continue;
      }
      if (file.name.endsWith(".json") || file.type === "application/json") {
        const raw = JSON.parse(await file.text());
        if (looksLikeNormalizedJson(raw)) {
          const result = parseNormalizedJson(raw, { date, timeZone, source: "local-json" });
          collected.push(...result.records);
          nextIssues.push(...result.issues);
        } else if (looksLikeTimeline(raw)) {
          nextIssues.push(...detectTimelineExport(raw).issues);
        } else {
          nextIssues.push(...parseNormalizedJson(raw, { date, timeZone }).issues);
        }
        continue;
      }
      if (file.type.startsWith("image/")) {
        const meta = await readPhoto(file);
        const parsed = recordFromPhotoMeta(meta);
        if (parsed.record) collected.push({ ...parsed.record, mediaUrl: URL.createObjectURL(file) });
        nextIssues.push(...parsed.issues);
        continue;
      }
      if (file.type.startsWith("audio/")) {
        collected.push({
          id: `audio:${file.name}:${file.lastModified}`,
          type: "audio",
          source: "dictation",
          fingerprint: `audio:${file.name}:${file.size}`,
          original: { name: file.name, size: file.size },
          title: file.name,
          mediaName: file.name,
          mediaUrl: URL.createObjectURL(file),
          at: new Date().toISOString(),
          missingOffset: false,
          uncertainTimestamp: false,
          cancelled: false,
        });
      }
    }
    ingest(collected, nextIssues);
  }

  function confirmPreview() {
    setPreview([]);
  }

  function toggleSource(id: SourceStatus["id"]) {
    setSources((items) =>
      items.map((item) =>
        item.id === id
          ? { ...item, enabled: !item.enabled, state: item.enabled ? "unavailable" : "ready" }
          : item,
      ),
    );
  }

  function rejectAssociation(id: string) {
    snapshot();
    setDraft((current) => ({
      ...current,
      rejectedAssociationIds: [...new Set([...current.rejectedAssociationIds, id])],
    }));
  }

  function confirmAssociation(id: string) {
    snapshot();
    setDraft((current) => ({
      ...current,
      confirmedAssociationIds: [...new Set([...current.confirmedAssociationIds, id])],
    }));
  }

  function hideRecord(id: string) {
    snapshot();
    setDraft((current) => ({
      ...current,
      hiddenIds: [...new Set([...current.hiddenIds, id])],
      records: current.records.map((record) => (record.id === id ? { ...record, hidden: true } : record)),
    }));
  }

  function includeRecord(id: string) {
    setDraft((current) => ({
      ...current,
      selectedIds: current.selectedIds.includes(id)
        ? current.selectedIds.filter((item) => item !== id)
        : [...current.selectedIds, id],
      outline: current.selectedIds.includes(id)
        ? current.outline
        : `${current.outline}${current.outline ? "\n" : ""}- ${labelFor(current.records.find((record) => record.id === id))}`,
    }));
  }

  function correctPlace(id: string, place: string) {
    snapshot();
    setDraft((current) => ({
      ...current,
      corrections: [...current.corrections.filter((item) => item.recordId !== id), { recordId: id, place }],
    }));
  }

  function clarifyTime(id: string, at: string) {
    snapshot();
    setDraft((current) => ({
      ...current,
      corrections: [...current.corrections.filter((item) => item.recordId !== id), { recordId: id, at }],
      records: current.records.map((record) =>
        record.id === id ? { ...record, at, uncertainTimestamp: false, missingOffset: false } : record,
      ),
    }));
  }

  function applyCleanup() {
    const original = draft.originalDictation || draft.body;
    const { cleaned } = cleanDictation(original);
    setDraft((current) => ({ ...current, originalDictation: original, cleanedDictation: cleaned, body: cleaned }));
    if (!metrics.draftMs) setMetrics((value) => ({ ...value, draftMs: Math.round(performance.now() - started.current) }));
  }

  function exportSelected(format: "text" | "markdown") {
    const ids = draft.selectedIds;
    const text = buildExport(
      { ...draft, records: day.dayRecords, entryDate: date },
      {
        includeIds: ids,
        includeMedia: false,
        includeCoordinates: false,
        includeSourceIds: false,
        format,
      },
    );
    setExportText(text);
    return text;
  }

  async function saveCloud() {
    const payload = { ...draft, date, timeZone, storage: "cloud" as const };
    const response = await fetch("/api/drafts", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: payload.id.replace("session:", "cloud:"), payload }),
    });
    if (!response.ok) throw new Error("Could not save cloud draft");
    setStorage("cloud");
    setDraft((current) => ({ ...current, storage: "cloud", id: current.id.replace("session:", "cloud:") }));
  }

  async function resumeCloud() {
    const id = `cloud:${date}:${timeZone}`;
    const response = await fetch(`/api/drafts/${encodeURIComponent(id)}`);
    if (!response.ok) return;
    const data = await response.json();
    setDraft(data.payload as DayDraft);
    setStorage("cloud");
  }

  async function deleteCloud() {
    const id = draft.id.startsWith("cloud:") ? draft.id : `cloud:${date}:${timeZone}`;
    await fetch(`/api/drafts/${encodeURIComponent(id)}`, { method: "DELETE" });
    sessionStorage.removeItem(STORAGE_KEY);
    setDraft(emptyDraft(date, timeZone, "session"));
    setStorage("session");
    setExportText("");
  }

  async function startMic() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicState("Microphone unavailable. Type, paste, or upload audio.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (event) => chunks.push(event.data);
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        setMicState("Recording saved locally. Add or paste a transcript. Cloud transcription stays off unless configured and consented.");
      };
      recorder.start();
      setMicState("Recording… press stop by denying or waiting 8 seconds.");
      window.setTimeout(() => recorder.state === "recording" && recorder.stop(), 8000);
    } catch {
      setMicState("Microphone permission denied. Typing, transcript paste, and audio upload still work.");
    }
  }

  return (
    <div className="app" onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
      event.preventDefault();
      if (event.dataTransfer.files.length) void onFiles(event.dataTransfer.files);
    }}>
      <header className="topbar">
        <div className="brand">
          Journal Pro
          <small>Reconstruct one day, then write. Synthetic demo data stays labeled.</small>
        </div>
        <div className="controls">
          <label>
            Date
            <input type="date" value={date} onChange={(event) => changeDay(event.target.value)} />
          </label>
          <label>
            Time zone
            <input list="zones" value={timeZone} onChange={(event) => changeDay(date, event.target.value)} />
            <datalist id="zones">{ZONES.map((zone) => <option key={zone} value={zone} />)}</datalist>
          </label>
          <button onClick={() => changeDay(addCalendarDays(date, -1))}>Previous day</button>
          <button onClick={() => changeDay(deviceLocalDate(), deviceTimeZone())}>Today</button>
          <button onClick={() => changeDay(addCalendarDays(date, 1))}>Next day</button>
        </div>
      </header>

      <div className="banner">
        {viewer}. Session-only drafts stay in this browser. Cloud drafts are private, expire, and need sign-in.
        Day length: {day.windowHours} hours. {DAYONE_EXPORT_STATUS.reason}
      </div>

      <div className={`status ${dayState.kind}`} data-testid="day-state">
        {dayState.message}
        {metrics.timelineMs != null ? ` First timeline ${metrics.timelineMs} ms.` : ""}
        {metrics.draftMs != null ? ` First draft ${metrics.draftMs} ms.` : ""}
      </div>

      <div className="toolbar chips">
        <button className="primary" onClick={() => void loadSample("ordinary")}>Load ordinary day</button>
        <button onClick={() => void loadSample("clock")}>Load clock-change day</button>
        <button onClick={() => void loadSample("ics")}>Load sample calendar</button>
        <button onClick={() => fileRef.current?.click()}>Choose files</button>
        <input
          ref={fileRef}
          type="file"
          multiple
          hidden
          accept="application/json,.json,text/calendar,.ics,image/*,audio/*"
          onChange={(event) => event.target.files && void onFiles(event.target.files)}
        />
        <button onClick={undo} disabled={!history.length}>Undo</button>
      </div>

      <section className="sources">
        <strong>Sources</strong>
        <div className="chips">
          {sources.map((source) => (
            <button key={source.id} onClick={() => toggleSource(source.id)} title={source.detail}>
              {source.label}: {source.enabled ? source.state : "unavailable"}
            </button>
          ))}
        </div>
      </section>

      {(preview.length > 0 || issues.length > 0) && (
        <section className="import-preview" data-testid="import-preview">
          <strong>Import preview</strong>
          <p className="meta">{preview.length} records ready for this day. Originals are preserved.</p>
          {preview.map((record) => (
            <div key={record.fingerprint}>{labelFor(record)}</div>
          ))}
          {issues.map((issue, index) => (
            <p className="issue" key={`${issue.code}-${index}`}>{issue.message}</p>
          ))}
          {day.dayRecords.filter((record) => record.uncertainTimestamp).map((record) => (
            <label key={record.id} className="row">
              Assign time for {record.mediaName || record.id}
              <input type="datetime-local" onChange={(event) => clarifyTime(record.id, new Date(event.target.value).toISOString())} />
            </label>
          ))}
          <button onClick={confirmPreview}>Keep previewed records</button>
        </section>
      )}

      <div className="mobile-switch">
        <button className={mobilePane === "timeline" ? "primary" : ""} onClick={() => setMobilePane("timeline")}>Timeline</button>
        <button className={mobilePane === "write" ? "primary" : ""} onClick={() => setMobilePane("write")}>Write</button>
      </div>

      <div className="workspace">
        <section className="pane timeline-pane" data-pane="timeline" hidden={mobilePane !== "timeline"}>
          <div className="thumbs">
            {day.dayRecords.filter((record) => record.type === "photo").map((record) => (
              <div className="thumb" key={record.id}>{record.caption || record.mediaName || "Photo"}</div>
            ))}
          </div>
          <div className="row">
            <button onClick={() => setMapConsent(false)}>Local map only</button>
            <button onClick={() => setMapConsent(true)}>Allow external map tiles</button>
          </div>
          {day.dayRecords.some((record) => record.place || record.lat != null) && (
            <div className="map" aria-label="Optional map">
              {mapConsent ? (
                <p className="meta">External map tiles would send coordinates. Consent recorded. Tiles stay off until a map provider is configured.</p>
              ) : (
                <p className="meta">Coordinates stay on this device. Places: {[...new Set(day.dayRecords.map((record) => record.place).filter(Boolean))].join(", ") || "none"}</p>
              )}
            </div>
          )}
          <div className="timeline" data-testid="timeline">
            {timeline.map((record, index) => {
              const instant = recordInstant(record);
              const prev = timeline[index - 1];
              const gap = prev && instant && recordInstant(prev) && instant.getTime() - recordInstant(prev)!.getTime() > 2 * 3600000;
              return (
                <div key={record.id}>
                  {gap ? <div className="gap">Gap in the evidence</div> : null}
                  <article className="card" data-record={record.id}>
                    <div className="meta">
                      {record.allDayDate ? `All day ${record.allDayDate}` : instant ? formatLocalTime(instant, timeZone) : "Time needs clarification"}
                      {" · "}
                      {record.type}
                    </div>
                    <strong>{labelFor(record)}</strong>
                    <p className="note">{evidenceNote(record)}</p>
                    {record.place ? (
                      <label>
                        Place
                        <input value={record.place} onChange={(event) => correctPlace(record.id, event.target.value)} />
                      </label>
                    ) : null}
                    <div className="chips">
                      <button onClick={() => includeRecord(record.id)}>{draft.selectedIds.includes(record.id) ? "Included" : "Include"}</button>
                      <button onClick={() => hideRecord(record.id)}>Hide</button>
                    </div>
                  </article>
                </div>
              );
            })}
            {context.map((record) => (
              <article className="card cancelled" key={record.id} data-record={record.id}>
                <div className="meta">Supporting context · {record.status}</div>
                <strong>{labelFor(record)}</strong>
                <p className="note">{evidenceNote(record)}</p>
              </article>
            ))}
          </div>
          {day.associations.map((association) => (
            <article className="card" key={association.id} data-association={association.id}>
              <strong>{associationLabel(association)}</strong>
              <p className="meta">
                {association.recordIds
                  .map((id) => labelFor(day.dayRecords.find((record) => record.id === id)))
                  .join(" · ")}
              </p>
              <div className="chips">
                <button onClick={() => confirmAssociation(association.id)}>Confirm</button>
                <button onClick={() => rejectAssociation(association.id)}>Reject association</button>
              </div>
            </article>
          ))}
        </section>

        <section className="pane write-pane editor" data-pane="write" hidden={mobilePane !== "write"}>
          <div className="chips">
            <button onClick={() => void startMic()}>Record</button>
            <button onClick={applyCleanup}>Clean filler</button>
            <button onClick={() => setDraft((current) => ({ ...current, body: current.originalDictation || current.body }))}>Show original</button>
          </div>
          <p className="meta" data-testid="mic-state">{micState}</p>
          <label className="stack">
            Entry date
            <input type="date" value={draft.entryDate} onChange={(event) => setDraft((current) => ({ ...current, entryDate: event.target.value }))} />
          </label>
          <label className="stack">
            Outline
            <textarea value={draft.outline} onChange={(event) => setDraft((current) => ({ ...current, outline: event.target.value }))} />
          </label>
          <label className="stack">
            What happened
            <textarea
              data-testid="editor"
              value={draft.body}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  body: event.target.value,
                  originalDictation: current.cleanedDictation ? current.originalDictation : event.target.value,
                }))
              }
              placeholder="Dictate, paste, or type. First person stays yours."
            />
          </label>
          {draft.originalDictation && draft.cleanedDictation ? (
            <div className="compare">
              <div className="card"><strong>Original</strong><p>{draft.originalDictation}</p></div>
              <div className="card"><strong>Cleaned</strong><p>{draft.cleanedDictation}</p></div>
            </div>
          ) : null}
          <details>
            <summary>Optional reflection questions (kept out of export)</summary>
            <ul>{REFLECTION_PROMPTS.map((prompt) => <li key={prompt}>{prompt}</li>)}</ul>
          </details>
          <div className="chips">
            <button onClick={() => { sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ date, timeZone, draft })); }}>Save draft</button>
            <button onClick={() => void saveCloud()}>Save cloud draft</button>
            <button onClick={() => void resumeCloud()}>Resume cloud draft</button>
            <button onClick={() => void deleteCloud()}>Delete draft</button>
            <button onClick={() => { setStorage("session"); setDraft((current) => ({ ...current, storage: "session" })); }}>Session only</button>
          </div>
          <div className="export-panel">
            <strong>Export selected</strong>
            <p className="meta">Only included items leave the app. Coordinates and source IDs stay out by default. Storage: {storage}.</p>
            <div className="chips">
              <button onClick={() => exportSelected("text")}>Preview text</button>
              <button onClick={() => exportSelected("markdown")}>Preview Markdown</button>
              <button onClick={() => navigator.clipboard.writeText(exportSelected("markdown"))}>Copy</button>
              <button onClick={() => download(exportSelected("markdown"), `${date}.md`)}>Download Markdown</button>
            </div>
            {exportText ? <pre data-testid="export-preview">{exportText}</pre> : null}
          </div>
        </section>
      </div>
    </div>
  );
}

function labelFor(record?: JournalRecord): string {
  if (!record) return "Item";
  return record.title || record.caption || record.text || record.place || record.mediaName || record.id;
}

async function readPhoto(file: File) {
  try {
    const exifr = await import("exifr");
    const parsed = await exifr.parse(file, { pick: ["DateTimeOriginal", "OffsetTimeOriginal", "CreateDate", "latitude", "longitude"] });
    const captured = parsed?.DateTimeOriginal || parsed?.CreateDate;
    const iso = captured instanceof Date ? captured.toISOString() : undefined;
    return {
      name: file.name,
      capturedAt: iso,
      offset: parsed?.OffsetTimeOriginal ?? (iso?.endsWith("Z") ? "Z" : null),
      modifiedAt: new Date(file.lastModified).toISOString(),
      lat: parsed?.latitude,
      lon: parsed?.longitude,
    };
  } catch {
    return { name: file.name, modifiedAt: new Date(file.lastModified).toISOString() };
  }
}

function download(text: string, name: string) {
  const blob = new Blob([text], { type: "text/markdown" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
