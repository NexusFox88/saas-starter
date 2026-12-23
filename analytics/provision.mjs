import { createClient } from '@flash_board/client';
export async function provision(baseUrl, env) {
  const api = createClient({ baseUrl, token: env.BOOTSTRAP });
  const connection = await api.createConnection({
    name: 'Team events',
    connectionString:
      'postgresql://reporter:' + env.PG_READER + '@warehouse:5432/postgres',
  });
  const dataset = await api.createDataset({
    name: 'Activity',
    connectionId: connection.id,
    schema: 'public',
    table: 'activity_logs',
    columns: ['team_id', 'action'],
  });
  const dashboard = await api.createDashboard({
    title: 'Team activity',
    charts: [
      {
        id: 'activity',
        type: 'bar',
        title: 'Events by action',
        x: 'action',
        y: 'events',
        query: {
          datasetId: dataset.id,
          dimensions: ['action'],
          metrics: [{ op: 'count', as: 'events' }],
          orderBy: [{ field: 'action', direction: 'asc' }],
        },
      },
    ],
  });
  const issuer = await api.createServiceCredential({
    name: 'Starter issuer',
    connectionIds: [connection.id],
    scopes: ['embeds:write'],
    expiresIn: 3600,
  });
  return {
    FB_URL: baseUrl,
    FB_ISSUER: issuer.token,
    FB_DASHBOARD: dashboard.id,
  };
}
