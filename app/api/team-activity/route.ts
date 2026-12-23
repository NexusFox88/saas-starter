import 'server-only';
import { createClient } from '@flash_board/client';
import { eq } from 'drizzle-orm';
import { getUser } from '@/lib/db/queries';
import { db } from '@/lib/db/drizzle';
import { teamMembers } from '@/lib/db/schema';

function reply(status: number, body: unknown = {}) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

export async function GET(request: Request) {
  if (new URL(request.url).search) return reply(400);
  const user = await getUser().catch(() => null);
  if (!user) return reply(401);
  // This starter has no team selector. Fail closed on ambiguous membership.
  const memberships = await db
    .select({ id: teamMembers.teamId, role: teamMembers.role })
    .from(teamMembers)
    .where(eq(teamMembers.userId, user.id))
    .limit(2);
  if (memberships.length !== 1 || memberships[0].role !== 'owner')
    return reply(403);
  const teamId = memberships[0].id;
  const { FB_URL: baseUrl, FB_ISSUER, FB_DASHBOARD, BASE_URL } = process.env;
  if (!baseUrl || !FB_ISSUER || !FB_DASHBOARD || !BASE_URL) return reply(503);

  const issuer = createClient({ baseUrl, token: FB_ISSUER, timeoutMs: 8000 });
  try {
    const origin = new URL(BASE_URL).origin;
    const accessKey = crypto.randomUUID();
    const session = await issuer.createEmbed(FB_DASHBOARD, {
      accessKey,
      allowedOrigins: [origin],
      expiresIn: 60,
      rowFilters: [{ field: 'team_id', op: 'eq', value: teamId }],
    });
    try {
      const viewer = createClient({
        baseUrl,
        token: session.token,
        timeoutMs: 8000,
        fetch: (url, init) => {
          const headers = new Headers(init?.headers);
          headers.set('Origin', origin);
          return fetch(url, { ...init, headers, cache: 'no-store' });
        },
      });
      const result = await viewer.queryChart(FB_DASHBOARD, 'activity', []);
      return reply(
        200,
        result.rows.map(({ action, events }) => ({
          action: String(action),
          events: Number(events),
        }))
      );
    } finally {
      await issuer.revokeEmbedSessions(FB_DASHBOARD, { accessKey });
    }
  } catch {
    return reply(502);
  }
}
