import { redirect } from "next/navigation";
import { api } from "@/lib/portail";

export async function GET(_: Request, { params }: { params: Promise<{ mission: string }> }) {
  const { mission } = await params;
  if (!/^[\da-f-]{36}$/i.test(mission)) return new Response(null, { status: 404 });
  const result = await api("/interventions/" + mission + "/rapport");
  if (result.status === 401) redirect("/?session=expiree");
  if (result.status === 409 || result.status === 503) {
    const message = result.status === 409 ? "preparation" : "indisponible";
    redirect("/tableau-de-bord/interventions/" + mission + "?message=" + message);
  }
  if (!result.ok) return new Response(null, { status: result.status });
  return new Response(result.body, { headers: {
    "Content-Type": "application/pdf",
    "Content-Disposition": 'attachment; filename="rapport-' + mission + '.pdf"',
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  } });
}
