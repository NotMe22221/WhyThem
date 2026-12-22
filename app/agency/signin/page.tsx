import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { createMagicLink } from "@/lib/fulfill";
import { sendMagicLink } from "@/lib/email";
import { rateLimit } from "@/lib/reports";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Agency sign-in", robots: { index: false } };

async function requestLink(formData: FormData) {
  "use server";
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!email || !(await rateLimit(`signin:${email}`, 5, 36e5))) return;
  const db = await getDb();
  const rows = await db
    .select({ id: schema.agencies.id })
    .from(schema.agencies)
    .innerJoin(schema.customers, eq(schema.customers.id, schema.agencies.customerId))
    .where(eq(schema.customers.email, email));
  for (const a of rows.slice(0, 3)) await sendMagicLink(email, await createMagicLink(email, a.id));
}

async function SignInInner(props: PageProps<"/agency/signin">) {
  const sp = await props.searchParams;
  return (
    <div className="mx-auto max-w-md px-5 py-20">
      <h1 className="text-2xl font-semibold tracking-tight">Agency sign-in</h1>
      {sp.expired && <p className="mt-3 text-sm text-red-700">That sign-in link has expired or was already used. Request a new one.</p>}
      {sp.sent ? (
        <p className="mt-4 text-sm text-muted">If that email has an agency account, a sign-in link is on its way. It works for 30 minutes.</p>
      ) : (
        <form
          action={async (fd) => {
            "use server";
            await requestLink(fd);
            const { redirect } = await import("next/navigation");
            redirect("/agency/signin?sent=1");
          }}
          className="card mt-6 space-y-3 p-6"
        >
          <input className="input" type="email" name="email" placeholder="you@agency.com" required />
          <button className="btn-primary w-full">Email me a sign-in link</button>
        </form>
      )}
    </div>
  );
}

export default function SignIn(props: PageProps<"/agency/signin">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <SignInInner {...props} />
    </Suspense>
  );
}
