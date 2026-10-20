import { read } from "@/lib/backend";

// "Download everything" on the settings page: the visitor's full export as a JSON file.
export async function GET() {
  const data = await read<unknown>("/me/export");
  if (data === null) return new Response("Nothing to download yet.", { status: 404 });
  const date = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json",
      "content-disposition": `attachment; filename="lifelog-${date}.json"`,
    },
  });
}
