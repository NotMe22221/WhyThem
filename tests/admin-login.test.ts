import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wt-admin-login-"));
process.env.PGLITE_DIR = dir;

let attempt: typeof import("@/lib/admin-login").adminLoginAttempt;
let LIMITS: typeof import("@/lib/admin-login").ADMIN_LOGIN;
beforeAll(async () => {
  const mod = await import("@/lib/admin-login");
  attempt = mod.adminLoginAttempt;
  LIMITS = mod.ADMIN_LOGIN;
}, 60_000);
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("admin login brake", () => {
  it("correct passwords don't use up the budget", async () => {
    for (let i = 0; i < LIMITS.ipFailures + 5; i++) expect(await attempt("owner-1", true)).toBe("ok");
  });

  it("an IP is refused after too many wrong passwords, even with the right one", async () => {
    for (let i = 0; i < LIMITS.ipFailures; i++) expect(await attempt("guesser", false)).toBe("wrong");
    expect(await attempt("guesser", false)).toBe("limit");
    expect(await attempt("guesser", true)).toBe("limit");
  });

  it("a parallel burst from one IP gets at most the per-IP number of password checks", async () => {
    const results = await Promise.all(Array.from({ length: 40 }, () => attempt("burst", false)));
    expect(results.filter((r) => r === "wrong").length).toBeLessThanOrEqual(LIMITS.ipFailures);
  });

  it("the correct password is not blocked by the global failure counter", async () => {
    // Attackers fill the global failure bucket from many IPs.
    for (let ip = 0; ip < 6; ip++) for (let i = 0; i < LIMITS.ipFailures; i++) await attempt(`attacker-${ip}`, false);
    // The owner, on a clean IP, still gets in.
    expect(await attempt("owner-2", true)).toBe("ok");
    // An attacker IP that has already failed can't land a right guess while the global bucket is full.
    await attempt("attacker-late", false);
    expect(await attempt("attacker-late", true)).toBe("limit");
  });
});
