import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * /media/<id> is normally answered in the browser by the media worker, straight from
 * Google Drive. If a request gets here anyway (worker not running), send it to the
 * server route instead.
 */
export async function GET(request: Request, ctx: RouteContext<"/media/[id]">) {
  const { id } = await ctx.params;
  const download = new URL(request.url).searchParams.has("download");
  return NextResponse.redirect(new URL(`/api/${download ? "download" : "stream"}/${encodeURIComponent(id)}`, request.url), 307);
}
