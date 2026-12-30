import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const handlers = pathToFileURL(path.resolve('src/utils/crashHandlers.js')).href;
const serverFile = path.resolve('src/server.js');
const SECRET = 'SECRET-HASH';

// Child processes run in an empty folder, so they can never load server/.env.
let folder;
beforeAll(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'stockflow-'));
  fs.writeFileSync(path.join(folder, 'broken.mjs'), `throw new Error('${SECRET}');`);
  // A signal makes a promise fail, like a forgotten "await" would.
  fs.writeFileSync(
    path.join(folder, 'crashOnSignal.mjs'),
    `process.on('SIGUSR2', () => { Promise.reject(new Error('${SECRET}')); });`,
  );
});
afterAll(() => fs.rmSync(folder, { recursive: true }));

function start(args, env = {}) {
  const child = spawn(process.execPath, args, { cwd: folder, env, timeout: 10_000 });
  const result = { child, output: '' };
  child.stdout.on('data', (data) => (result.output += data));
  child.stderr.on('data', (data) => (result.output += data));
  result.closed = once(child, 'close').then(([code, signal]) => ({ code, signal, output: result.output }));
  return result;
}

const run = (code) => start(['--input-type=module', '-e', code]).closed;
const countReports = (output) => output.match(/^(Uncaught exception|Unhandled rejection):/gm)?.length ?? 0;

describe('crash handlers', () => {
  it('are needed: Node alone prints the message and data of the error', async () => {
    const { output } = await run(`Promise.reject(Object.assign(new Error('${SECRET}'), { hash: '${SECRET}' }));`);
    expect(output).toContain(SECRET);
  });

  it.each([
    ['an exception', `setTimeout(() => { throw new Error('${SECRET}'); });`, 'Uncaught exception: Error'],
    ['a rejected promise', `Promise.reject(new TypeError('${SECRET}'));`, 'Unhandled rejection: TypeError'],
    ['a rejection that is not an Error', `Promise.reject('${SECRET}');`, 'Unhandled rejection: Unknown error'],
    ['a rejected plain object', `Promise.reject({ password: '${SECRET}' });`, 'Unhandled rejection: Unknown error'],
    ['a rejection without a reason', 'Promise.reject();', 'Unhandled rejection: Unknown error'],
    ['data in cause and properties', `Promise.reject(Object.assign(new Error('x', { cause: new Error('${SECRET}') }), { token: '${SECRET}' }));`, 'Unhandled rejection: Error'],
    ['an error event nobody listens to', `import { EventEmitter } from 'node:events'; setTimeout(() => new EventEmitter().emit('error', new Error('${SECRET}')));`, 'Uncaught exception: Error'],
    ['an error that cannot even be read', `Promise.reject({ get stack() { throw new Error('${SECRET}'); } });`, 'Unhandled rejection: the error could not be described'],
    ['an error while another module loads', `import './broken.mjs';`, ': Error'],
  ])('report %s once, without its data, and stop', async (_name, code, expected) => {
    const { code: exitCode, output } = await run(
      `import '${handlers}';\n${code}\nsetInterval(() => console.log('STILL RUNNING'), 300);`,
    );
    expect(exitCode).toBe(1);
    expect(output).toContain(expected);
    expect(countReports(output)).toBe(1);
    expect(output).not.toMatch(/SECRET|STILL RUNNING/);
  });

  it('report only the first of several errors', async () => {
    const { code, output } = await run(`import '${handlers}';
      Promise.reject(new Error('${SECRET}')); Promise.reject(new Error('${SECRET}'));
      setTimeout(() => { throw new Error('${SECRET}'); });`);
    expect(code).toBe(1);
    expect(countReports(output)).toBe(1);
  });
});

describe('the real server', () => {
  async function startServer() {
    const probe = net.createServer().listen(0);
    await once(probe, 'listening');
    const { port } = probe.address();
    probe.close();
    await once(probe, 'close');

    const server = start(['--import', './crashOnSignal.mjs', serverFile], {
      NODE_ENV: 'test',
      PORT: String(port),
      DATABASE_URL: 'postgresql://blocked:blocked@localhost:1/blocked', // never used here
      JWT_SECRET: 'test-secret-that-is-only-used-in-tests',
    });
    await expect.poll(() => server.output, { timeout: 8_000 }).toContain('running on');
    return { ...server, health: () => fetch(`http://localhost:${port}/api/health`) };
  }

  it('stops serving after an unhandled rejection, without printing its message', async () => {
    const server = await startServer();
    expect((await server.health()).status).toBe(200);
    server.child.kill('SIGUSR2');
    const { code, output } = await server.closed;
    expect(code).toBe(1);
    expect(countReports(output)).toBe(1);
    expect(output).not.toContain(SECRET);
    await expect(server.health()).rejects.toThrow();
  });

  it.each(['SIGTERM', 'SIGINT'])('still shuts down normally on %s', async (signal) => {
    const server = await startServer();
    server.child.kill(signal);
    const { code, output } = await server.closed;
    expect(code).toBe(0);
    expect(countReports(output)).toBe(0);
  });
});
