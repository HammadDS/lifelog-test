import { redirect } from "next/navigation";
import { raw, refused } from "@/lib/backend";

// "Download everything" on the settings page: the visitor's full export as a JSON file. The backend writes it as it
// goes and this passes the stream straight through, so a year of photos is never held in memory here either.
export async function GET() {
  const res = await raw("/me/export").catch(() => undefined); // undefined: backend unreachable
  if (res === null) redirect("/signin");
  if (res?.status === 401) await refused();
  if (res?.status === 423) redirect("/lock");
  if (!res?.ok || !res.body) return new Response("Nothing to download yet.", { status: 404 });
  const date = new Date().toISOString().slice(0, 10);
  return new Response(res.body, {
    headers: {
      "content-type": "application/json",
      "content-disposition": `attachment; filename="lifelog-${date}.json"`,
    },
  });
}
