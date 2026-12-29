"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_SOURCES, FOLLOW_ON_SOURCES, describeDayState } from "@/lib/connectors";
import { DAYONE_EXPORT_STATUS } from "@/lib/dayone";
import { buildExport, REFLECTION_PROMPTS } from "@/lib/export";
import { evidenceNote } from "@/lib/group";
import {
  cardWhen,
  displayTitle,
  durationLabel,
  isGenericLabel,
  isUnnamedVisit,
  shortLabel,
  typeLabel,
} from "@/lib/labels";
import { parseIcs } from "@/lib/import/ics";
import { parseNormalizedJson, looksLikeNormalizedJson } from "@/lib/import/json";
import { recordFromPhotoMeta } from "@/lib/import/photo-meta";
import { looksLikeTimeline, parseTimelineExport } from "@/lib/import/timeline";
import { mergeRecords } from "@/lib/merge";
import { TIMELINE_EXPORT_HELP } from "@/lib/timeline-help";
import type { WorldEvent } from "@/lib/world-events";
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
  formatOffset,
  offsetMinutes,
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
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [editingPlace, setEditingPlace] = useState<string | null>(null);
  const [editingChip, setEditingChip] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [importError, setImportError] = useState("");
  const [notice, setNotice] = useState("");
  const [helpOpen, setHelpOpen] = useState(false);
  const [samplesOpen, setSamplesOpen] = useState(false);
  const [worldOpen, setWorldOpen] = useState(false);
  const [worldExpanded, setWorldExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const unnamedCopyArmed = useRef(false);
  const unnamedDownloadArmed = useRef(false);
  const unnamedCopyKey = useRef("");
  const unnamedHandoffKind = useRef<"copy" | "download">("copy");
  const remainingCopyArmed = useRef(false);
  const remainingDownloadArmed = useRef(false);
  const remainingHandoffKey = useRef("");
  const [emptyHandoffAsk, setEmptyHandoffAsk] = useState<"copy" | "download">("copy");
  const [remainingHandoffAsk, setRemainingHandoffAsk] = useState<"copy" | "download">("copy");
  const [worldEvents, setWorldEvents] = useState<{
    status: "idle" | "loading" | "ready" | "error";
    events: WorldEvent[];
    pageUrl?: string;
    message?: string;
  }>({ status: "idle", events: [] });
  const fileRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLInputElement>(null);
  const started = useRef(performance.now());
  const timelineRaw = useRef<unknown>(null);
  const worldCache = useRef(new Map<string, { events: WorldEvent[]; pageUrl?: string; message?: string; status: "ready" | "error" }>());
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

  useEffect(() => {
    if (!ready) return;
    const cached = worldCache.current.get(date);
    if (cached) {
      setWorldEvents(cached);
      return;
    }
    let cancelled = false;
    setWorldEvents({ status: "loading", events: [] });
    fetch(`/api/world-events?date=${encodeURIComponent(date)}`)
      .then(async (response) => {
        const data = await response.json();
        if (cancelled) return;
        if (!response.ok || data.error) {
          setWorldEvents({
            status: "error",
            events: [],
            pageUrl: typeof data.pageUrl === "string" ? data.pageUrl : undefined,
            message: typeof data.error === "string" ? data.error : "World events could not be loaded for this date.",
          });
          return;
        }
        const next = {
          status: "ready" as const,
          events: Array.isArray(data.events) ? data.events : [],
          pageUrl: typeof data.pageUrl === "string" ? data.pageUrl : undefined,
          message: Array.isArray(data.events) && data.events.length === 0 ? "No public events were listed for this date." : undefined,
        };
        worldCache.current.set(date, next);
        setWorldEvents(next);
      })
      .catch(() => {
        if (cancelled) return;
        setWorldEvents({
          status: "error",
          events: [],
          message: "World events could not be loaded for this date.",
        });
      });
    return () => {
      cancelled = true;
    };
  }, [date, ready]);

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
    setDraft((current) => {
      const kept = current.records.filter((record) => record.source !== "maps-timeline");
      const timelineRecords = timelineRaw.current
        ? parseTimelineExport(timelineRaw.current, { date: nextDate, timeZone: nextZone }).records
        : current.records.filter((record) => record.source === "maps-timeline");
      return {
        ...emptyDraft(nextDate, nextZone, current.storage),
        records: [...kept, ...timelineRecords],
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
      };
    });
  }

  function ingest(records: JournalRecord[], nextIssues: ImportIssue[], nextDate = date, nextZone = timeZone) {
    snapshot();
    const needsReview =
      records.length === 0 ||
      records.some((record) => record.uncertainTimestamp) ||
      nextIssues.some((issue) => issue.needsClarification || !["timeline_parsed"].includes(issue.code));
    setIssues(needsReview ? nextIssues : nextIssues.filter((issue) => issue.needsClarification));
    setPreview(needsReview ? records : []);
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

  async function loadSample(kind: "ordinary" | "clock" | "ics" | "timeline") {
    setSources((items) => items.map((item) => (item.id === "demo" ? { ...item, state: "loading" } : item)));
    if (kind === "timeline") {
      setDate("2026-06-18");
      setTimeZone("America/Los_Angeles");
      const raw = await fetch("/samples/timeline-export.json").then((res) => res.json());
      timelineRaw.current = raw;
      const result = parseTimelineExport(raw, {
        date: "2026-06-18",
        timeZone: "America/Los_Angeles",
      });
      ingest(result.records, result.issues, "2026-06-18", "America/Los_Angeles");
      setSources((items) => items.map((item) => (item.id === "demo" || item.id === "maps-timeline" ? { ...item, state: "ready" } : item)));
      setSamplesOpen(false);
      return;
    }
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
    setSamplesOpen(false);
  }

  async function onFiles(files: FileList | File[]) {
    const list = Array.from(files);
    const collected: JournalRecord[] = [];
    const nextIssues: ImportIssue[] = [];
    setImportError("");
    try {
    for (const file of list) {
      if (file.name.endsWith(".ics") || file.type === "text/calendar") {
        const result = parseIcs(await file.text(), { date, timeZone });
        collected.push(...result.records);
        nextIssues.push(...result.issues);
        continue;
      }
      if (file.name.endsWith(".json") || file.type === "application/json") {
        const raw = JSON.parse(await file.text()) as unknown;
        if (looksLikeNormalizedJson(raw)) {
          const result = parseNormalizedJson(raw, { date, timeZone, source: "local-json" });
          collected.push(...result.records);
          nextIssues.push(...result.issues);
        } else if (looksLikeTimeline(raw)) {
          timelineRaw.current = raw;
          const result = parseTimelineExport(raw, { date, timeZone });
          collected.push(...result.records);
          nextIssues.push(...result.issues);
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
    } catch {
      setImportError("That file could not be read. Choose a JSON, calendar, photo, or audio file.");
    }
  }

  function confirmPreview() {
    setPreview([]);
    setIssues((items) => items.filter((issue) => issue.needsClarification));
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

  function includeAssociation(associationId: string, recordIds: string[]) {
    snapshot();
    setDraft((current) => {
      const selected = new Set(current.selectedIds);
      let outline = current.outline;
      for (const id of recordIds) {
        if (selected.has(id)) continue;
        selected.add(id);
        const label = shortLabel(current.records.find((record) => record.id === id));
        outline = `${outline}${outline ? "\n" : ""}- ${label}`;
      }
      return {
        ...current,
        confirmedAssociationIds: [...new Set([...current.confirmedAssociationIds, associationId])],
        selectedIds: [...selected],
        outline,
      };
    });
    setNotice("");
  }

  function hideRecord(id: string) {
    snapshot();
    setDraft((current) => ({
      ...current,
      hiddenIds: [...new Set([...current.hiddenIds, id])],
      selectedIds: current.selectedIds.filter((item) => item !== id),
      records: current.records.map((record) => (record.id === id ? { ...record, hidden: true } : record)),
    }));
  }

  function includeDay() {
    snapshot();
    setDraft((current) => {
      const selected = new Set(current.selectedIds);
      let outline = current.outline;
      for (const record of timeline) {
        if (record.type === "trip") continue;
        if (selected.has(record.id)) continue;
        selected.add(record.id);
        outline = `${outline}${outline ? "\n" : ""}- ${shortLabel(record)}`;
      }
      const confirmed = new Set(current.confirmedAssociationIds);
      for (const association of day.associations) {
        const visibleIds = association.recordIds.filter((id) => current.records.some((record) => record.id === id && !record.hidden));
        if (visibleIds.length >= 2 && visibleIds.every((id) => selected.has(id))) confirmed.add(association.id);
      }
      return {
        ...current,
        confirmedAssociationIds: [...confirmed],
        selectedIds: [...selected],
        outline,
      };
    });
    setNotice("");
  }

  function includeRecord(id: string) {
    snapshot();
    setDraft((current) => ({
      ...current,
      selectedIds: current.selectedIds.includes(id)
        ? current.selectedIds.filter((item) => item !== id)
        : [...current.selectedIds, id],
      outline: current.selectedIds.includes(id)
        ? current.outline
        : `${current.outline}${current.outline ? "\n" : ""}- ${shortLabel(current.records.find((record) => record.id === id))}`,
    }));
  }

  function showRecord(id: string) {
    snapshot();
    setDraft((current) => ({
      ...current,
      hiddenIds: current.hiddenIds.filter((item) => item !== id),
      records: current.records.map((record) => (record.id === id ? { ...record, hidden: false } : record)),
    }));
  }

  function correctPlace(id: string, place: string) {
    snapshot();
    setDraft((current) => ({
      ...current,
      corrections: [
        ...current.corrections.filter((item) => item.recordId !== id),
        {
          recordId: id,
          place,
          title: isGenericLabel(current.records.find((record) => record.id === id)?.title) ? place : undefined,
        },
      ],
    }));
    const named = place.trim();
    const remainingUnnamed = unnamedIncluded.filter((record) => record.id !== id);
    if (named && !isGenericLabel(named) && !remainingUnnamed.length && /Name the unnamed visit/.test(notice)) {
      setNotice(unnamedHandoffKind.current === "download" ? "Visit named. Download Markdown." : "Visit named. Copy for Day One.");
    }
  }

  function renamePlace(from: string, to: string) {
    snapshot();
    setDraft((current) => {
      const ids = current.records.filter((record) => record.place === from).map((record) => record.id);
      const kept = current.corrections.filter((item) => !ids.includes(item.recordId));
      const next = ids.map((id) => {
        const record = current.records.find((item) => item.id === id);
        return {
          recordId: id,
          place: to,
          title: !record?.title || record.title === from || isGenericLabel(record.title) ? to : record.title,
        };
      });
      return { ...current, corrections: [...kept, ...next] };
    });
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

  function guardUnnamedHandoff(kind: "copy" | "download") {
    const unnamedKey = unnamedIncluded.map((record) => record.id).join("|");
    if (unnamedCopyKey.current !== unnamedKey) {
      unnamedCopyKey.current = unnamedKey;
      unnamedCopyArmed.current = false;
      unnamedDownloadArmed.current = false;
    }
    const armed = kind === "copy" ? unnamedCopyArmed : unnamedDownloadArmed;
    if (!unnamedIncluded.length || armed.current) return false;
    armed.current = true;
    unnamedHandoffKind.current = kind;
    setCopied(false);
    focusUnnamedVisit();
    const phone = typeof window !== "undefined" && window.matchMedia("(max-width: 899px)").matches;
    const visits = unnamedIncluded.length === 1 ? "visit" : "visits";
    const next = kind === "copy" ? "Copy for Day One" : phone ? "Download Markdown" : "download";
    setNotice(`Name the unnamed ${visits}, then ${next}. Again keeps Unnamed visit.`);
    return true;
  }

  function emptyHandoffNotice(kind: "copy" | "download") {
    const include = selectedCount ? "Include remaining" : "Include day";
    const next = kind === "copy" ? "Copy for Day One" : "Download Markdown";
    return unselectedCount ? `${include}, then ${next}.` : `Include items from the day, then ${next}.`;
  }

  function guardRemainingHandoff(kind: "copy" | "download") {
    const key = `${draft.selectedIds.join("|")}::${unselectedCount}`;
    if (remainingHandoffKey.current !== key) {
      remainingHandoffKey.current = key;
      remainingCopyArmed.current = false;
      remainingDownloadArmed.current = false;
    }
    if (!selectedCount || !unselectedCount) return false;
    const armed = kind === "copy" ? remainingCopyArmed : remainingDownloadArmed;
    if (armed.current) return false;
    armed.current = true;
    setCopied(false);
    setRemainingHandoffAsk(kind);
    focusIncludeDay();
    const next = kind === "copy" ? "Copy for Day One" : "Download Markdown";
    const again = kind === "copy" ? "Again copies the included stops." : "Again downloads the included stops.";
    setNotice(`Include remaining, then ${next}. ${again}`);
    return true;
  }

  function focusIncludeDay() {
    const phone = typeof window !== "undefined" && window.matchMedia("(max-width: 899px)").matches;
    const stayOnWrite = phone && mobilePane === "write" && unselectedCount > 0;
    if (!stayOnWrite) setMobilePane("timeline");
    window.setTimeout(() => {
      const buttons = [...document.querySelectorAll<HTMLButtonElement>("[data-include-day], [data-include-remaining], [data-include-handoff]")];
      const button = buttons.find((item) => item.getBoundingClientRect().height > 0) || buttons[0] || null;
      button?.scrollIntoView({ block: "nearest" });
      button?.focus();
    }, 50);
  }

  function downloadHandoff() {
    if (!selectedRecords.length && !draft.body.trim()) {
      setEmptyHandoffAsk("download");
      setNotice(emptyHandoffNotice("download"));
      focusIncludeDay();
      return;
    }
    if (guardRemainingHandoff("download")) return;
    if (guardUnnamedHandoff("download")) return;
    download(exportSelected("markdown"), `${date}.md`);
    setNotice("Downloaded selected notes for Day One.");
  }

  async function copyHandoff() {
    if (!selectedRecords.length && !draft.body.trim()) {
      setEmptyHandoffAsk("copy");
      setNotice(emptyHandoffNotice("copy"));
      focusIncludeDay();
      return;
    }
    if (guardRemainingHandoff("copy")) return;
    if (guardUnnamedHandoff("copy")) return;
    const text = exportSelected("markdown");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setNotice("Copied selected notes for Day One.");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setNotice("Copy failed. Use Download Markdown instead.");
    }
  }

  async function saveCloud() {
    const payload = { ...draft, date, timeZone, storage: "cloud" as const };
    const response = await fetch("/api/drafts", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: payload.id.replace("session:", "cloud:"), payload }),
    });
    if (!response.ok) {
      setNotice("Cloud draft could not be saved. The session draft is still in this browser.");
      return;
    }
    setStorage("cloud");
    setDraft((current) => ({ ...current, storage: "cloud", id: current.id.replace("session:", "cloud:") }));
    setNotice("Cloud draft saved. It stays private and expires.");
  }

  async function resumeCloud() {
    const id = `cloud:${date}:${timeZone}`;
    const response = await fetch(`/api/drafts/${encodeURIComponent(id)}`);
    if (!response.ok) {
      setNotice("No cloud draft is available for this day.");
      return;
    }
    const data = await response.json();
    setDraft(data.payload as DayDraft);
    setStorage("cloud");
    setNotice("Cloud draft resumed.");
  }

  async function deleteCloud() {
    const id = draft.id.startsWith("cloud:") ? draft.id : `cloud:${date}:${timeZone}`;
    await fetch(`/api/drafts/${encodeURIComponent(id)}`, { method: "DELETE" });
    sessionStorage.removeItem(STORAGE_KEY);
    setDraft(emptyDraft(date, timeZone, "session"));
    setStorage("session");
    setExportText("");
    setNotice("Draft deleted. Original imported files were left unchanged.");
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

  const places = [...new Set(
    day.dayRecords
      .map((record) => record.place)
      .filter((place): place is string => typeof place === "string" && place.length > 0 && !["Visit", "Walking trip", "Driving trip", "Trip"].includes(place)),
  )];
  const photos = day.dayRecords.filter((record) => record.type === "photo" && record.mediaUrl);
  const hiddenRecords = day.dayRecords.filter((record) => record.hidden);
  const cancelledRecords = context.filter((record) => record.cancelled && !record.hidden);
  const loading = sources.some((source) => source.state === "loading");
  const localOffCount = sources.filter((source) => !FOLLOW_ON_SOURCES.has(source.id) && (!source.enabled || source.state === "unavailable")).length;
  const zoneOptions = ZONES.includes(timeZone) ? ZONES : [timeZone, ...ZONES];
  const micNote = micState === "Microphone idle"
    ? "Microphone idle. You can type, paste a transcript, or upload audio."
    : micState;
  const hasDay = timeline.length > 0 || cancelledRecords.length > 0 || hiddenRecords.length > 0;
  const workingSources = sources.filter((source) => !FOLLOW_ON_SOURCES.has(source.id));
  const followOnSources = sources.filter((source) => FOLLOW_ON_SOURCES.has(source.id));
  const offsetKeys = new Set(
    timeline
      .map((record) => recordInstant(record))
      .filter((instant): instant is Date => Boolean(instant))
      .map((instant) => formatOffset(offsetMinutes(instant, timeZone))),
  );
  const showOffset = offsetKeys.size > 1 || timeline.some((record) => record.missingOffset);
  const showStatus = Boolean(importError) || loading || dayState.kind === "unavailable" || dayState.kind === "partial";
  const visibleWorldEvents = worldExpanded ? worldEvents.events : worldEvents.events.slice(0, 4);
  const selectedRecords = day.dayRecords.filter((record) => draft.selectedIds.includes(record.id) && !record.hidden);
  const selectedCount = selectedRecords.length;
  const unselectedCount = timeline.filter((record) => record.type !== "trip" && !draft.selectedIds.includes(record.id)).length;
  const unnamedIncluded = selectedRecords.filter((record) => isUnnamedVisit(record));
  const handoffNaming = selectedRecords.filter((record) => record.type === "visit" && (isUnnamedVisit(record) || editingPlace === record.id));

  function cardClock(when: string) {
    const splitAt = when.indexOf(" · ");
    if (splitAt < 0) return when;
    return (
      <>
        <span className="card-clock">{when.slice(0, splitAt)}</span>
        <span className="card-offset">{when.slice(splitAt)}</span>
      </>
    );
  }

  function focusUnnamedVisit() {
    const record = unnamedIncluded[0] || timeline.find((item) => isUnnamedVisit(item));
    if (!record) return;
    const phone = typeof window !== "undefined" && window.matchMedia("(max-width: 899px)").matches;
    const stayOnWrite = phone && mobilePane === "write";
    if (!stayOnWrite) setMobilePane("timeline");
    setEditingPlace(record.id);
    window.setTimeout(() => {
      const handoff = document.querySelector(`[data-handoff-name="${record.id}"]`) as HTMLInputElement | null;
      const card = document.querySelector(`[data-record="${record.id}"] input`) as HTMLInputElement | null;
      const input = stayOnWrite ? handoff : card;
      input?.scrollIntoView({ block: "nearest" });
      input?.focus();
    }, 50);
  }

  return (
    <div
      className={`app${dragging ? " dragging" : ""}${mobilePane === "write" ? " mobile-write" : ""}${hasDay ? " has-day" : ""}`}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (event.dataTransfer.files.length) void onFiles(event.dataTransfer.files);
      }}
    >
      <header className="topbar">
        <div className="brand">
          <strong>Journal Pro</strong>
          <span>Day context for Day One</span>
        </div>
        <div className="day-nav">
          <button className="nav-step prev" aria-label="Previous day" onClick={() => changeDay(addCalendarDays(date, -1))}>
            <span className="nav-full">Previous day</span>
            <span className="nav-short">Prev</span>
          </button>
          <label>
            <span className="nav-label">Date</span>
            <input type="date" value={date} onChange={(event) => changeDay(event.target.value)} />
          </label>
          <label>
            <span className="nav-label">Time zone</span>
            <select aria-label="Time zone" value={timeZone} onChange={(event) => changeDay(date, event.target.value)}>
              {zoneOptions.map((zone) => <option key={zone} value={zone}>{zone.replaceAll("_", " ")}</option>)}
            </select>
          </label>
          <button className="today" onClick={() => changeDay(deviceLocalDate(), deviceTimeZone())}>Today</button>
          <button className="nav-step next" aria-label="Next day" onClick={() => changeDay(addCalendarDays(date, 1))}>
            <span className="nav-full">Next day</span>
            <span className="nav-short">Next</span>
          </button>
        </div>
        <div className="header-tools">
          <button onClick={undo} disabled={!history.length}>Undo</button>
        </div>
      </header>

      <div className={`subhead${showStatus || day.windowHours !== 24 ? "" : " quiet"}`}>
        <p className={`status ${loading ? "loading" : importError ? "error" : dayState.kind}`} data-testid="day-state" hidden={!showStatus}>
          {importError || (loading ? "Loading sample records…" : dayState.message)}
        </p>
        {day.windowHours !== 24 ? <p className="quiet-meta">{day.windowHours}-hour day</p> : null}
      </div>

      <div className="toolbar">
        <button className="primary" onClick={() => fileRef.current?.click()}>Choose files</button>
        <button onClick={() => setHelpOpen((open) => !open)}>
          <span className="tool-full">Phone Timeline export</span>
          <span className="tool-short">Timeline help</span>
        </button>
        <button className="samples-toggle" onClick={() => setSamplesOpen((open) => !open)}>
          {samplesOpen ? "Hide samples" : "Samples"}
        </button>
        <div className={`sample-actions${samplesOpen ? " open" : ""}`}>
          <button onClick={() => void loadSample("ordinary")}>Load ordinary day</button>
          <button onClick={() => void loadSample("clock")}>Load clock-change day</button>
          <button onClick={() => void loadSample("ics")}>Load sample calendar</button>
          <button onClick={() => void loadSample("timeline")}>Load Timeline sample</button>
        </div>
        <input
          ref={fileRef}
          type="file"
          multiple
          hidden
          accept="application/json,.json,text/calendar,.ics,image/*,audio/*"
          onChange={(event) => event.target.files && void onFiles(event.target.files)}
        />
        <span className="spacer" />
        <button className="sources-toggle" onClick={() => setSourcesOpen((open) => !open)}>
          Sources{localOffCount ? ` · ${localOffCount} off` : ""}
        </button>
      </div>

      <section className="help-panel" hidden={!helpOpen} data-testid="timeline-help">
        <strong>Download Timeline from your phone</strong>
        <p className="quiet-meta">{TIMELINE_EXPORT_HELP.intro}</p>
        <div className="help-grid">
          <div>
            <h3>iPhone</h3>
            <ol>
              {TIMELINE_EXPORT_HELP.iphone.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
          <div>
            <h3>Android</h3>
            <ol>
              {TIMELINE_EXPORT_HELP.android.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
        </div>
        <p className="quiet-meta">{TIMELINE_EXPORT_HELP.note}</p>
      </section>

      <section className="sources-panel" hidden={!sourcesOpen}>
        <strong>Sources</strong>
        <div className="source-list">
          {workingSources.map((source) => (
            <button
              key={source.id}
              className={source.enabled ? "" : "off"}
              onClick={() => toggleSource(source.id)}
              title={source.detail}
            >
              {source.label}: {source.enabled ? source.state : "unavailable"}
            </button>
          ))}
        </div>
        <details className="details-quiet">
          <summary>Not connected yet</summary>
          <div className="source-list">
            {followOnSources.map((source) => (
              <button
                key={source.id}
                className="off"
                onClick={() => toggleSource(source.id)}
                title={source.detail}
              >
                {source.label}: unavailable
                <small>{source.detail}</small>
              </button>
            ))}
          </div>
        </details>
      </section>

      {(preview.length > 0 || issues.length > 0 || importError) && (
        <section className="import-preview" data-testid="import-preview">
          <h2>Check this import</h2>
          <p className="quiet-meta">{preview.length} records need a look before they stay on this day.</p>
          <div className="preview-list">
            {preview.map((record) => (
              <div className="preview-row" key={record.fingerprint}>
                <span className="badge">{typeLabel(record)}</span>
                <span>{displayTitle(record)}</span>
                <span className="quiet-meta">
                  {record.allDayDate ? "All day" : recordInstant(record) ? formatLocalTime(recordInstant(record)!, timeZone) : "Time needs clarification"}
                </span>
              </div>
            ))}
          </div>
          {issues.map((issue, index) => (
            <p className={issue.code === "timeline_parsed" ? "quiet-meta" : "issue"} key={`${issue.code}-${index}`}>{issue.message}</p>
          ))}
          {importError ? <p className="issue">{importError}</p> : null}
          {day.dayRecords.filter((record) => record.uncertainTimestamp).map((record) => (
            <label key={record.id}>
              Assign time for {record.mediaName || record.id}
              <input type="datetime-local" onChange={(event) => clarifyTime(record.id, new Date(event.target.value).toISOString())} />
            </label>
          ))}
          <div className="import-actions">
            <button onClick={confirmPreview}>Keep previewed records</button>
          </div>
        </section>
      )}

      {notice ? <p className="notice">{notice}</p> : null}

      <div className="workspace">
        <section className={`pane timeline-pane${/Name the unnamed/.test(notice) ? " naming-ask" : ""}`} data-pane="timeline" hidden={mobilePane !== "timeline"}>
          <div className="day-lead">
          <div className="pane-head">
            <h2>This day</h2>
            <div className="pane-tools">
              <button
                type="button"
                className={`world-toggle world-toggle-head${worldOpen ? " open" : ""}`}
                data-testid="world-events-toggle"
                onClick={() => setWorldOpen((open) => !open)}
              >
                World events{worldEvents.events.length ? ` · ${worldEvents.events.length}` : ""}
              </button>
              {hasDay ? (
                <div className="pane-handoff">
                  {selectedCount ? <span className="quiet-meta">{selectedCount} included</span> : null}
                  <button className={selectedCount || draft.body.trim() ? "primary" : undefined} onClick={() => void copyHandoff()}>{copied ? "Copied" : "Copy for Day One"}</button>
                  <button type="button" onClick={downloadHandoff}>Download Markdown</button>
                </div>
              ) : null}
            </div>
          </div>
          {places.length || unselectedCount || unnamedIncluded.length ? (
            <div className="place-bar">
              {places.length ? (
                <div className="place-chips" data-testid="place-chips">
                  {places.map((place) => (
                    editingChip === place ? (
                      <input
                        key={place}
                        className="place-chip-edit"
                        autoFocus
                        defaultValue={place}
                        aria-label={`Rename ${place}`}
                        onBlur={(event) => {
                          const next = event.target.value.trim();
                          if (next && next !== place) renamePlace(place, next);
                          setEditingChip(null);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") (event.target as HTMLInputElement).blur();
                          if (event.key === "Escape") setEditingChip(null);
                        }}
                      />
                    ) : (
                      <button type="button" className="place-chip" key={place} onClick={() => setEditingChip(place)}>
                        {place}
                      </button>
                    )
                  ))}
                </div>
              ) : <span className="place-bar-gap" />}
              {unselectedCount ? (
                <div className="day-include">
                  <button type="button" className="primary" data-include-day onClick={includeDay}>
                    {selectedCount ? "Include remaining" : "Include day"}
                  </button>
                </div>
              ) : unnamedIncluded.length ? (
                <div className="day-include">
                  <button type="button" className="primary" onClick={focusUnnamedVisit}>
                    {unnamedIncluded.length === 1 ? "Name unnamed visit" : `Name ${unnamedIncluded.length} unnamed visits`}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
          </div>
          {hiddenRecords.length ? (
            <div className="hidden-list compact">
              <h3>Hidden from this day</h3>
              {hiddenRecords.map((record) => (
                <div className="hidden-row" key={record.id}>
                  <span>{displayTitle(record)}</span>
                  <button onClick={() => showRecord(record.id)}>Show</button>
                </div>
              ))}
            </div>
          ) : null}
          {day.associations.map((association) => {
            const visibleIds = association.recordIds.filter((id) => day.dayRecords.some((record) => record.id === id && !record.hidden));
            if (visibleIds.length < 2) return null;
            const allIncluded = visibleIds.every((id) => draft.selectedIds.includes(id));
            const grouped = association.kind === "confirmed" || allIncluded;
            const needsInclude = visibleIds.some((id) => !draft.selectedIds.includes(id));
            const showReject = !grouped || needsInclude;
            return (
            <article className={`assoc compact${grouped ? " confirmed" : ""}`} key={association.id} data-association={association.id}>
              <div className="assoc-head">
                <strong>{grouped ? "Grouped" : "Nearby"}</strong>
                {!grouped || needsInclude ? (
                  <div className="assoc-actions">
                    {!grouped ? (
                      <button onClick={() => includeAssociation(association.id, visibleIds)}>Confirm</button>
                    ) : needsInclude ? (
                      <button className="primary" onClick={() => includeAssociation(association.id, visibleIds)}>Include grouped</button>
                    ) : null}
                    {showReject ? (
                      <button onClick={() => rejectAssociation(association.id)} aria-label="Reject association">
                        <span className="nav-full">Reject association</span>
                        <span className="nav-short">Reject</span>
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
              <div className="assoc-items">
                {visibleIds.map((id) => (
                  <span className="assoc-chip" key={id}>{shortLabel(day.dayRecords.find((record) => record.id === id))}</span>
                ))}
              </div>
            </article>
            );
          })}
          {worldOpen ? (
            <div className="world-events" data-testid="world-events">
              <h3>World events</h3>
              <p className="quiet-meta">Public Wikipedia events. Not a record of your day.</p>
              {worldEvents.status === "loading" ? <p className="quiet-meta">Loading public events…</p> : null}
              {worldEvents.status === "error" ? <p className="issue">{worldEvents.message || "World events could not be loaded for this date."}</p> : null}
              {worldEvents.status === "ready" && worldEvents.events.length === 0 ? (
                <p className="quiet-meta">{worldEvents.message || "No public events were listed for this date."}</p>
              ) : null}
              {visibleWorldEvents.length ? (
                <ul>
                  {visibleWorldEvents.map((event) => (
                    <li key={event.text}>
                      {event.text}
                      {event.sources.length ? <span className="quiet-meta"> {event.sources.join("; ")}</span> : null}
                    </li>
                  ))}
                </ul>
              ) : null}
              {worldEvents.events.length > 4 ? (
                <button type="button" className="text-btn" onClick={() => setWorldExpanded((open) => !open)}>
                  {worldExpanded ? "Show fewer events" : `Show all ${worldEvents.events.length} events`}
                </button>
              ) : null}
              {worldEvents.pageUrl ? (
                <p className="quiet-meta">
                  <a href={worldEvents.pageUrl} target="_blank" rel="noreferrer">Wikipedia current events</a>
                  {" · "}CC BY-SA
                </p>
              ) : null}
            </div>
          ) : null}
          {photos.length ? (
            <div className="thumbs">
              {photos.map((record) => (
                <figure className="thumb" key={record.id}>
                  <img src={record.mediaUrl} alt={record.caption || record.mediaName || "Photo"} />
                  <figcaption>{record.caption || record.mediaName || "Photo"}</figcaption>
                </figure>
              ))}
            </div>
          ) : null}

          {timeline.length === 0 && cancelledRecords.length === 0 && hiddenRecords.length === 0 ? (
            <div className={dayState.kind === "unavailable" ? "error-state" : "empty-state"}>
              <h3>{dayState.kind === "unavailable" ? "A source is unavailable" : "Gather this day"}</h3>
              <p className="quiet-meta">
                {dayState.kind === "unavailable"
                  ? "Turn the source back on, or import a local file."
                  : "Import Timeline, calendar, photos, or notes. Then include what should go to Day One."}
              </p>
            </div>
          ) : null}

          <div className="timeline" data-testid="timeline">
            {timeline.map((record, index) => {
              const instant = recordInstant(record);
              const prev = timeline[index - 1];
              const gap = prev && instant && recordInstant(prev) && instant.getTime() - recordInstant(prev)!.getTime() > 2 * 3600000;
              const included = draft.selectedIds.includes(record.id);
              const note = evidenceNote(record);
              const title = displayTitle(record);
              const unnamed = isUnnamedVisit(record);
              const duration = durationLabel(record);
              const showPlace = Boolean(record.place || record.type === "visit" || record.type === "trip");
              const placeRepeatsTitle = Boolean(record.place && (record.place === title || record.place === record.title));
              return (
                <div key={record.id}>
                  {gap ? <div className="gap">Later</div> : null}
                  <div className="event">
                    <div className="rail" aria-hidden="true" />
                    <article className={`card compact${included ? " included" : ""}${unnamed ? " unnamed" : ""}`} data-record={record.id}>
                      <div className="card-scan">
                        <span className="card-time">{cardClock(cardWhen(record, timeZone, showOffset))}</span>
                        <span className="badge card-time-badge">{typeLabel(record)}</span>
                        <div className="card-main">
                          <div className="card-title-row">
                            {showPlace && !unnamed && (record.type === "visit" || record.type === "trip") ? (
                              <button type="button" className="title-rename" onClick={() => setEditingPlace(record.id)}>
                                {title}
                              </button>
                            ) : (
                              <h3>{title}</h3>
                            )}
                            {unnamed && duration ? <span className="quiet-meta">{duration}</span> : null}
                            <span className="badge">{typeLabel(record)}</span>
                          </div>
                          {record.type === "voice" && record.text ? <p className="quote">{record.text}</p> : null}
                          {note ? <p className="note">{note}</p> : null}
                          {record.type === "trip" && duration ? (
                            <p className="card-meta">{duration}</p>
                          ) : showPlace && !placeRepeatsTitle && !unnamed ? (
                            <button type="button" className="card-meta place-rename" onClick={() => setEditingPlace(record.id)}>
                              {record.place}
                            </button>
                          ) : null}
                          {showPlace && editingPlace === record.id && !unnamed ? (
                            <label className="place-edit">
                              <span>Place</span>
                              <input
                                autoFocus
                                value={isGenericLabel(record.place) ? "" : record.place || ""}
                                placeholder="Place"
                                onFocus={() => setEditingPlace(record.id)}
                                onChange={(event) => correctPlace(record.id, event.target.value)}
                                onBlur={() => setEditingPlace(null)}
                              />
                            </label>
                          ) : null}
                        </div>
                        <div className="card-actions">
                          <button
                            className={included ? "included-btn" : ""}
                            aria-pressed={included}
                            onClick={() => includeRecord(record.id)}
                          >
                            {included ? "Included" : "Include"}
                          </button>
                          <button className="quiet" onClick={() => hideRecord(record.id)}>Hide</button>
                        </div>
                      </div>
                      {unnamed ? (
                        <label className="place-edit">
                          <span>Name this place</span>
                          <input
                            value={isGenericLabel(record.place) ? "" : record.place || ""}
                            placeholder="Studio, cafe, home…"
                            onFocus={() => setEditingPlace(record.id)}
                            onChange={(event) => correctPlace(record.id, event.target.value)}
                            onBlur={() => setEditingPlace(null)}
                          />
                        </label>
                      ) : null}
                    </article>
                  </div>
                </div>
              );
            })}
            {cancelledRecords.map((record) => (
              <article className="card cancelled context" key={record.id} data-record={record.id}>
                <div className="meta">Supporting context · Cancelled plan</div>
                <h3>{displayTitle(record)}</h3>
                <p className="note">{evidenceNote(record)}</p>
              </article>
            ))}
          </div>
          <button
            type="button"
            className={`world-toggle world-toggle-foot${worldOpen ? " open" : ""}`}
            onClick={() => setWorldOpen((open) => !open)}
          >
            World events{worldEvents.events.length ? ` · ${worldEvents.events.length}` : ""}
          </button>
          {places.length ? (
            <details className="details-quiet places-extra">
              <summary>Map and place counts</summary>
              <div className="places">
                {places.map((place) => (
                  <div className="place-row" key={place}>
                    <span>{place}</span>
                    <span className="quiet-meta">
                      {day.dayRecords.filter((record) => record.place === place).length}
                    </span>
                  </div>
                ))}
                <p className="quiet-meta">
                  {mapConsent
                    ? "Consent is recorded. Tiles stay off until a map provider is configured. Coordinates stay on this device."
                    : "Coordinates stay on this device. No map tiles are loaded."}
                </p>
                <div className="card-actions">
                  <button onClick={() => setMapConsent(false)}>Local map only</button>
                  <button onClick={() => setMapConsent(true)}>Allow external map tiles</button>
                </div>
              </div>
            </details>
          ) : null}
        </section>

        <section className="pane write-pane editor" data-pane="write" hidden={mobilePane !== "write"}>
          <div className="export-panel handoff-bar">
            <div>
              <strong>Handoff for Day One</strong>
              {selectedRecords.length ? (
                <>
                  <ul className="handoff-included">
                    {selectedRecords.map((record) => (
                      <li key={record.id}>{shortLabel(record)}</li>
                    ))}
                  </ul>
                  {unselectedCount ? (
                    <>
                      <p className="quiet-meta">Include remaining, then {remainingHandoffAsk === "download" ? "Download Markdown" : "Copy for Day One"}.</p>
                      <button type="button" className="primary handoff-remaining" data-include-remaining data-include-handoff onClick={includeDay}>
                        Include remaining
                      </button>
                    </>
                  ) : null}
                </>
              ) : (
                <>
                  <p className="quiet-meta">{unselectedCount ? `Include day, then ${emptyHandoffAsk === "download" ? "Download Markdown" : "Copy for Day One"}.` : `Include items from the day, then ${emptyHandoffAsk === "download" ? "Download Markdown" : "Copy for Day One"}.`}</p>
                  {unselectedCount ? (
                    <button type="button" className="primary handoff-remaining" data-include-handoff onClick={includeDay}>
                      Include day
                    </button>
                  ) : null}
                </>
              )}
              {draft.body.trim() ? <p className="quiet-meta">Scratch notes included.</p> : null}
              {unnamedIncluded.length ? (
                <button type="button" className="text-btn unnamed-prompt" onClick={focusUnnamedVisit}>
                  {unnamedIncluded.length === 1 ? "Name unnamed visit" : `Name ${unnamedIncluded.length} unnamed visits`}
                </button>
              ) : null}
              {handoffNaming.map((record) => (
                <label className="place-edit handoff-name" key={record.id}>
                  <span>Name this place</span>
                  <input
                    data-handoff-name={record.id}
                    value={isGenericLabel(record.place) ? "" : record.place || ""}
                    placeholder="Studio, cafe, home…"
                    onFocus={() => setEditingPlace(record.id)}
                    onChange={(event) => correctPlace(record.id, event.target.value)}
                    onBlur={() => setEditingPlace(null)}
                  />
                </label>
              ))}
            </div>
            <div className="export-actions">
              <button className={selectedCount || draft.body.trim() ? "primary" : undefined} onClick={() => void copyHandoff()}>{copied ? "Copied" : "Copy for Day One"}</button>
              <button onClick={downloadHandoff}>
                Download Markdown
              </button>
            </div>
            <details className="details-quiet">
              <summary>Preview handoff</summary>
              <div className="export-actions">
                <button onClick={() => exportSelected("markdown")}>Preview Markdown</button>
                <button onClick={() => exportSelected("text")}>Preview text</button>
              </div>
            </details>
            {exportText ? <pre data-testid="export-preview">{exportText}</pre> : null}
          </div>
          {hiddenRecords.length ? (
            <div className="hidden-list compact write-hidden">
              <h3>Hidden from this day</h3>
              {hiddenRecords.map((record) => (
                <div className="hidden-row" key={record.id}>
                  <span>{displayTitle(record)}</span>
                  <button onClick={() => showRecord(record.id)}>Show</button>
                </div>
              ))}
            </div>
          ) : null}
          <div className="pane-head">
            <h2>Scratch notes</h2>
          </div>
          <div className="write-actions">
            <button onClick={() => void startMic()}>Record</button>
            <button onClick={() => audioRef.current?.click()}>Upload audio</button>
            <button onClick={applyCleanup}>Clean filler</button>
            <button onClick={() => setDraft((current) => ({ ...current, body: current.originalDictation || current.body }))}>Show original</button>
          </div>
          <input
            ref={audioRef}
            type="file"
            accept="audio/*"
            hidden
            onChange={(event) => event.target.files && void onFiles(event.target.files)}
          />
          <p className={`mic-state${micState === "Microphone idle" ? " idle" : ""}`} data-testid="mic-state">{micNote}</p>
          <label className="editor-block primary-write">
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
              placeholder="Jot what you want Day One to remember. First person stays yours."
            />
          </label>
          <details className="details-quiet">
            <summary>Selected outline</summary>
            <label className="outline editor-block">
              <textarea value={draft.outline} onChange={(event) => setDraft((current) => ({ ...current, outline: event.target.value }))} />
            </label>
          </details>
          {draft.originalDictation && draft.cleanedDictation ? (
            <div className="compare">
              <div className="card"><strong>Original</strong><p>{draft.originalDictation}</p></div>
              <div className="card"><strong>Cleaned</strong><p>{draft.cleanedDictation}</p></div>
            </div>
          ) : null}
          <details className="details-quiet">
            <summary>Drafts and extras</summary>
            <label className="editor-block">
              Entry date
              <input type="date" value={draft.entryDate} onChange={(event) => setDraft((current) => ({ ...current, entryDate: event.target.value }))} />
            </label>
            <p className="quiet-meta">{storage === "cloud" ? "Cloud draft" : "Session draft"} · {viewer}</p>
            <div className="draft-actions">
              <button onClick={() => { sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ date, timeZone, draft })); setNotice("Session draft saved in this browser."); }}>Save draft</button>
              <button onClick={() => void saveCloud()}>Save cloud draft</button>
              <button onClick={() => void resumeCloud()}>Resume cloud draft</button>
              <button onClick={() => void deleteCloud()}>Delete draft</button>
              <button onClick={() => { setStorage("session"); setDraft((current) => ({ ...current, storage: "session" })); setNotice("Using a session-only draft."); }}>Session only</button>
            </div>
            <p className="quiet-meta">Optional reflection questions stay out of the handoff.</p>
            <ul>{REFLECTION_PROMPTS.map((prompt) => <li key={prompt}>{prompt}</li>)}</ul>
            <p>{DAYONE_EXPORT_STATUS.reason}</p>
          </details>
        </section>
      </div>

      <div className="mobile-switch">
        <button className={mobilePane === "timeline" ? "primary" : ""} onClick={() => { setMobilePane("timeline"); window.scrollTo(0, 0); }}>Timeline</button>
        <button className={mobilePane === "write" ? "primary" : ""} onClick={() => { setMobilePane("write"); window.scrollTo(0, 0); }}>Write</button>
      </div>
    </div>
  );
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
