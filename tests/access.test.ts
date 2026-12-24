import { describe, expect, it } from "vitest";
import { reportAccess, tokenOk } from "@/lib/access";

const r = { accessToken: "owner-token-aaaaaaaaaaaa", shareToken: "share-token-bbbbbbbbbbbb" };

describe("report access", () => {
  it("the owner token gives owner access", () => {
    expect(reportAccess(r, r.accessToken, null)).toBe("owner");
  });
  it("the share token is read-only, and never counts as the owner token", () => {
    expect(reportAccess(r, null, r.shareToken)).toBe("viewer");
    expect(reportAccess(r, r.shareToken, null)).toBeNull();
  });
  it("nothing (or a wrong token) gives no access", () => {
    expect(reportAccess(r, null, null)).toBeNull();
    expect(reportAccess(r, "nope", "nope")).toBeNull();
  });
  it("a report without a share token can't be opened with an empty one", () => {
    expect(reportAccess({ accessToken: "x".repeat(20), shareToken: null }, null, "")).toBeNull();
    expect(tokenOk(null, "")).toBe(false);
    expect(tokenOk("", "")).toBe(false);
  });
});
