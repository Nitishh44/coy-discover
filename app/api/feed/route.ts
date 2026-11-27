import { getFeed } from "@/lib/store";

export async function GET(): Promise<Response> {
  try {
    return Response.json(await getFeed(), {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("GET /api/feed failed", error);
    return Response.json({ error: "Unable to load the discovery feed." }, { status: 500 });
  }
}
