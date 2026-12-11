// Starts the Expo web preview (http://localhost:8081) against a chosen backend,
// without touching .env.local (Expo never overrides variables already set in
// the shell), so phone dev builds keep whatever API .env.local points at.
//
//   npm run web:local    -> local Laravel: php artisan serve --port=8000
//   npm run web:staging  -> staging API (same host as the eas.json "preview" profile)
//   Add `-- --clear` to start with a fresh Metro cache.
//
// The app calls http://localhost:8081/api/v1 and the dev server forwards it to
// the backend (see metro.config.js), so the browser never makes cross-origin
// API calls.
const { spawn } = require('child_process');

const PORT = 8081;
const targets = {
  local: { appEnv: 'development', backend: 'http://localhost:8000' },
  staging: { appEnv: 'staging', backend: 'https://staging.ballie.co' },
};

const [targetName, ...extraArgs] = process.argv.slice(2);
const target = targets[targetName];
if (!target) {
  console.error(`Unknown target "${targetName}". Use one of: ${Object.keys(targets).join(', ')}`);
  process.exit(1);
}

console.log(`Ballie web preview: http://localhost:${PORT}  ->  API ${target.backend}/api/v1`);
const command = ['npx expo start --web --port', String(PORT), ...extraArgs].join(' ');
const child = spawn(command, {
  stdio: 'inherit',
  shell: true,
  env: {
    ...process.env,
    EXPO_PUBLIC_APP_ENV: target.appEnv,
    EXPO_PUBLIC_API_URL: `http://localhost:${PORT}/api/v1`,
    BALLIE_WEB_API_PROXY_TARGET: target.backend,
  },
});

child.on('exit', (code) => process.exit(code ?? 0));
