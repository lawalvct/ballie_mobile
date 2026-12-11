// Publishes an over-the-air (EAS Update) JavaScript update to installed apps.
//
//   npm run update:production -- --message "Fix invoice dates"
//   npm run update:preview    -- --message "Try the new tab bar"
//
// `eas update` does NOT read the "env" blocks in eas.json (those only apply to
// builds). Without this script, an update would bundle whatever API URL
// .env.local holds at that moment, and could point every installed app at the
// wrong server. This copies the build profile's env and channel instead.
//
// Only JS and asset changes can ship this way. Native changes (new native
// modules, app.json plugins, SDK upgrades) change the fingerprint runtime and
// need a new store build; installed apps simply ignore updates for another
// runtime.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const [profileName, ...rest] = process.argv.slice(2);
const easConfig = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'eas.json'), 'utf8'));
const profile = easConfig.build?.[profileName];

if (!profile || !profile.channel) {
  const options = Object.entries(easConfig.build ?? {})
    .filter(([, value]) => value.channel)
    .map(([name]) => name);
  console.error(`Unknown build profile "${profileName}". Use one of: ${options.join(', ')}`);
  process.exit(1);
}

const messageIndex = rest.indexOf('--message');
if (messageIndex === -1 || !rest[messageIndex + 1]) {
  console.error('Describe the update: npm run update:' + profileName + ' -- --message "What changed"');
  process.exit(1);
}

const env = { ...process.env, ...(profile.env ?? {}) };
if (!env.EXPO_PUBLIC_API_URL) {
  console.error(`eas.json build profile "${profileName}" has no EXPO_PUBLIC_API_URL; refusing to publish.`);
  process.exit(1);
}

console.log(`Publishing to channel "${profile.channel}" with API ${env.EXPO_PUBLIC_API_URL}`);
const quote = (value) => (/[\s"]/.test(value) ? `"${value.replace(/"/g, '\\"')}"` : value);
const command = ['npx eas update --channel', profile.channel, ...rest.map(quote)].join(' ');
const child = spawn(command, { stdio: 'inherit', shell: true, env });
child.on('exit', (code) => process.exit(code ?? 0));
