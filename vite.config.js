import { defineConfig } from 'vite';
import {
  readFileSync,
  readdirSync,
  writeFileSync,
  existsSync,
} from 'fs';
import { join, resolve } from 'path';
import { createHash } from 'crypto';

const CERT_FILE = 'certs/cert.pem';
const KEY_FILE = 'certs/key.pem';

/**
 * The dev and preview servers run over HTTPS because the service worker
 * only registers in a secure context.  localhost counts as secure on its
 * own, but a phone on the LAN does not, so it needs a certificate the
 * device already trusts.
 *
 * Missing certificates are a hard error with instructions.  Set
 * PLAIN_HTTP=1 to opt out deliberately for localhost-only work.
 */
function resolveHttps() {
  if (process.env.PLAIN_HTTP === '1') {
    console.warn(
      '\n  PLAIN_HTTP=1: serving over HTTP.\n' +
        '  Fine for localhost.  Phones on the LAN will refuse to\n' +
        '  register the service worker.  See README.md.\n'
    );
    return undefined;
  }

  const missing = [CERT_FILE, KEY_FILE].filter((f) => !existsSync(f));
  if (missing.length > 0) {
    throw new Error(
      [
        '',
        'Missing dev TLS certificate files: ' + missing.join(', '),
        '',
        'The dev and preview servers use HTTPS because the service worker',
        'only registers in a secure context.  A phone on the LAN needs a',
        'certificate it already trusts.',
        '',
        'Generate them with mkcert:',
        '',
        '  mkcert -install',
        '  mkcert <your-LAN-IP> localhost 127.0.0.1',
        '  mkdir -p certs',
        '  mv "<your-LAN-IP>+2.pem" certs/cert.pem',
        '  mv "<your-LAN-IP>+2-key.pem" certs/key.pem',
        '',
        'Or run with PLAIN_HTTP=1 for localhost-only work.',
        'See README.md, section "Dev certificates".',
        '',
      ].join('\n')
    );
  }

  return {
    cert: readFileSync(CERT_FILE),
    key: readFileSync(KEY_FILE),
  };
}

/**
 * Rewrites dist/sw.js after build:
 *
 *  1. Replaces the __PRECACHE_MANIFEST__ sentinel with the actual file
 *     tree, so the precache list cannot drift from the build.
 *  2. Stamps CACHE_NAME with a hash of the built file contents.
 *
 * The content hash matters because Vite content-hashes JS and CSS but
 * copies recipes.json and the icons verbatim.  Hashing filenames alone
 * would miss a data-only change, leaving the old worker installed and
 * the phone serving stale recipes.
 */
function generateSW() {
  return {
    name: 'generate-sw',
    closeBundle() {
      const distDir = resolve('dist');
      const files = [];
      const hash = createHash('sha256');

      function walk(dir, prefix) {
        const entries = readdirSync(dir, { withFileTypes: true }).sort(
          (a, b) => a.name.localeCompare(b.name)
        );
        for (const entry of entries) {
          if (entry.isDirectory()) {
            walk(join(dir, entry.name), prefix + entry.name + '/');
          } else if (entry.name !== 'sw.js') {
            const url = '/' + prefix + entry.name;
            // Root is served as /, not /index.html
            files.push(url === '/index.html' ? '/' : url);
            hash.update(prefix + entry.name);
            hash.update(readFileSync(join(dir, entry.name)));
          }
        }
      }
      walk(distDir, '');

      // SW is not in the file tree but needs to be pre-cached for updates
      files.push('/sw.js');

      const cacheName = 'stillkickin-' + hash.digest('hex').slice(0, 8);

      const swPath = join(distDir, 'sw.js');
      let content = readFileSync(swPath, 'utf-8');

      content = content.replace(
        '"__PRECACHE_MANIFEST__"',
        JSON.stringify(files, null, 2)
      );

      if (!/const CACHE_NAME = '[^']*';/.test(content)) {
        throw new Error(
          'generate-sw: could not find CACHE_NAME in dist/sw.js. ' +
            'The service worker template changed shape.'
        );
      }
      content = content.replace(
        /const CACHE_NAME = '[^']*';/,
        `const CACHE_NAME = '${cacheName}';`
      );

      writeFileSync(swPath, content);
      console.log(
        `  sw.js: ${files.length} precache urls, cache ${cacheName}`
      );
    },
  };
}

export default defineConfig(({ command }) => {
  // `vite build` does not need certificates. `vite` and `vite preview`
  // both arrive here as command === 'serve'.
  const https = command === 'serve' ? resolveHttps() : undefined;

  return {
    plugins: [generateSW()],
    root: 'src',
    publicDir: '../public',
    build: {
      outDir: '../dist',
      emptyOutDir: true,
    },
    server: {
      port: 3000,
      strictPort: true,
      https,
    },
    preview: {
      port: 4173,
      strictPort: true,
      https,
    },
  };
});
