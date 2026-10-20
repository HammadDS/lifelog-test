import { raw } from "@/lib/backend";

// Photos are private: the browser asks this server, which fetches them from the backend as the visitor.
export async function GET(_: Request, { params }: RouteContext<"/photos/[id]">) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) return new Response(null, { status: 404 });
  const res = await raw(`/photos/${id}`);
  if (!res?.ok) return new Response(null, { status: res?.status === 423 ? 423 : 404 });
  return new Response(res.body, {
    // no-store: a cached copy would still show after the journal is locked
    headers: { "content-type": res.headers.get("content-type") ?? "image/webp", "cache-control": "private, no-store" },
  });
}
