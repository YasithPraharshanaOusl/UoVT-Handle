// Serves /js/*.js and /css/*.css in a form that older Smart TV browsers (2020-2021 Samsung and LG, Chromium 68-79) can run.
// The files in pages/js and pages/css stay modern; this middleware lowers them when they are requested:
//   JS:  esbuild turns newer syntax (`?.`, `??`, class fields ...) into the Chromium 68 equivalent. A script that a browser
//        cannot parse does not run at all, which is why the TV mode never started on those sets.
//   CSS: lib/legacy-css.js (selectors, min()/max()/clamp() fallbacks, flex gap).
// Missing browser features (replaceChildren, Object.fromEntries ...) are filled in by pages/js/tv-polyfills.js.
// The result is kept in memory per file version. If anything fails the untouched file is served, so a bad conversion
// can never take a page down.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import esbuild from 'esbuild';
import { lowerCss, LEGACY_TARGET } from './legacy-css.js';

// Change this number whenever the conversion rules change: server.js mixes it into every ?v= asset link, so browsers and
// the CDN drop their cached copies.
export const LEGACY_ASSET_REVISION = '1';

const ASSET = /^\/(js|css)\/([A-Za-z0-9._-]+\.(?:js|css))$/;

export function lowerJs(code) {
    return esbuild.transformSync(code, { loader: 'js', target: LEGACY_TARGET, legalComments: 'none', charset: 'utf8' }).code;
}

export function createLegacyAssets({ pagesDir, cacheControl = () => 'no-cache' }) {
    const built = new Map();

    function convert(file, kind) {
        const stat = fs.statSync(file);
        const key = stat.mtimeMs + ':' + stat.size;
        const hit = built.get(file);
        if (hit && hit.key === key) return hit;
        let entry;
        try {
            const source = fs.readFileSync(file, 'utf8');
            const body = kind === 'css' ? lowerCss(source) : lowerJs(source);
            entry = { key, body, etag: '"' + crypto.createHash('sha1').update(body).update(LEGACY_ASSET_REVISION).digest('hex').slice(0, 20) + '"' };
        } catch (error) {
            entry = { key, body: null, etag: '' };
        }
        built.set(file, entry);
        return entry;
    }

    return function legacyAssets(req, res, next) {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next();
        const match = ASSET.exec(req.path);
        if (!match || !match[2].endsWith('.' + match[1])) return next();
        const file = path.join(pagesDir, match[1], match[2]);
        let entry;
        try { entry = convert(file, match[1]); } catch (error) { return next(); }
        if (entry.body === null) return next();
        res.setHeader('Content-Type', (match[1] === 'css' ? 'text/css' : 'text/javascript') + '; charset=utf-8');
        res.setHeader('Cache-Control', cacheControl(req));
        res.setHeader('ETag', entry.etag);
        if (req.headers['if-none-match'] === entry.etag) return res.status(304).end();
        return res.send(entry.body);
    };
}
