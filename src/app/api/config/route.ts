import { serverConfig } from "@/lib/server/gateway";
export const dynamic = "force-dynamic";
export function GET() {
  return Response.json(serverConfig(), {
    headers: { "Cache-Control": "no-store" },
  });
}
