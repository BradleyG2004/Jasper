// API DTOs shared by backend and frontend. Types only: runtime validation rules live in
// `@eenv/shared/auth` and `@eenv/shared/reservations`. Dates travel as ISO 8601 UTC strings.

/** `demandeur` is the default at sign-up; `valideur` is the admin role. */
export type Role = 'demandeur' | 'valideur';

/** The signed-in user, as returned by GET /api/auth/me. */
export interface User {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  lastLoginAt: string | null;
  /** Temporary test account (docs/bootstrap.md), to purge before going live. */
  isTestAccount: boolean;
}

export type UserRef = Pick<User, 'id' | 'email' | 'displayName'>;

export type RolePromotionStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

/** A demandeur's request to become valideur. */
export interface RolePromotionRequest {
  id: string;
  user: UserRef;
  reason: string;
  status: RolePromotionStatus;
  decisionReason: string | null;
  decidedAt: string | null;
  createdAt: string;
}

/** `details` of a 429 LOGIN_LOCKED error. */
export interface LoginLockDetails {
  retryAfterSeconds: number;
}

export type OccupationCategory = 'utilisation' | 'intervention';
export type OccupationStatus = 'active' | 'cancelled';

/**
 * `shared`: several campaigns at once; `exclusive`: one at a time. `null` = not set yet
 * (no business rule assumed: the Excel has no such column).
 */
export type CapacityMode = 'shared' | 'exclusive';

/** A P@ release installed (or planned) on an environment, from the Excel's TAB_versions. */
export interface EnvRelease {
  id: string;
  envCode: string;
  /** `4.46`, `LIC 4.37.1`... */
  releaseLabel: string;
  /** `YYYY-MM-DD`. */
  installedOn: string;
}

/**
 * One deployment of an application version on an environment. The history is kept: the
 * current version of an application is its latest deployment (deployedOn, then creation).
 */
/** Vacation on an environment (batch runs…): shown, but requests stay possible. */
export interface EnvVacation {
  id: string;
  envCode: string;
  /** `YYYY-MM-DD`, both inclusive. */
  startDate: string;
  endDate: string;
  reason: string;
  /** Display name of the valideur who recorded it; null when unknown or gone. */
  createdBy: string | null;
}

export interface EnvDeployment {
  id: string;
  envCode: string;
  applicationCode: string;
  applicationLabel: string;
  versionId: string;
  versionLabel: string;
  /** `YYYY-MM-DD`. */
  deployedOn: string;
  /** Display name of the valideur who recorded it; null once that account is gone. */
  createdBy: string | null;
}

export interface Environment {
  id: string;
  code: string;
  label: string;
  description: string | null;
  isActive: boolean;
  sortOrder: number;
  capacityMode: CapacityMode | null;
  /** Max campaigns at once for a `shared` environment; `null` = no limit set. */
  maxConcurrent: number | null;
  /** Latest release installed on or before today. */
  currentRelease: EnvRelease | null;
  /** First release planned after today. */
  nextRelease: EnvRelease | null;
}

export interface Application {
  id: string;
  code: string;
  /** 3-letter code shared with CHECKENV / CHECKAPP, when known. */
  trigram: string | null;
  label: string;
  description: string | null;
  /** Inactive applications stay on past records but are no longer offered. */
  isActive: boolean;
}

export interface OccupationType {
  id: string;
  code: string;
  label: string;
  category: OccupationCategory;
  colorHex: string;
  requiresRequester: boolean;
  allowsConflict: boolean;
  /** False for dérogations: shown, but the environment stays available for requests. */
  blocksAvailability: boolean;
}

export type EnvironmentRef = Pick<Environment, 'id' | 'code' | 'label'>;
export type ApplicationRef = Pick<Application, 'id' | 'code' | 'label'>;
export type OccupationTypeRef = Pick<
  OccupationType,
  'id' | 'code' | 'label' | 'category' | 'colorHex'
>;

