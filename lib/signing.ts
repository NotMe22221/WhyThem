import crypto from "node:crypto";

/**
 * HMAC signing with one key per purpose, derived from SESSION_SECRET.
 *
 * - Each purpose (admin cookie, agency cookie, unsubscribe link) gets its own derived key, so a value signed for one
 *   purpose never verifies for another, and a token handed to the public (unsubscribe links, agency cookies) is never a
 *   known-plaintext sample of the admin password (the old key WAS the admin password).
 * - Production fails closed: without a SESSION_SECRET of 32+ characters, nothing can be signed and nothing verifies.
 *   Locally a fixed dev key is used so the app runs without configuration.
 * - Unsubscribe links sent before the switch were signed with the old key; they keep working until LEGACY_UNSUB_UNTIL
 *   (people must be able to unsubscribe from emails we already sent), and only for "unsub:" values.
 */
export type Purpose = "admin" | "agency" | "unsub" | "price";

export const MIN_SECRET_LENGTH = 32;
/** Old unsubscribe links (signed with the pre-rotation ADMIN_PASSWORD / STRIPE_WEBHOOK_SECRET) are honoured until this date. */
export const LEGACY_UNSUB_UNTIL = Date.parse("2027-04-01T00:00:00Z");

export class SessionSecretMissing extends Error {
  constructor() {
    super(`SESSION_SECRET is not set (or shorter than ${MIN_SECRET_LENGTH} characters). Set a long random value in the environment, e.g. \`openssl rand -base64 48\`.`);
    this.name = "SessionSecretMissing";
  }
}

export type SignerConfig = {
  /** SESSION_SECRET */
  root?: string | null;
  prod: boolean;
  /** Old shared key (LEGACY_UNSUB_SECRET, see legacyUnsubKey), accepted only for old unsubscribe links. */
  legacy?: string | null;
  now?: () => number;
};

/**
 * The key for unsubscribe links sent before SESSION_SECRET existed. It comes ONLY from LEGACY_UNSUB_SECRET (set to the
 * pre-rotation ADMIN_PASSWORD, or STRIPE_WEBHOOK_SECRET if no password was set), never from the live ADMIN_PASSWORD:
 * rotating the password must neither break those links nor keep the new password guessable from them.
 */
export function legacyUnsubKey(e: { LEGACY_UNSUB_SECRET?: string | null }, prod: boolean): string | null {
  const k = e.LEGACY_UNSUB_SECRET?.trim();
  if (k) return k;
  return prod ? null : "dev-secret-change-me"; // the old local default
}

const DEV_ROOT = "dev-only-session-secret-never-used-in-production";

export function makeSigner(cfg: SignerConfig) {
  const root = cfg.root && cfg.root.trim().length >= MIN_SECRET_LENGTH ? cfg.root.trim() : cfg.prod ? null : DEV_ROOT;
  const now = cfg.now ?? Date.now;
  const keyFor = (purpose: Purpose) => (root ? crypto.createHmac("sha256", root).update(`whythem/${purpose}/v1`).digest() : null);
  const mac = (key: Buffer | string, value: string) => crypto.createHmac("sha256", key).update(value).digest("base64url");

  function check(key: Buffer | string | null, signed: string | null | undefined): string | null {
    if (!key || !signed) return null;
    const i = signed.lastIndexOf(".");
    if (i <= 0) return null;
    const value = signed.slice(0, i);
    const a = Buffer.from(mac(key, value));
    const b = Buffer.from(signed.slice(i + 1));
    return a.length === b.length && crypto.timingSafeEqual(a, b) ? value : null;
  }

  return {
    /** True when signing is possible (always locally; in production only with a proper SESSION_SECRET). */
    ready: () => !!root,
    sign(purpose: Purpose, value: string) {
      const key = keyFor(purpose);
      if (!key) throw new SessionSecretMissing();
      return `${value}.${mac(key, value)}`;
    },
    verify(purpose: Purpose, signed: string | null | undefined): string | null {
      return check(keyFor(purpose), signed);
    },
    /** A signed value with an expiry: "<value>:<expMs>". Returns the value while it hasn't expired. */
    signExpiring(purpose: Purpose, value: string, ttlMs: number) {
      return this.sign(purpose, `${value}:${now() + ttlMs}`);
    },
    verifyExpiring(purpose: Purpose, signed: string | null | undefined): string | null {
      const v = check(keyFor(purpose), signed);
      if (!v) return null;
      const i = v.lastIndexOf(":");
      const exp = Number(v.slice(i + 1));
      return i > 0 && Number.isFinite(exp) && exp > now() ? v.slice(0, i) : null;
    },
    /** Unsubscribe links: the current key, or (until LEGACY_UNSUB_UNTIL) the old shared key. Always returns "unsub:<email>" or null. */
    verifyUnsubscribe(signed: string | null | undefined): string | null {
      const v = check(keyFor("unsub"), signed);
      if (v) return v.startsWith("unsub:") ? v : null;
      if (!cfg.legacy || now() > LEGACY_UNSUB_UNTIL) return null;
      const old = check(cfg.legacy, signed);
      return old?.startsWith("unsub:") ? old : null;
    },
  };
}
