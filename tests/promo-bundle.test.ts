/**
 * The hidden promo codes stay hidden: lib/promos.ts (every code and where it's hidden) is server-only, no client
 * component reaches it, and the built client JavaScript contains none of the codes. Only the console code
 * (FOUNDTHEM10, passed in as a prop because the console is where it's hidden) may appear there; the launch code never
 * does (the server passes it to pages only while Stripe accepts it).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PROMOS } from "@/lib/promos";

const root = path.resolve(__dirname, "..");
const SRC = ["app", "components", "lib"];
const isSource = (f: string) => /\.(ts|tsx)$/.test(f) && !f.endsWith(".d.ts");

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (isSource(p)) out.push(p);
  }
  return out;
}
const files = SRC.flatMap((d) => walk(path.join(root, d)));

/** Local modules a file imports at runtime ("@/..." and relative; `import type` is erased, so it doesn't count). */
function runtimeImports(file: string): string[] {
  const src = fs.readFileSync(file, "utf8");
  const out: string[] = [];
  for (const m of src.matchAll(/^\s*(import|export)\s+(?!type\s)[^;]*?from\s+["']([^"']+)["']|^\s*import\s+["']([^"']+)["']/gm)) {
    const spec = m[2] ?? m[3];
    const base = spec.startsWith("@/") ? path.join(root, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(file), spec) : null;
    if (!base) continue;
    const hit = [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")].find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
    if (hit) out.push(hit);
  }
  return out;
}
const isClient = (file: string) => /^\s*["']use client["']/.test(fs.readFileSync(file, "utf8"));

const secret = PROMOS.map((p) => p.code).filter((c) => c !== "FOUNDTHEM10");

describe("hidden promo codes stay on the server", () => {
  it("lib/promos.ts is server-only (a client import fails the build)", () => {
    expect(fs.readFileSync(path.join(root, "lib/promos.ts"), "utf8")).toMatch(/^import "server-only";/);
  });

  it("no client component reaches lib/promos.ts, directly or through other modules", () => {
    const promos = path.join(root, "lib/promos.ts");
    const bad: string[] = [];
    for (const start of files.filter(isClient)) {
      const seen = new Set<string>();
      const stack = [start];
      while (stack.length) {
        const f = stack.pop()!;
        if (seen.has(f)) continue;
        seen.add(f);
        if (f === promos) {
          bad.push(path.relative(root, start));
          break;
        }
        stack.push(...runtimeImports(f));
      }
    }
    expect(bad).toEqual([]);
  });

  it("no client source file spells out a hidden code", () => {
    // Comments may name a code (they're stripped from the bundle); code may not.
    const code = (f: string) => fs.readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    const bad = files.filter(isClient).filter((f) => secret.some((c) => code(f).includes(c)));
    expect(bad.map((f) => path.relative(root, f))).toEqual([]);
  });

  // After `next build`: the real client chunks. Skipped when there's no build, or it's older than the source.
  const chunks = path.join(root, ".next/static/chunks");
  const buildId = path.join(root, ".next/BUILD_ID");
  const fresh = fs.existsSync(buildId) && fs.existsSync(chunks) && files.every((f) => fs.statSync(f).mtimeMs <= fs.statSync(buildId).mtimeMs);
  it.skipIf(!fresh)("the built client JavaScript contains none of the hidden codes", () => {
    const all: string[] = [];
    const collect = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) collect(p);
        else if (p.endsWith(".js")) all.push(p);
      }
    };
    collect(chunks);
    expect(all.length).toBeGreaterThan(0);
    const found = all.flatMap((f) => {
      const src = fs.readFileSync(f, "utf8");
      return [...secret, "hardest one", "hiddenIn"].filter((c) => src.includes(c)).map((c) => `${c} in ${path.basename(f)}`);
    });
    expect(found).toEqual([]);
  });
});
