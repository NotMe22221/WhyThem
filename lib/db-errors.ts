/** Postgres unique violation (SQLSTATE 23505), however the driver wraps it (drizzle puts it in `cause`). */
export function isUniqueViolation(e: unknown): boolean {
  let x = e as { code?: unknown; cause?: unknown } | null | undefined;
  for (let i = 0; x && i < 5; i++, x = x.cause as typeof x) {
    if (x.code === "23505") return true;
  }
  return false;
}
