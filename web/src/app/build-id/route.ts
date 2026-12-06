// The build this server runs. The Windows kassa polls it: a different value than its own means a new site version.
export const dynamic = "force-dynamic";

export function GET() {
  return new Response(process.env.NEXT_PUBLIC_BUILD_ID ?? "", {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}
