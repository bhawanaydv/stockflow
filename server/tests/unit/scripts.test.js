import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import dotenv from 'dotenv';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const setJwtSecret = path.resolve('scripts/setJwtSecret.js');
const createAdmin = path.resolve('scripts/createAdmin.js');
let folder;

// Scripts run in an empty temporary folder, never next to the real .env.
beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'stockflow-'));
});
afterEach(() => fs.rmSync(folder, { recursive: true }));

function run(script, ...args) {
  const { status, stdout, stderr } = spawnSync('node', [script, ...args], { cwd: folder, encoding: 'utf8' });
  return { status, output: stdout + stderr };
}
const writeEnv = (text) => fs.writeFileSync(path.join(folder, '.env'), text);
const readEnv = () => fs.readFileSync(path.join(folder, '.env'), 'utf8');

describe('npm run jwt:secret', () => {
  it.each([
    ['fills an empty line in place', 'A=1\nJWT_SECRET=\nB=2\n', /^A=1\nJWT_SECRET="[\w-]{43}"\nB=2\n$/],
    ['adds a missing line', 'A=1\n', /^A=1\nJWT_SECRET="[\w-]{43}"\n$/],
    ['adds a line when the file has no final newline', 'A=1', /^A=1\nJWT_SECRET="[\w-]{43}"\n$/],
    ['ignores a commented line', '# JWT_SECRET=x\n', /^# JWT_SECRET=x\nJWT_SECRET="[\w-]{43}"\n$/],
  ])('%s', (_name, before, after) => {
    writeEnv(before);
    const { status, output } = run(setJwtSecret);
    expect(status).toBe(0);
    expect(readEnv()).toMatch(after);
    expect(output).not.toContain(dotenv.parse(readEnv()).JWT_SECRET);
  });

  it('keeps an existing secret, however often it runs', () => {
    writeEnv('JWT_SECRET=existing\n');
    run(setJwtSecret);
    expect(run(setJwtSecret).output).toContain('already set');
    expect(readEnv()).toBe('JWT_SECRET=existing\n');
  });

  it('replaces the secret only with --rotate', () => {
    writeEnv('JWT_SECRET=existing\nA=1\n');
    expect(run(setJwtSecret, '--rotate').status).toBe(0);
    expect(readEnv()).toMatch(/^JWT_SECRET="[\w-]{43}"\nA=1\n$/);
  });

  it('changes nothing if there are duplicate lines or no file', () => {
    expect(run(setJwtSecret).status).toBe(1);
    const duplicated = 'JWT_SECRET=first-value\nJWT_SECRET=second-value\n';
    writeEnv(duplicated);
    const { status, output } = run(setJwtSecret);
    expect(status).toBe(1);
    expect(output).not.toMatch(/first-value|second-value/);
    expect(readEnv()).toBe(duplicated);
  });

  it('leaves the file readable only by its owner', () => {
    writeEnv('A=1\n');
    run(setJwtSecret);
    expect(fs.statSync(path.join(folder, '.env')).mode & 0o777).toBe(0o600);
  });
});

describe('npm run admin:create', () => {
  it('refuses arguments and does not repeat them', () => {
    const { status, output } = run(createAdmin, 'my-password');
    expect(status).toBe(1);
    expect(output).toContain('takes no arguments');
    expect(output).not.toContain('my-password');
  });

  it('refuses to run without an interactive terminal', () => {
    const { status, output } = run(createAdmin);
    expect(status).toBe(1);
    expect(output).toContain('interactive terminal');
  });
});
