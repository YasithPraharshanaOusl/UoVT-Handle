// The installable-app files: manifest fields and the real size of every icon file (read from the PNG header).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'pages/manifest.webmanifest'), 'utf8'));

function pngSize(file) {
    const bytes = fs.readFileSync(path.join(root, file));
    assert.equal(bytes.subarray(1, 4).toString('latin1'), 'PNG', file + ' is a PNG');
    return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

test('manifest has the name, scope and the three icons an install prompt needs', () => {
    assert.equal(manifest.name, 'University Learning Links Management Space');
    assert.equal(manifest.short_name, 'ULLMS');
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.scope, '/');
    assert.ok(manifest.start_url.startsWith('/'));
    const purposes = manifest.icons.map((icon) => `${icon.sizes}:${icon.purpose}`);
    assert.ok(purposes.includes('192x192:any') && purposes.includes('512x512:any') && purposes.includes('512x512:maskable'), purposes.join(' '));
});

test('every icon file exists and has exactly the size the manifest says', () => {
    for (const icon of manifest.icons) {
        const [w, h] = pngSize(icon.src.replace(/^\//, 'public/'));
        assert.equal(`${w}x${h}`, icon.sizes, icon.src);
    }
    assert.deepEqual(pngSize('public/icons/apple-touch-icon.png'), [180, 180]);
});

test('the iPhone touch icon has no transparency (iOS would draw black behind it) and sizes stay small', () => {
    const colourType = (file) => fs.readFileSync(path.join(root, file))[25]; // IHDR colour type: 2 = RGB, 6 = RGBA
    assert.equal(colourType('public/icons/apple-touch-icon.png'), 2);
    const bytes = (file) => fs.statSync(path.join(root, file)).size;
    assert.ok(bytes('public/icons/icon-512.png') < 400000);
    assert.ok(bytes('public/icons/icon-192.png') < 120000);
    assert.ok(bytes('public/icons/icon-maskable-512.png') < 400000);
});

test('the service worker does not need the icons and the manifest stays in the shell list', () => {
    const sw = fs.readFileSync(path.join(root, 'pages/sw.js'), 'utf8');
    assert.ok(sw.includes("'/manifest.webmanifest'"));
});
