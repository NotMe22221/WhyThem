import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { LEGACY_UNSUB_UNTIL, makeSigner, SessionSecretMissing } from "@/lib/signing";

const ROOT = "x".repeat(40);

describe("per-purpose signing", () => {
  it("round-trips a value for its own purpose only", () => {
    const s = makeSigner({ root: ROOT, prod: true });
    const tok = s.sign("agency", "abc:123");
    expect(s.verify("agency", tok)).toBe("abc:123");
    expect(s.verify("admin", tok)).toBeNull();
    expect(s.verify("unsub", tok)).toBeNull();
  });
  it("rejects tampered values and signatures", () => {
    const s = makeSigner({ root: ROOT, prod: true });
    const tok = s.sign("admin", "admin:999");
    expect(s.verify("admin", tok.replace("999", "998"))).toBeNull();
    expect(s.verify("admin", tok.slice(0, -2) + "AA")).toBeNull();
    expect(s.verify("admin", "admin")).toBeNull();
    expect(s.verify("admin", "")).toBeNull();
  });
  it("fails closed in production without a long SESSION_SECRET", () => {
    for (const root of [undefined, null, "", "short-secret"]) {
      const s = makeSigner({ root, prod: true, legacy: "old-admin-password" });
      expect(s.ready()).toBe(false);
      expect(() => s.sign("admin", "admin")).toThrow(SessionSecretMissing);
      // A token made with the old shared key (the admin password) is not accepted as a session.
      const forged = `admin.${crypto.createHmac("sha256", "old-admin-password").update("admin").digest("base64url")}`;
      expect(s.verify("admin", forged)).toBeNull();
    }
  });
  it("works locally without configuration", () => {
    const s = makeSigner({ root: undefined, prod: false });
    expect(s.ready()).toBe(true);
    expect(s.verify("agency", s.sign("agency", "a"))).toBe("a");
  });
  it("never uses the admin password as the key", () => {
    const s = makeSigner({ root: ROOT, prod: true, legacy: "old-admin-password" });
    const tok = s.sign("agency", "id:1");
    const withPassword = crypto.createHmac("sha256", "old-admin-password").update("id:1").digest("base64url");
    expect(tok.endsWith(withPassword)).toBe(false);
  });
});

describe("expiring tokens", () => {
  it("accepts before expiry and rejects after", () => {
    let t = 1_000;
    const s = makeSigner({ root: ROOT, prod: true, now: () => t });
    const tok = s.signExpiring("admin", "admin", 500);
    expect(s.verifyExpiring("admin", tok)).toBe("admin");
    t = 1_501;
    expect(s.verifyExpiring("admin", tok)).toBeNull();
  });
  it("keeps colons inside the value (agency ids)", () => {
    const s = makeSigner({ root: ROOT, prod: true });
    expect(s.verifyExpiring("agency", s.signExpiring("agency", "a:b", 1000))).toBe("a:b");
  });
  it("rejects a value without an expiry", () => {
    const s = makeSigner({ root: ROOT, prod: true });
    expect(s.verifyExpiring("admin", s.sign("admin", "admin"))).toBeNull();
  });
});

describe("unsubscribe links", () => {
  const legacyTok = (v: string) => `${v}.${crypto.createHmac("sha256", "old-pass").update(v).digest("base64url")}`;
  it("accepts new links", () => {
    const s = makeSigner({ root: ROOT, prod: true });
    expect(s.verifyUnsubscribe(s.sign("unsub", "unsub:a@b.com"))).toBe("unsub:a@b.com");
  });
  it("still honours links signed with the old key until the cut-off, and only unsubscribe values", () => {
    const s = makeSigner({ root: ROOT, prod: true, legacy: "old-pass", now: () => LEGACY_UNSUB_UNTIL - 1 });
    expect(s.verifyUnsubscribe(legacyTok("unsub:a@b.com"))).toBe("unsub:a@b.com");
    expect(s.verifyUnsubscribe(legacyTok("admin"))).toBeNull();
    const later = makeSigner({ root: ROOT, prod: true, legacy: "old-pass", now: () => LEGACY_UNSUB_UNTIL + 1 });
    expect(later.verifyUnsubscribe(legacyTok("unsub:a@b.com"))).toBeNull();
  });
  it("does not accept agency or admin tokens as unsubscribe tokens", () => {
    const s = makeSigner({ root: ROOT, prod: true });
    expect(s.verifyUnsubscribe(s.sign("agency", "unsub:a@b.com"))).toBeNull();
  });
});
