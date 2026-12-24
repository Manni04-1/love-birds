// Builds the computer version of Love Birds into dist/, ready for GitHub Pages.
//
//   node tools/web/build.js [folder]
//
// The site lives in a folder of the address (…github.io/love-birds/), set with WEB_BASE_PATH. Expo reads
// that from app.json, so it's put there for the build only: phones must not get it.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const out = path.resolve(root, process.argv[2] ?? 'dist');
const base = `/${(process.env.WEB_BASE_PATH ?? '/love-birds').replace(/^\/+|\/+$/g, '')}`.replace(/^\/$/, '');
const appJson = path.join(root, 'app.json');
const original = fs.readFileSync(appJson, 'utf8');

const app = JSON.parse(original);
app.expo.experiments = { ...app.expo.experiments, baseUrl: base };
try {
  fs.writeFileSync(appJson, `${JSON.stringify(app, null, 2)}\n`);
  execFileSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', out], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, EXPO_PUBLIC_BUILT_AT: new Date().toISOString() },
  });
} finally {
  fs.writeFileSync(appJson, original);
}

const page = path.join(out, 'index.html');
const html = fs.readFileSync(page, 'utf8');
const head = `
    <link rel="manifest" href="${base}/manifest.webmanifest" />
    <link rel="apple-touch-icon" href="${base}/pwa/icon-192.png" />
    <meta name="theme-color" content="#D3325F" />
    <meta name="description" content="A private app for two" />
    <meta name="robots" content="noindex, nofollow" />
    <meta name="referrer" content="strict-origin-when-cross-origin" />
    <style>
      body { background: #D3325F; }
      /* The boxes you type in show they're active with their own border. */
      input:focus, textarea:focus { outline: none; }
    </style>
  </head>`;
if (!html.includes('</head>')) throw new Error('index.html has no </head>');
const done = html.replace('</head>', head);
fs.writeFileSync(page, done);
// GitHub Pages shows 404.html for any address it doesn't know, so opening …/chat directly still opens the app.
fs.writeFileSync(path.join(out, '404.html'), done);
// Without this, GitHub Pages leaves out folders that start with an underscore (_expo).
fs.writeFileSync(path.join(out, '.nojekyll'), '');
console.log(`Built ${out} for ${base || '/'}`);
