import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { getCurrentUser } from "@/lib/auth";
import { visibleTo } from "@/lib/feed";

/** A post's photo, only for people who can see the post. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first.", { status: 401 });
  const { id } = await params;
  const db = await getDb();
  const [row] = await db
    .select({ data: schema.postMedia.data, mime: schema.postMedia.mime })
    .from(schema.postMedia)
    .innerJoin(schema.announcements, eq(schema.postMedia.postId, schema.announcements.id))
    .where(and(eq(schema.postMedia.id, id), visibleTo(user)))
    .limit(1);
  if (!row) return new Response("Not found", { status: 404 });
  const b64 = row.data.slice(row.data.indexOf(",") + 1);
  return new Response(
    Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)),
    {
      headers: { "content-type": row.mime, "cache-control": "private, max-age=86400, immutable", "x-content-type-options": "nosniff" },
    },
  );
}
