import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const output = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const { RG_NOTIFY_HOST: host, RG_NOTIFY_DIR: target } = process.env;
if (!host || !target) throw new Error('Set RG_NOTIFY_HOST and RG_NOTIFY_DIR');
const openssh = join(process.env.SystemRoot || '', 'System32', 'OpenSSH');
const run = (tool, args) =>
  execFileSync(process.platform === 'win32' ? join(openssh, `${tool}.exe`) : tool, args, { stdio: 'inherit', cwd: output });

run('ssh', [host, `mkdir -p ${target}/files`]);
run('scp', ['-q', '-r', 'files', `${host}:${target}/`]);
run('scp', ['-q', 'rg-notify.zip', `${host}:${target}/rg-notify.zip.new`]);
run('scp', ['-q', 'release.json', `${host}:${target}/release.json.new`]);
run('ssh', [host, `cd ${target} && mv rg-notify.zip.new rg-notify.zip && mv release.json.new release.json`]);
console.log('Published');
