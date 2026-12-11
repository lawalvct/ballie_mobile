// Learn more https://docs.expo.dev/guides/customizing-metro
const http = require('http');
const https = require('https');
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// expo-sqlite on web (SDK 57 docs): load the wa-sqlite .wasm file as an asset.
config.resolver.assetExts.push('wasm');

// Web preview only (set by scripts/web-preview.js): forward API and storage
// requests from the dev server to the real backend, so the browser only ever
// talks to its own origin. Unset for `npm start` and native builds, so it does
// nothing there.
const apiProxyTarget = process.env.BALLIE_WEB_API_PROXY_TARGET;
const PROXIED_PATH_PREFIXES = ['/api/', '/storage/', '/sanctum/'];

function proxyToBackend(req, res) {
  const target = new URL(req.url, apiProxyTarget);
  const isLoopbackTarget = ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname);
  const client = target.protocol === 'https:' ? https : http;
  const upstream = client.request(
    target,
    {
      method: req.method,
      // A local `php artisan serve` keeps the browser-facing host, so links it
      // builds (images, exports) point back through this proxy. A remote host
      // needs its own name for TLS and virtual hosting.
      headers: { ...req.headers, host: isLoopbackTarget ? req.headers.host : target.host },
    },
    (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
      upstreamRes.pipe(res);
    },
  );
  upstream.on('error', (error) => {
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ message: `Web preview proxy could not reach ${apiProxyTarget}: ${error.message}` }));
  });
  req.pipe(upstream);
}

config.server.enhanceMiddleware = (middleware) => (req, res, next) => {
  // expo-sqlite on web needs SharedArrayBuffer, which needs these headers.
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');

  if (apiProxyTarget && PROXIED_PATH_PREFIXES.some((prefix) => req.url?.startsWith(prefix))) {
    proxyToBackend(req, res);
    return;
  }
  middleware(req, res, next);
};

// Web browser preview only: expo-secure-store has no web implementation,
// so swap in a localStorage-backed stand-in. Android and iOS keep the real
// Keychain/Keystore module.
const webSecureStoreShim = path.resolve(__dirname, 'src/web-shims/expo-secure-store.ts');
const upstreamResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web' && moduleName === 'expo-secure-store') {
    return { type: 'sourceFile', filePath: webSecureStoreShim };
  }
  return (upstreamResolveRequest ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
