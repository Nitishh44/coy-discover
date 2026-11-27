import { getMatches } from "@/lib/store";

export async function GET(): Promise<Response> {
  try {
    return Response.json(await getMatches(), {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("GET /api/matches failed", error);
    return Response.json({ error: "Unable to load matches." }, { status: 500 });
  }
}
