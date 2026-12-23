import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { readFile, readdir } from 'node:fs/promises';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';
import { hash } from 'bcryptjs';
import assert from 'node:assert/strict';
import { provision } from './provision.mjs';
const run = promisify(execFile);
if (
  (await readdir('.')).some((name) =>
    /^\.env(?:$|\.(?:local|production|production\.local)$)/.test(name)
  )
)
  throw Error(
    'Use a fresh checkout without local or production environment files.'
  );

async function port() {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const result = String(server.address().port);
  server.close();
  await once(server, 'close');
  return result;
}
const secret = () => randomBytes(32).toString('hex');
const env = {
  ...process.env,
  PG_OWNER: secret(),
  PG_READER: secret(),
  PG_HOST: secret(),
  PG_PORT: await port(),
  BOOTSTRAP: secret(),
  SIGNING: secret(),
  ENCRYPTION: randomBytes(32).toString('base64'),
  BI_PORT: await port(),
  APP_PORT: await port(),
};
while (env.APP_PORT === env.BI_PORT) env.APP_PORT = await port();
while ([env.BI_PORT, env.APP_PORT].includes(env.PG_PORT))
  env.PG_PORT = await port();
const base = 'http://127.0.0.1:' + env.BI_PORT;
const origin = 'http://127.0.0.1:' + env.APP_PORT;
const project = 'fb-starter-' + secret().slice(0, 10);
if (process.argv[2] === '--cleanup') {
  const id = process.argv[3];
  if (!/^fb-starter-[0-9a-f]{10}$/.test(id))
    throw Error('Expected a printed fb-next project ID');
  await run(
    'docker',
    ['compose', '-f', 'analytics/compose.yaml', '-p', id, 'down', '-v'],
    { env }
  );
  process.exit(0);
}
async function compose(args, input = '') {
  const task = run(
    'docker',
    ['compose', '-f', 'analytics/compose.yaml', '-p', project, ...args],
    { env, timeout: 360000, maxBuffer: 8 * 1024 * 1024 }
  );
  task.child.stdin.on('error', () => {});
  task.child.stdin.end(input);
  return (await task).stdout.trim();
}
async function ready(url) {
  for (let i = 0; i < 80; i++) {
    if (
      await fetch(url, { signal: AbortSignal.timeout(2000) })
        .then((r) => r.ok)
        .catch(() => false)
    )
      return;
    await delay(500);
  }
  throw Error('Startup timeout');
}
let next,
  started = false,
  stage = 'Next build';
const controller = new AbortController();
for (const s of ['SIGTERM', 'SIGINT'])
  process.once(s, () => controller.abort());
const check = process.argv.includes('--verify');
try {
  const cli = 'node_modules/next/dist/bin/next';
  const nodeEnv = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    NEXT_TELEMETRY_DISABLED: '1',
    POSTGRES_URL:
      'postgresql://starter:' +
      env.PG_HOST +
      '@127.0.0.1:' +
      env.PG_PORT +
      '/postgres',
    BASE_URL: origin,
    AUTH_SECRET: secret(),
    STRIPE_SECRET_KEY: 'offline-fixture',
  };
  await run(process.execPath, [cli, 'build', '--webpack'], {
    env: nodeEnv,
    timeout: 240000,
  });
  controller.signal.throwIfAborted();
  stage = 'Docker Compose';
  console.log('Starting PostgreSQL and FlashBoard in ' + project);
  started = true;
  await compose(['up', '-d', '--wait', '--wait-timeout', '150']);
  stage = 'read-only PostgreSQL fixture';
  const sql = (q) =>
    compose(
      [
        'exec',
        '-T',
        'warehouse',
        'psql',
        '-U',
        'postgres',
        '-X',
        '-qAt',
        '-v',
        'ON_ERROR_STOP=1',
      ],
      q
    );
  await sql(
    await readFile('lib/db/migrations/0000_soft_the_anarchist.sql', 'utf8')
  );
  const digest = await hash('sample-only', 10);
  assert.match(digest, /^[$.a-zA-Z0-9/]+$/);
  await sql(
    "INSERT INTO users(email,password_hash) SELECT name || '@example.invalid', '" +
      digest +
      "' FROM unnest(ARRAY['ada','ben','cam']) AS name;"
  );
  await sql(await readFile('analytics/setup.sql', 'utf8'));
  assert.equal(
    await sql(
      "SELECT has_column_privilege('reporter','activity_logs','user_id','SELECT') OR has_table_privilege('reporter','users','SELECT') OR has_table_privilege('reporter','activity_logs','INSERT')"
    ),
    'f'
  );
  stage = 'service health';
  await ready(base + '/api/health');
  stage = 'dashboard provisioning';
  const config = await provision(base, env);
  controller.signal.throwIfAborted();
  stage = 'Next.js host';
  next = spawn(
    process.execPath,
    [cli, 'start', '-H', '127.0.0.1', '-p', env.APP_PORT],
    { env: { ...nodeEnv, ...config, APP_ORIGIN: origin }, stdio: 'ignore' }
  );
  await ready(origin + '/sign-in');
  console.log(
    'Open ' +
      origin +
      '/sign-in' +
      ' · synthetic accounts only · Ctrl+C removes this sample.'
  );
  stage = 'browser verification';
  if (check) await (await import('./verify.mjs')).verify(origin, config, sql);
  else if (!controller.signal.aborted)
    await Promise.race([once(next, 'exit'), once(controller.signal, 'abort')]);
} catch (error) {
  if (!controller.signal.aborted) {
    if (stage === 'browser verification')
      console.error(
        'Check browser setup and the expected authorization results in analytics/verify.mjs.'
      );
    console.error(
      'Failed during',
      stage,
      error.code ?? error.name,
      error.status ?? '',
      error.details?.issues?.map?.((i) => i.path) ?? ''
    );
    process.exitCode = 1;
  }
} finally {
  if (next && next.exitCode === null) next.kill('SIGTERM');
  if (started)
    await compose(['down', '-v']).catch(() => {
      console.error(
        'Clean up this fixture with node analytics/run.mjs --cleanup ' +
          project +
          ''
      );
      process.exitCode = 1;
    });
}
