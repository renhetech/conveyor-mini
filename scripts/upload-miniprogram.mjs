import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ci = require('miniprogram-ci');

const rootDir = path.resolve(import.meta.dirname, '..');
const mpDir = path.join(rootDir, 'miniprogram');
const configPath = path.join(mpDir, 'project.config.json');
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const appid = process.env.MP_APPID || config.appid;
const version = process.env.MP_VERSION || '0.1.0';
const desc = process.env.MP_DESC || '发条工坊 · Conveyor Mini 初始体验版';

const candidates = [
  process.env.MP_KEY_PATH,
  path.join(rootDir, `private.${appid}.key`),
  path.join(process.env.HOME || '', 'Downloads', `private.${appid}.key`),
].filter(Boolean);

const privateKeyPath = candidates.find((p) => fs.existsSync(p));
if (!privateKeyPath) {
  console.error(
    `Missing upload private key. Checked:\n${candidates.map((p) => `  - ${p}`).join('\n')}`,
  );
  process.exit(1);
}

const project = new ci.Project({
  appid,
  type: 'miniProgram',
  projectPath: mpDir,
  privateKeyPath,
  ignores: ['node_modules/**/*', 'private.*.key'],
});

const result = await ci.upload({
  project,
  version,
  desc,
  setting: {
    es6: true,
    es7: true,
    minify: true,
    minifyJS: true,
    minifyWXML: true,
    minifyWXSS: true,
    autoPrefixWXSS: true,
  },
  onProgressUpdate: (progress) => {
    if (progress?.message) console.log(`[ci] ${progress.status}: ${progress.message}`);
  },
});

console.log('UPLOAD OK:', JSON.stringify(result, null, 2));
