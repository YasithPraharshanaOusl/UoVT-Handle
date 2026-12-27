// Measure the existing conversion middleware's output rather than unserved source CSS.
// The legacy-assets middleware calls lowerCss before Express serves a successful CSS request.
import { gzipSync } from 'node:zlib';
import { lowerCss } from '../../lib/legacy-css.js';
const cache = new Map();
export function servedCssGzipSize(source) {
    if (!cache.has(source)) cache.set(source, gzipSync(lowerCss(source)).length);
    return cache.get(source);
}
