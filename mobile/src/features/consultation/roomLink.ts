/** Reading the 100ms room out of the link GET /api/video/appointments/:id/join returns (supabase/functions/api/integrations/hms.ts). */

/** The room code in a 100ms Prebuilt link (https://<sub>.app.100ms.live/meeting/<code>?name=&userId=). */
export function roomFromLink(link: string): { roomCode: string; userId?: string; name?: string } | null {
  const match = /\.100ms\.live\/(?:meeting|preview|streaming\/meeting)\/([A-Za-z0-9_-]+)/.exec(link);
  if (!match) return null;
  const queryAt = link.indexOf("?");
  const query = new URLSearchParams(queryAt >= 0 ? link.slice(queryAt + 1) : "");
  return { roomCode: match[1], userId: query.get("userId") || undefined, name: query.get("name") || undefined };
}
