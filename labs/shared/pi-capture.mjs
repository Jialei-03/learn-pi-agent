// Shared environment for recording the official CLI. No model, loop or tools
// are implemented here. The only input file is read from the pinned Git object.
import { spawnSync, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

export const piVersion = '1.5.0';
export const piCommit = 'f9a26365568127461c47a07a37dcb42c140a3ac5';
export const model = 'MiniMax-M3.1-Flash';
export const provider = 'course-minimax';
export const prompt = '请先用 read 工具读取 README.md 从第 13 行起的 3 行，再根据这几行用一句中文说明 Pi 是什么。';
const repo = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');
export const sandboxArgs = ['--no-extensions', '--no-skills', '--no-prompt-templates', '--tools', 'read', '--offline'];
export const loadLines = raw => raw.trim().split('\n').filter(Boolean).map(line => JSON.parse(line));

export function captureWorkspace() {
  const key = process.env.MINIMAX_API_KEY;
  if (!key) throw Error('Set MINIMAX_API_KEY in the environment.');
  const api = new URL(process.env.MINIMAX_BASE_URL ?? 'https://api.minimaxi.com/v1');
  assert.equal(api.protocol, 'https:');
  const upstream = resolve(process.env.PI_SRC ?? join(repo, '../pi-v1.5.0'));
  assert.equal(execFileSync('git', ['-C', upstream, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), piCommit);
  const cli = join(repo, 'node_modules/@earendil-works/pi-coding-agent/dist/cli.js');
  assert.equal(JSON.parse(readFileSync(join(dirname(cli), '../package.json'))).version, piVersion);
  const readme = execFileSync('git', ['-C', upstream, 'show', piCommit + ':README.md']);
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pi-course-read-')));
  const cwd = join(root, 'project');
  const home = join(root, 'home');
  const agent = join(root, 'agent');
  const close = () => rmSync(root, { recursive: true, force: true });
  try {
    for (const dir of [cwd, home, agent]) mkdirSync(dir, { mode: 0o700 });
    writeFileSync(join(cwd, 'README.md'), readme);
    writeFileSync(join(agent, 'models.json'), JSON.stringify({ providers: { [provider]: {
      baseUrl: api.href, api: 'openai-completions', apiKey: '$MINIMAX_API_KEY',
      models: [{ id: model, compat: { supportsStore: false, supportsDeveloperRole: false } }],
    } } }), { mode: 0o600 });
  } catch (e) {
    close();
    throw e;
  }
  const env = { PATH: process.env.PATH, HOME: home, PI_CODING_AGENT_DIR: agent, PI_OFFLINE: '1', MINIMAX_API_KEY: key };
  for (const k of ['HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'https_proxy', 'http_proxy', 'no_proxy', 'NODE_EXTRA_CA_CERTS', 'NODE_USE_ENV_PROXY']) {
    if (process.env[k]) env[k] = process.env[k];
  }

  function sanitize(k, v) {
    if (['thinkingSignature', 'signature', 'textSignature'].includes(k)) return undefined;
    if (typeof v === 'string' && /^(thinking|reasoning|reasoning_content|reasoning_text|reasoning_details)$/.test(k)) return '[redacted]';
    if (v && typeof v === 'object' && (k === 'reasoning_details' || k === 'thinking')) return '[redacted]';
    if (typeof v !== 'string') return v;
    return v.replaceAll(key, '[redacted]').replaceAll(api.host, '[endpoint]')
      .replaceAll(cwd, '/work/project').replaceAll(root, '/work/pi-capture')
      .replaceAll(repo, '/work/learn-pi-agent')
      .replace(/<think>[\s\S]*?<\/think>/gi, '<think>[redacted]</think>');
  }
  function save(path, value) {
    const serialized = JSON.stringify(value, sanitize, 2) + '\n';
    assert.ok(!serialized.includes(key) && !serialized.includes(root) && !serialized.includes(repo));
    assert.ok(!serialized.match(/\/(?:Users|home)\/[^/]+\//), 'Unexpected host path in record');
    mkdirSync(dirname(path), { recursive: true });
    const part = path + '.' + process.pid + '.partial';
    writeFileSync(part, serialized);
    renameSync(part, path);
  }
  function print(args, extraEnv = {}) {
    return spawnSync(process.execPath, [cli, ...args], {
      cwd, env: { ...env, ...extraEnv }, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 150_000,
    });
  }
  const fixture = { file: 'README.md', commit: piCommit, sha256: createHash('sha256').update(readme).digest('hex') };
  const endpointType = ['api.minimax.io', 'api.minimaxi.com'].includes(api.hostname) ? 'official MiniMax endpoint' : 'configured HTTPS gateway';
  return { root, cwd, env, cli, apiOrigin: api.origin, fixture, endpointType, print, save, close };
}
