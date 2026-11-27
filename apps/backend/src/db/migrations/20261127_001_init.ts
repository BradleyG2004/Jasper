import type { Knex } from 'knex';

const TABLE_OPTIONS = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci';

const CREATE_STATEMENTS = [
  `CREATE TABLE eenv_environments (
    id          CHAR(36)     NOT NULL DEFAULT (UUID()),
    code        VARCHAR(32)  NOT NULL,
    label       VARCHAR(255) NOT NULL,
    description TEXT         NULL,
    is_active   TINYINT(1)   NOT NULL DEFAULT 1,
    sort_order  INT          NOT NULL DEFAULT 0,
    created_at  DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_eenv_environments_code (code)
  ) ${TABLE_OPTIONS}`,

  `CREATE TABLE eenv_applications (
    id          CHAR(36)     NOT NULL DEFAULT (UUID()),
    code        VARCHAR(64)  NOT NULL,
    trigram     CHAR(3)      NULL,
    label       VARCHAR(255) NOT NULL,
    description TEXT         NULL,
    created_at  DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_eenv_applications_code (code),
    UNIQUE KEY uq_eenv_applications_trigram (trigram)
  ) ${TABLE_OPTIONS}`,

  `CREATE TABLE eenv_env_applications (
    environment_id CHAR(36)   NOT NULL,
    application_id CHAR(36)   NOT NULL,
    is_active      TINYINT(1) NOT NULL DEFAULT 1,
    PRIMARY KEY (environment_id, application_id),
    KEY ix_eenv_env_applications_application (application_id),
    CONSTRAINT fk_eenv_env_applications_environment FOREIGN KEY (environment_id)
      REFERENCES eenv_environments (id) ON DELETE CASCADE,
    CONSTRAINT fk_eenv_env_applications_application FOREIGN KEY (application_id)
      REFERENCES eenv_applications (id) ON DELETE CASCADE
  ) ${TABLE_OPTIONS}`,

  `CREATE TABLE eenv_occupation_types (
    id                 CHAR(36)                              NOT NULL DEFAULT (UUID()),
    code               VARCHAR(64)                           NOT NULL,
    label              VARCHAR(255)                          NOT NULL,
    category           ENUM('utilisation','intervention')    NOT NULL,
    color_hex          CHAR(7)                               NOT NULL,
    requires_requester TINYINT(1)                            NOT NULL DEFAULT 0,
    allows_conflict    TINYINT(1)                            NOT NULL DEFAULT 0,
    created_by         VARCHAR(255)                          NOT NULL,
    created_at         DATETIME(6)                           NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_eenv_occupation_types_code (code),
    CONSTRAINT ck_eenv_occupation_types_color CHECK (color_hex REGEXP '^#[0-9A-Fa-f]{6}$')
  ) ${TABLE_OPTIONS}`,

  `CREATE TABLE eenv_occupations (
    id              CHAR(36)                  NOT NULL DEFAULT (UUID()),
    environment_id  CHAR(36)                  NOT NULL,
    application_id  CHAR(36)                  NULL,
    type_id         CHAR(36)                  NOT NULL,
    start_at        DATETIME(6)               NOT NULL,
    end_at          DATETIME(6)               NOT NULL COMMENT 'exclusive upper bound',
    all_day         TINYINT(1)                NOT NULL DEFAULT 1,
    title           VARCHAR(255)              NOT NULL,
    description     TEXT                      NULL,
    author_upn      VARCHAR(255)              NOT NULL,
    requester_upn   VARCHAR(255)              NULL,
    requester_label VARCHAR(255)              NULL COMMENT 'free-text requester(s), legacy Excel',
    status          ENUM('active','cancelled') NOT NULL DEFAULT 'active',
    created_at      DATETIME(6)               NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at      DATETIME(6)               NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
                                              ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY ix_eenv_occupations_period (start_at, end_at),
    KEY ix_eenv_occupations_environment (environment_id),
    CONSTRAINT fk_eenv_occupations_environment FOREIGN KEY (environment_id)
      REFERENCES eenv_environments (id),
    CONSTRAINT fk_eenv_occupations_application FOREIGN KEY (application_id)
      REFERENCES eenv_applications (id),
    CONSTRAINT fk_eenv_occupations_type FOREIGN KEY (type_id)
      REFERENCES eenv_occupation_types (id),
    CONSTRAINT ck_eenv_occupations_period CHECK (end_at > start_at)
  ) ${TABLE_OPTIONS}`,

  `CREATE TABLE eenv_user_roles (
    upn        VARCHAR(255)                    NOT NULL,
    role       ENUM('viewer','editor','admin') NOT NULL,
    granted_by VARCHAR(255)                    NOT NULL,
    granted_at DATETIME(6)                     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (upn)
  ) ${TABLE_OPTIONS}`,

  `CREATE TABLE eenv_audit_log (
    id          CHAR(36)                         NOT NULL DEFAULT (UUID()),
    entity_type VARCHAR(64)                      NOT NULL,
    entity_id   CHAR(36)                         NOT NULL,
    action      ENUM('create','update','delete') NOT NULL,
    actor_upn   VARCHAR(255)                     NOT NULL,
    before_json JSON                             NULL,
    after_json  JSON                             NULL,
    created_at  DATETIME(6)                      NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY ix_eenv_audit_log_entity (entity_type, entity_id),
    KEY ix_eenv_audit_log_created (created_at)
  ) ${TABLE_OPTIONS}`,
];

// Reverse dependency order.
const TABLES = [
  'eenv_audit_log',
  'eenv_user_roles',
  'eenv_occupations',
  'eenv_occupation_types',
  'eenv_env_applications',
  'eenv_applications',
  'eenv_environments',
];

export async function up(knex: Knex): Promise<void> {
  for (const statement of CREATE_STATEMENTS) {
    await knex.raw(statement);
  }
}

export async function down(knex: Knex): Promise<void> {
  for (const table of TABLES) {
    await knex.schema.dropTableIfExists(table);
  }
}