export interface Occupation {
  id: string;
  environment: EnvironmentRef;
  application: ApplicationRef | null;
  type: OccupationTypeRef;
  startAt: string;
  /** Exclusive upper bound (an all-day occupation ending on the 30th has endAt = the 1st, 00:00). */
  endAt: string;
  allDay: boolean;
  title: string;
  description: string | null;
  authorUpn: string;
  requesterUpn: string | null;
  /** Free-text requester (people or team names), as found in the legacy Excel. */
  requesterLabel: string | null;
  status: OccupationStatus;
  /** Set when the occupation comes from an approved reservation request. */
  reservationRequestId: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Query string of GET /api/occupations. `env` and `type` are comma-separated lists of
 * environment codes and occupation type codes.
 */
export interface OccupationQuery {
  from?: string;
  to?: string;
  env?: string;
  type?: string;
}

// ---------------------------------------------------------------------------
// Application catalog and reservation requests
// ---------------------------------------------------------------------------

export interface ApplicationVersion {
  id: string;
  applicationCode: string;
  versionLabel: string;
  /** `YYYY-MM-DD`. */
  releasedAt: string | null;
  /** Deprecated versions stay on past requests but are no longer offered. */
  isDeprecated: boolean;
}

export type ReservationStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface ReservationApp {
  application: ApplicationRef;
  version: Pick<ApplicationVersion, 'id' | 'versionLabel'> | null;
}

/** A demandeur's request to book an environment; approval creates the occupation. */
export interface ReservationRequest {
  id: string;
  demandeur: UserRef;
  /** Campaign name; the test type when the form did not ask for one. */
  projectName: string;
  teamName: string;
  /** Null on requests made before the test type was asked. */
  testType: string | null;
  needsPerformance: boolean;
  environment: EnvironmentRef;
  /** Whole days: `endAt` is exclusive, as for all-day occupations. */
  startAt: string;
  endAt: string;
  /** `YYYY-MM-DD`. */
  mepDate: string | null;
  appsVersionsFreeText: string | null;
  apps: ReservationApp[];
  note: string | null;
  status: ReservationStatus;
  decidedBy: UserRef | null;
  decidedAt: string | null;
  decisionReason: string | null;
  /** The occupation created at approval. */
  occupationId: string | null;
  createdAt: string;
}

export type RequestOptionKind = 'team' | 'test_type';

/** Choice offered by the demandeur form (team, test type); retired ones stay on old requests. */
export interface RequestOption {
  id: string;
  kind: RequestOptionKind;
  label: string;
  isActive: boolean;
}

/** Environments ranked for a period: free ones first, then the least loaded afterwards. */
export interface EnvSuggestion {
  suggested: string | null;
  alternatives: string[];
  /** False when every environment is busy: `suggested` is then only the least bad. */
  free: boolean;
}

export interface CreateReservationResponse {
  reservation: ReservationRequest;
  envSuggestion: EnvSuggestion;
}

/** `details` of a 409 RESERVATION_CONFLICTS error: approval needs `force: true`. */
export interface ReservationConflictDetails {
  conflicts: Pick<Occupation, 'id' | 'title' | 'startAt' | 'endAt' | 'allDay' | 'type'>[];
}

export interface HealthResponse {
  status: 'ok' | 'degraded';
  db: 'up' | 'down';
  uptimeSeconds: number;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

// ---------------------------------------------------------------------------
// Jasper: POST /api/jasper/chat, answered as server-sent events
// ---------------------------------------------------------------------------

export interface JasperChatRequest {
  /** Browser-tab id: scopes rate limiting, aliases and drafts. */
  session_id: string;
  /** 1 to 500 characters. */
  message: string;
  conversation_id?: string;
}

/** `reservation`: a reservation request to submit, not an occupation change. */
export type JasperDraftKind = 'update' | 'create' | 'cancel' | 'reservation';

/** Occupation fields shown in a draft card. Dates are inclusive `YYYY-MM-DD` days. */
export interface JasperDraftFields {
  envCode: string;
  typeCode: string;
  typeLabel: string;
  startDate: string;
  endDate: string;
  title: string;
  description: string | null;
  status: OccupationStatus;
}

export interface JasperDraftPreview {
  /** `null` for a creation. */
  before: JasperDraftFields | null;
  after: JasperDraftFields;
  summary: string;
  /** Cancellation reason, when relevant. */
  reason?: string;
  /** `reservation` drafts: the body that Apply posts to /api/reservation-requests. */
  reservation?: ReservationDraftBody;
}

export interface ReservationDraftBody {
  projectName?: string;
  teamName: string;
  testType: string;
  needsPerformance?: boolean;
  envCode: string;
  startDate: string;
  endDate: string;
  mepDate?: string;
  appsVersionsFreeText?: string;
  note?: string;
}

export type JasperErrorCode = 'llm_unavailable' | 'rate_limit' | 'invalid_query';

export type JasperEvent =
  | { type: 'started'; conversation_id: string }
  | { type: 'thinking' }
  | { type: 'tool_call'; tool: string; args: Record<string, unknown> }
  | { type: 'tool_result'; tool: string; count: number }
  | { type: 'text_chunk'; delta: string }
  | {
      type: 'draft_action';
      action_id: string;
      kind: JasperDraftKind;
      /** The occupation an `update` or `cancel` draft changes. */
      occupation_id: string | null;
      preview: JasperDraftPreview;
    }
  | { type: 'highlight_cells'; occupation_ids: string[] }
  | { type: 'done'; model?: string }
  | { type: 'error'; code: JasperErrorCode; message: string; retryable: boolean };

/**
 * Every import is reviewed before anything is written. Step 1 (POST the file): the analysis.
 * Step 2 (POST the same file with `?decisions=`): the changes, by the user's choices.
 * Lines are numbered as in Excel.
 */
export interface ImportFailedRow {
  rowNumber: number;
  errors: string[];
}

/** One option offered for a conflict; `skip` is always one of them. */
export interface ImportChoice {
  value: string;
  label: string;
}

export interface ImportItem {
  /** Stable from one analysis to the next of the same file: the key of the decisions. */
  key: string;
  rowNumber: number;
  /** What the line holds, in a few words: « FTPM · 4.46 · 28/01/2027 ». */
  label: string;
  /**
   * new: added unless the user leaves it out · same: already there, ignored ·
   * conflict: an inconsistency (date mismatch, duplicate, overlap…) the user must settle.
   */
  status: 'new' | 'same' | 'conflict';
  issues: string[];
  /** For a conflict: the options, none preselected. */
  choices: ImportChoice[];
}

export interface ImportAnalysis {
  items: ImportItem[];
  /** Unreadable lines: never imported, listed so the file can be fixed. */
  failedRows: ImportFailedRow[];
}

/** key → choice value; a `new` item set to `skip` is left out. */
export type ImportDecisions = Record<string, string>;

export interface ImportOutcome {
  added: number;
  updated: number;
  skipped: number;
}

// ---------------------------------------------------------------------------
// Pilotage: dashboard (GET /api/dashboard) and history (GET /api/audit)
// ---------------------------------------------------------------------------

/** Days where an environment holds more campaigns than its capacity allows. */
export interface CapacityAlert {
  envCode: string;
  /** Inclusive `YYYY-MM-DD` days. */
  from: string;
  to: string;
  /** Most campaigns at once over the range. */
  peak: number;
  limit: number;
}

export interface EnvOccupancy {
  envCode: string;
  label: string;
  /** Days of the window with at least one active campaign. */
  occupiedDays: number;
  /** occupiedDays / window days, 0 to 1 (calendar days). */
  rate: number;
  /** Most campaigns at once over the window. */
  peak: number;
  /** Capacity limit when set (`exclusive` = 1). */
  limit: number | null;
  currentRelease: string | null;
}

export interface DashboardResponse {
  /** `YYYY-MM-DD`, first day of the window. */
  today: string;
  /** Window length in calendar days (occupancy). */
  days: number;
  /** Look-ahead of alerts and free environments, in days. */
  horizonDays: number;
  activeToday: number;
  /** Pending reservation requests: all of them for a valideur, one's own for a demandeur. */
  pendingReservations: number;
  /** Active environments with no campaign over the horizon. */
  freeEnvironments: string[];
  capacityAlerts: CapacityAlert[];
  /** Releases installed within the horizon. */
  upcomingReleases: EnvRelease[];
  /** Campaigns overlapping the window, by category. */
  byCategory: Record<OccupationCategory, number>;
  /** Every active environment, in display order. */
  occupancy: EnvOccupancy[];
  /** Mean of the environments' rates. */
  overallRate: number;
  prodRelease: { current: EnvRelease | null; next: EnvRelease | null };
}

export type AuditEntityType =
  | 'user'
  | 'role_promotion_request'
  | 'reservation_request'
  | 'occupation'
  | 'application'
  | 'application_version'
  | 'environment'
  | 'env_release'
  | 'env_deployment'
  | 'env_vacation';

export interface AuditChange {
  field: string;
  before: string | null;
  after: string | null;
}

/** One line of the history page (valideurs). */
export interface AuditLogEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  entityType: AuditEntityType;
  entityId: string;
  /** Human name of the entity (occupation title, application code...), when it still exists. */
  entityLabel: string | null;
  /** Environment code, for occupations and reservation requests. */
  envCode: string | null;
  changes: AuditChange[];
}

export interface AuditPage {
  entries: AuditLogEntry[];
  /** Pass as `before` to read older entries; `null` at the end. */
  nextCursor: string | null;
}
