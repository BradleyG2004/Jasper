/**
 * Outbound scrubbing: nothing that identifies a person or a machine leaves for the LLM.
 *
 * - UPNs, emails and free-text requester labels become stable aliases (`author_a`,
 *   `requester_b`…), injective within a session, kept in RAM only. `restore` maps them
 *   back in the answer shown to the (already authorised) user.
 * - URLs, IP addresses, hostnames and UNC paths are removed outright from free text.
 * - Any field named like url / uri / host / endpoint is dropped, at any depth.
 */
import type { Environment, Occupation } from '@eenv/shared';

export type AliasKind = 'author' | 'requester' | 'requester_label' | 'email';

const URL_PATTERN = /\b(?:https?|ftp|ssh|jdbc:[a-z]+):\/\/[^\s<>"']+/gi;
const UNC_PATH = /\\\\[^\s\\]+(?:\\[^\s]*)?/g;
const EMAIL = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;
const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?\b/g;
// Three labels or more (srv01.mh.fr) or an internal suffix (srv01.local). Version numbers
// such as "4.46" never match: the last label must be alphabetic.
const HOSTNAME =
  /\b[a-z0-9][a-z0-9-]*(?:(?:\.[a-z0-9-]+)+\.[a-z]{2,24}|(?:\.[a-z0-9-]+)*\.(?:local|lan|corp|intra|internal|localdomain|home))(?::\d{1,5})?\b/gi;
const SENSITIVE_KEY = /url|uri|host|endpoint/i;
const ALIAS = /\b(?:author|requester_label|requester|email)_[a-z]+\b/g;

export const REMOVED_URL = '[lien retiré]';
export const REMOVED_HOST = '[hôte retiré]';

/** 0 → a, 25 → z, 26 → aa… */
function suffix(index: number): string {
  let n = index;
  let out = '';
  do {
    out = String.fromCharCode(97 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

/** Recursively drops keys that look like network locations. */
export function dropSensitiveKeys<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item: unknown) => dropSensitiveKeys(item)) as T;
  if (value === null || typeof value !== 'object') return value;
  const entries = Object.entries(value).filter(([key]) => !SENSITIVE_KEY.test(key));
  return Object.fromEntries(entries.map(([k, v]) => [k, dropSensitiveKeys(v)])) as T;
}

/** One instance per Jasper session: aliases are stable for the session's lifetime. */
export class Scrubber {
  private readonly aliasByValue = new Map<string, string>();
  private readonly valueByAlias = new Map<string, string>();
  private readonly counters = new Map<AliasKind, number>();

  alias(kind: AliasKind, value: string): string {
    const key = `${kind}\u0000${value.trim().toLowerCase()}`;
    const existing = this.aliasByValue.get(key);
    if (existing !== undefined) return existing;
    const index = this.counters.get(kind) ?? 0;
    this.counters.set(kind, index + 1);
    const alias = `${kind}_${suffix(index)}`;
    this.aliasByValue.set(key, alias);
    this.valueByAlias.set(alias, value.trim());
    return alias;
  }

  /** Free text (titles, descriptions, user messages) made safe to send. */
  scrubText(text: string): string {
    return text
      .replace(URL_PATTERN, REMOVED_URL)
      .replace(UNC_PATH, REMOVED_HOST)
      .replace(EMAIL, (email) => this.alias('email', email))
      .replace(IPV4, REMOVED_HOST)
      .replace(HOSTNAME, REMOVED_HOST);
  }

  private optionalAlias(kind: AliasKind, value: string | null): string | null {
    return value === null || value.trim() === '' ? null : this.alias(kind, value);
  }

  scrubOccupation(occupation: Occupation): Occupation {
    const scrubbed: Occupation = {
      ...occupation,
      title: this.scrubText(occupation.title),
      description: occupation.description === null ? null : this.scrubText(occupation.description),
      authorUpn: this.alias('author', occupation.authorUpn),
      requesterUpn: this.optionalAlias('requester', occupation.requesterUpn),
      requesterLabel: this.optionalAlias('requester_label', occupation.requesterLabel),
    };
    return dropSensitiveKeys(scrubbed);
  }

  scrubEnv(environment: Environment): Environment {
    return dropSensitiveKeys({
      ...environment,
      label: this.scrubText(environment.label),
      description:
        environment.description === null ? null : this.scrubText(environment.description),
    });
  }

  /** Puts the real values back in place of the aliases (for display only, never re-sent). */
  restore(text: string): string {
    return text.replace(ALIAS, (alias) => this.valueByAlias.get(alias) ?? alias);
  }

  /**
   * Streaming variant of `restore`: an alias may be split across chunks, so the trailing
   * word is held back until the next chunk (or `flush`) shows where it ends.
   */
  createRestorer(): { push: (delta: string) => string; flush: () => string } {
    let pending = '';
    return {
      push: (delta) => {
        const text = pending + delta;
        const cut = /[a-z_]*$/i.exec(text)?.index ?? text.length;
        pending = text.slice(cut);
        return this.restore(text.slice(0, cut));
      },
      flush: () => {
        const rest = this.restore(pending);
        pending = '';
        return rest;
      },
    };
  }
}
