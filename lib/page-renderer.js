// Turns pages/*.jsx into runnable modules and keeps the result in memory.
//
// Before: every request re-read the file, re-ran esbuild and imported a brand-new module (slow, and each import
// stayed in memory forever). Now a page is compiled once and reused. While you edit files locally the page is
// recompiled automatically when its file (or a component / lib file) changes. In production it compiles once.
import path from 'path';
import fs from 'fs';
import esbuild from 'esbuild';

const COMPONENT_TAG = /<([a-zA-Z0-9_-]+)\.comp\s*>\s*<\/\1\.comp>/g;

export function createPageRenderer({ rootDir, watchFiles = process.env.NODE_ENV !== 'production' && !process.env.VERCEL }) {
    const pagesDir = path.join(rootDir, 'pages');
    const componentsDir = path.join(rootDir, 'component');
    const libDir = path.join(rootDir, 'lib');
    const cache = new Map(); // pageName -> { signature, handler }
    const compiling = new Map(); // pageName -> Promise (stops two requests compiling the same page)

    function newestChange(files) {
        let newest = 0;
        for (const file of files) {
            try { newest = Math.max(newest, fs.statSync(file).mtimeMs); } catch { /* file removed */ }
        }
        return newest;
    }

    function watchedFiles(pageFile) {
        const dirFiles = dir => fs.existsSync(dir) ? fs.readdirSync(dir).map(name => path.join(dir, name)) : [];
        return [pageFile, ...dirFiles(path.dirname(pageFile)), ...dirFiles(componentsDir), ...dirFiles(libDir)];
    }

    // Replaces <nav.comp></nav.comp> style tags with the HTML returned by component/nav.comp.jsx.
    async function expandComponents(source) {
        const names = [...new Set([...source.matchAll(COMPONENT_TAG)].map(match => match[1]))];
        for (const name of names) {
            const componentFile = path.join(componentsDir, `${name}.comp.jsx`);
            if (!fs.existsSync(componentFile)) continue;
            const compiled = await esbuild.transform(fs.readFileSync(componentFile, 'utf8'), {
                loader: 'jsx', format: 'esm', target: 'node20'
            });
            const module = await import('data:text/javascript;base64,' + Buffer.from(compiled.code).toString('base64'));
            if (typeof module.default === 'function') {
                const markup = module.default();
                source = source.replace(new RegExp(`<${name}\\.comp\\s*>\\s*</${name}\\.comp>`, 'g'), () => markup);
            }
        }
        return source;
    }

    async function compile(pageFile) {
        const source = await expandComponents(fs.readFileSync(pageFile, 'utf8'));
        const result = await esbuild.build({
            stdin: { contents: source, loader: 'jsx', resolveDir: path.dirname(pageFile), sourcefile: pageFile },
            bundle: true,            // lets pages use `import { escapeHtml } from '../lib/html.js'`
            packages: 'external',    // npm packages and node:* stay normal imports
            platform: 'node',
            write: false,
            format: 'esm',
            target: 'node20',
            logLevel: 'silent'
        });
        const code = result.outputFiles[0].text;
        const module = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
        if (typeof module.default !== 'function') throw new Error(`${path.basename(pageFile)} must export a default function.`);
        return module.default;
    }

    // Returns the page's handler function, or null when the page does not exist.
    async function load(pageName) {
        const pageFile = path.join(pagesDir, `${pageName}.jsx`);
        if (!pageFile.startsWith(pagesDir + path.sep) || !fs.existsSync(pageFile)) return null;

        const signature = watchFiles ? newestChange(watchedFiles(pageFile)) : 0;
        const cached = cache.get(pageName);
        if (cached && cached.signature === signature) return cached.handler;

        if (!compiling.has(pageName)) {
            compiling.set(pageName, compile(pageFile)
                .then(handler => { cache.set(pageName, { signature, handler }); return handler; })
                .finally(() => compiling.delete(pageName)));
        }
        return compiling.get(pageName);
    }

    // Compiles every page once at startup so the first visitor is not the one who waits.
    async function warmUp() {
        const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
            entry.isDirectory() ? walk(path.join(dir, entry.name)) : entry.name.endsWith('.jsx') ? [path.join(dir, entry.name)] : []);
        await Promise.all(walk(pagesDir).map(file =>
            load(path.relative(pagesDir, file).replace(/\\/g, '/').replace(/\.jsx$/, '')).catch(error => {
                if (/must export a default function/.test(error.message)) return; // an empty or helper file is not a page: nothing to warm
                console.error('Could not pre-compile', file, error.message);
            })));
    }

    return { load, warmUp };
}
