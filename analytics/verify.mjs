import { chromium } from 'playwright';
import assert from 'node:assert/strict';

export async function verify(origin, config, sql) {
  const browser = await chromium.launch();
  try {
    const endpoint = origin + '/api/team-activity';
    const anonymous = await browser.newContext();
    assert.equal((await anonymous.request.get(endpoint)).status(), 401);
    await anonymous.close();
    for (const [user, width, events] of [
      ['ada', 1440, 4],
      ['ben', 390, 2],
      ['cam', 390, 0],
    ]) {
      const context = await browser.newContext({
        viewport: { width, height: 890 },
      });
      const page = await context.newPage();
      let queries = 0;
      page.on('request', (req) => {
        if (req.url() === endpoint) queries++;
      });
      await page.goto(origin + '/sign-in');
      await page.locator('input[name="email"]').fill(user + '@example.invalid');
      await page.locator('input[name="password"]').fill('sample-only');
      await page.locator('button[type="submit"]').first().click();
      await page.waitForURL('**/dashboard', { timeout: 15000 });
      const response = page.waitForResponse((r) => r.url() === endpoint, {
        timeout: 12000,
      });
      await page.goto(origin + '/dashboard/activity');
      const result = await response;
      const panel = page.getByTestId('team-activity');
      const report = { user, width, events, status: result.status() };
      if (!events) {
        assert.equal(report.status, 403);
        await panel.getByText(/owners only/).waitFor();
      } else {
        assert.equal(report.status, 200);
        assert.match(result.headers()['cache-control'], /no-store/);
        const rows = await result.json();
        const selected = user === 'ada' ? 1 : 2;
        const source = await sql(
          'SELECT action,count(*) FROM activity_logs WHERE team_id=' +
            selected +
            ' GROUP BY action ORDER BY action;'
        );
        assert.equal(
          rows.map((r) => r.action + '|' + r.events).join('\n'),
          source
        );
        await panel.getByText(events + ' events · All time').waitFor();
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth
          ),
          true
        );
        if (process.env.CAPTURE === '1')
          await panel.screenshot({ path: 'analytics/team-' + width + '.png' });
        const count = queries;
        await panel.getByText('Show table').click();
        await panel.getByText('Show bars').waitFor();
        assert.equal(queries, count);
        assert.equal(JSON.stringify(rows).includes(config.FB_ISSUER), false);
        await page.getByText('Show bars').click();
        assert.equal(queries, count);
        report.override = (
          await context.request.get(endpoint + '?team_id=2')
        ).status();
        assert.equal(report.override, 400);
        if (user === 'ada') {
          await sql("UPDATE team_members SET role='member' WHERE user_id=1;");
          report.downgrade = (await context.request.get(endpoint)).status();
          assert.equal(report.downgrade, 403);
          await page.reload();
          await panel.getByText(/owners only/).waitFor();
          assert.equal(await panel.getByText(/All time/).count(), 0);
        }
      }
      console.log(JSON.stringify(report));
      await context.close();
    }
  } finally {
    await browser.close();
  }
}
