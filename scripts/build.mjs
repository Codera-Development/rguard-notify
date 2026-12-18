import { createHash, createPrivateKey, sign } from 'node:crypto';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'app');
const output = join(root, 'dist');
const keyPath = process.env.RG_NOTIFY_KEY || join(homedir(), '.ssh', 'rg-notify-signing.pem');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Version must look like 1.2.3, got ${version}`);

function listFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  });
}

rmSync(output, { recursive: true, force: true });
mkdirSync(join(output, 'files'), { recursive: true });

const files = listFiles(source)
  .filter((path) => /\.(lua|js|css|png|woff2|wav|txt)$/.test(path))
  .sort()
  .map((path) => {
    const data = readFileSync(path);
    const sha256 = createHash('sha256').update(data).digest('hex');
    writeFileSync(join(output, 'files', sha256), data);
    return { path: relative(source, path).replaceAll('\\', '/'), sha256, size: data.length };
  });

const manifest = JSON.stringify({ version, files });
const signature = sign('sha256', Buffer.from(manifest), {
  key: createPrivateKey(readFileSync(keyPath)),
  dsaEncoding: 'ieee-p1363',
}).toString('hex');
writeFileSync(join(output, 'release.json'), JSON.stringify({ manifest, signature }));

const bundle = join(output, 'bundle', 'moonloader');
mkdirSync(join(bundle, 'rg-notify'), { recursive: true });
cpSync(join(root, 'rg-notify.lua'), join(bundle, 'rg-notify.lua'));
cpSync(source, join(bundle, 'rg-notify', version), { recursive: true });
writeFileSync(join(bundle, 'rg-notify', 'state.json'), JSON.stringify({ current: version }));

const tar = process.platform === 'win32' ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'bsdtar';
execFileSync(tar, ['-a', '-cf', join(output, 'rg-notify.zip'), '-C', join(output, 'bundle'), 'moonloader']);

console.log(`rg-notify ${version}: ${files.length} files, ${files.reduce((sum, file) => sum + file.size, 0)} bytes`);
