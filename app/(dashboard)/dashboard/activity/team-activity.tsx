'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

type Result = { action: string; events: number }[];

export default function TeamActivity() {
  const [values, setValues] = useState<Result>();
  const [message, setMessage] = useState('Loading team activity…');
  const [version, setVersion] = useState(0);
  const [table, setTable] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    const refresh = () => {
      setValues(undefined);
      setMessage('Loading team activity…');
      setVersion((v) => v + 1);
    };
    window.addEventListener('focus', refresh);
    fetch('/api/team-activity', { cache: 'no-store', signal })
      .then(async (response) => {
        const data = response.ok ? await response.json() : undefined;
        if (signal.aborted) return;
        setValues(data);
        setMessage(
          response.ok
            ? 'No events yet.'
            : response.status === 403
              ? 'Team totals are available to owners only.'
              : 'Team totals unavailable.'
        );
      })
      .catch(() => {
        if (!signal.aborted) {
          setValues(undefined);
          setMessage('Team totals unavailable.');
        }
      });
    return () => {
      controller.abort();
      window.removeEventListener('focus', refresh);
    };
  }, [version]);
  const total = values?.reduce((sum, item) => sum + item.events, 0) ?? 0;
  return (
    <Card className="mb-6" data-testid="team-activity">
      <CardHeader className="flex items-center justify-between gap-2">
        <CardTitle>Team activity</CardTitle>
        {total > 0 && (
          <button
            className="text-sm font-medium underline underline-offset-4"
            onClick={() => setTable((t) => !t)}
          >
            {table ? 'Show bars' : 'Show table'}
          </button>
        )}
      </CardHeader>
      <CardContent>
        {!values?.length ? (
          <p role="status">{message}</p>
        ) : (
          <>
            <p className="text-sm text-gray-500 mb-4">
              {total} events · All time
            </p>
            <table className="w-full text-sm">
              <thead className={table ? '' : 'sr-only'}>
                <tr>
                  <th className="text-left">Action</th>
                  <th className="text-right">Events</th>
                </tr>
              </thead>
              <tbody>
                {values.map((row) => (
                  <tr key={row.action}>
                    <th
                      scope="row"
                      className="text-left font-medium py-2.5 pr-3 capitalize"
                    >
                      {row.action.replaceAll('_', ' ').toLowerCase()}
                    </th>
                    <td className="text-right tabular-nums w-1/2">
                      <div className="flex items-center justify-end gap-3">
                        {!table && (
                          <div
                            aria-hidden="true"
                            className="w-full rounded bg-gray-100 h-2"
                          >
                            <div
                              className="rounded bg-orange-600 h-full"
                              style={{
                                width: (100 * row.events) / total + '%',
                              }}
                            />
                          </div>
                        )}
                        {row.events}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </CardContent>
    </Card>
  );
}
