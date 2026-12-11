import { api } from "@/lib/portail";

export async function GET(_: Request, { params }: { params: Promise<{ mission: string; piece: string }> }) {
  const { mission, piece } = await params;
  if (![mission, piece].every(id => /^[\da-f-]{36}$/i.test(id))) return new Response(null, { status: 404 });
  const result = await api("/interventions/" + mission + "/pieces-jointes/" + piece);
  if (!result.ok) return new Response(null, { status: result.status, headers: { "Cache-Control": "no-store" } });
  const headers = new Headers({ "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
  for (const key of ["Content-Type", "Content-Length", "Content-Disposition"]) {
    const value = result.headers.get(key);
    if (value) headers.set(key, value);
  }
  return new Response(result.body, { headers });
}
