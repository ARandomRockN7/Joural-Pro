export type RecordType =
  | "calendar"
  | "visit"
  | "trip"
  | "photo"
  | "voice"
  | "task"
  | "note"
  | "audio";

export type EvidenceKind = "direct" | "suggested" | "confirmed";

export type SourceId =
  | "demo"
  | "local-json"
  | "local-photos"
  | "calendar-file"
  | "maps-timeline"
  | "paste"
  | "dictation"
  | "outlook"
  | "google-photos"
  | "notion";

export type SourceState = "ready" | "loading" | "empty" | "unavailable" | "partial";

export interface JournalRecord {
  id: string;
  type: RecordType;
  source: SourceId;
  fingerprint: string;
  original: unknown;
  title?: string;
  text?: string;
  cleanedText?: string;
  caption?: string;
  place?: string;
  status?: string;
  start?: string;
  end?: string;
  at?: string;
  completedAt?: string;
  allDayDate?: string;
  originalOffset?: string | null;
  missingOffset: boolean;
  uncertainTimestamp: boolean;
  timestampNote?: string;
  cancelled: boolean;
  lat?: number;
  lon?: number;
  accuracy?: string;
  mediaName?: string;
  mediaUrl?: string;
  durationMinutes?: number;
  hidden?: boolean;
  included?: boolean;
}

export interface Association {
  id: string;
  recordIds: string[];
  kind: EvidenceKind;
  rejected?: boolean;
}

export interface Correction {
  recordId: string;
  place?: string;
  title?: string;
  durationMinutes?: number;
  at?: string;
  start?: string;
  end?: string;
}

export interface DayWindow {
  date: string;
  timeZone: string;
  startUtc: string;
  endUtc: string;
  durationHours: number;
}

export interface ImportIssue {
  code: string;
  message: string;
  recordId?: string;
  needsClarification?: boolean;
}

export interface ImportResult {
  records: JournalRecord[];
  issues: ImportIssue[];
  filteredOut: number;
  source: SourceId;
  format?: string;
}

export interface DayDraft {
  id: string;
  date: string;
  timeZone: string;
  records: JournalRecord[];
  associations: Association[];
  corrections: Correction[];
  rejectedAssociationIds: string[];
  confirmedAssociationIds: string[];
  hiddenIds: string[];
  selectedIds: string[];
  outline: string;
  body: string;
  originalDictation: string;
  cleanedDictation: string;
  headings: string[];
  callouts: string[];
  entryDate: string;
  storage: "session" | "cloud";
  updatedAt: string;
  rawAudioIds: string[];
}

export interface ExportSelection {
  includeIds: string[];
  includeMedia: boolean;
  includeCoordinates: boolean;
  includeSourceIds: boolean;
  format: "text" | "markdown";
}

export interface SourceStatus {
  id: SourceId;
  label: string;
  enabled: boolean;
  state: SourceState;
  detail: string;
}
