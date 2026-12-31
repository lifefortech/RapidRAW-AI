import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const repo = 'lifefortech/RapidRAW-AI';
const config = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
const version = config.version;
const tag = 'v' + version;
const root = 'https://github.com/' + repo + '/releases/';
const command = process.argv[2];
const dir = process.argv[3] ?? 'deliver';
if (!/^\d+\.\d+\.\d+$/.test(version) || !['check', 'sign'].includes(command))
  throw Error('Expected check or sign and a stable version');
if (process.env.GITHUB_REF_TYPE === 'tag' && process.env.GITHUB_REF_NAME !== tag) throw Error('Tag must equal ' + tag);
if (
  config.plugins.updater.endpoints[0] !== root + 'latest/download/latest.json' ||
  !config.plugins.updater.requireSignedVersion
)
  throw Error('Unexpected updater configuration');
console.log('RapidRAW AI', tag);
if (command === 'check') process.exit(0);
if (process.env.GITHUB_REPOSITORY && process.env.GITHUB_REPOSITORY !== repo)
  throw Error('Unexpected release repository');
if (!process.env.TAURI_SIGNING_PRIVATE_KEY && !process.env.TAURI_SIGNING_PRIVATE_KEY_PATH)
  throw Error('Missing updater signing key');
const files = readdirSync(dir);
const macArm = 'RapidRAW-darwin-aarch64.app.tar.gz';
const macIntel = 'RapidRAW-darwin-x86_64.app.tar.gz';
const win = 'RapidRAW_' + version + '_x64-setup.exe';
const expected = [macArm, macIntel, win, 'RapidRAW_' + version + '_aarch64.dmg', 'RapidRAW_' + version + '_x64.dmg'];
if (
  files.length !== expected.length ||
  expected.some((file) => !files.includes(file) || !statSync(join(dir, file)).size)
)
  throw Error('Expected exactly the five desktop packages for ' + tag);
const cli = join('node_modules', '@tauri-apps', 'cli', 'tauri.js');
const platforms = {};
const keyId = Buffer.from(
  Buffer.from(config.plugins.updater.pubkey, 'base64').toString().trim().split('\n')[1],
  'base64',
).subarray(2, 10);
for (const [platform, file] of Object.entries({
  'darwin-aarch64': macArm,
  'darwin-x86_64': macIntel,
  'windows-x86_64': win,
})) {
  const path = join(dir, file);
  execFileSync(process.execPath, [cli, 'signer', 'sign', '--app-version', version, path], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const signature = readFileSync(path + '.sig', 'utf8').trim();
  const lines = Buffer.from(signature, 'base64').toString().split('\n');
  if (!Buffer.from(lines[1], 'base64').subarray(2, 10).equals(keyId) || !lines[2].trim().endsWith('version:' + version))
    throw Error('Wrong signing key or version');
  platforms[platform] = { url: root + 'download/' + tag + '/' + file, signature };
}
const manifest = { version, notes: 'RapidRAW AI ' + tag, pub_date: new Date().toISOString(), platforms };
writeFileSync(join(dir, 'latest.json'), JSON.stringify(manifest, null, 2) + '\n');
const sums = readdirSync(dir)
  .sort()
  .map(
    (file) =>
      createHash('sha256')
        .update(readFileSync(join(dir, file)))
        .digest('hex') +
      '  ' +
      file,
  );
writeFileSync(join(dir, 'SHA256SUMS.txt'), sums.join('\n') + '\n');
