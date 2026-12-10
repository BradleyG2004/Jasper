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

export interface Environment {
  id: string;
  code: string;
  label: string;
  description: string | null;
  isActive: boolean;
  sortOrder: number;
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
  projectName: string;
  teamName: string;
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
  projectName: string;
  teamName: string;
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

/** POST /api/csv/import/* — lines are numbered as in Excel (header = line 1). */
export interface ImportResult {
  successCount: number;
  failedRows: { rowNumber: number; errors: string[] }[];
}
