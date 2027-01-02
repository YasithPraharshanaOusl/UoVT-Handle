import { pageTitle } from './ui-config.js';
import { escapeHtml } from './html.js';
import { thumbnailCandidate } from './resource-cover-provider.js';
import { adminUsername } from './admin-auth.js';
import { STUDIO_PICTURES } from './subject-image.js';
import { academicOptions, readComposition, resourceUrl } from './studio-create-data.js';
import { teachingOptions } from './resource-placement-editor.js';
import { existingResource } from './studio-link-check.js';

export async function composerCatalog(store) {
    const placements = process.env.RESOURCE_PLACEMENTS === 'on';
    const db = store.getPool();
    const [nodes, categories, staff] = await Promise.all([
        academicOptions(db),
        store.getResourceCategories(),
        placements ? teachingOptions(db) : null
    ]);
    return {
        placements,
        nodes,
        categories: categories.map(({ slug, label }) => ({ slug, label })),
        lecturers:
            staff
                ?.filter((a) => a.active)
                .map((a) => ({
                    id: Number(a.id),
                    department: Number(a.department_id),
                    course: Number(a.degree_course_id) || null,
                    name: a.display_name
                })) ?? null
    };
}

export function composerPage(config) {
    const serialized = JSON.stringify(config).replace(/</g, '\\u003c');
    return `<!doctype html><html lang="en"><head>
        <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
        <meta name="robots" content="noindex,nofollow"><title>${escapeHtml(pageTitle('Add resource', { space: 'admin' }))}</title>
        <link rel="stylesheet" href="/css/studio-composer.css">
        <script type="module" src="/js/studio-composer.js"></script>
        </head><body class="adding">
        <a class="skip" href="#admin-main">Skip to main content</a>
        <aside id="sidebar" aria-label="Resource Studio sections"></aside><div id="shade" hidden></div>
        <div id="work"><header id="topbar"></header><main id="admin-main" tabindex="-1">
        <h1 id="studio-editor">Add resource</h1><p>Loading the editor… <a href="/team/resource-studio/create?classic=1">Open the standard form</a></p>
        </main></div><dialog id="composerDialog" aria-labelledby="dialogTitle"></dialog><div id="toast" role="status"></div>
        <script id="composerData" type="application/json">${serialized}</script></body></html>`;
}

// Reached only through the Resource Studio admin.resources.add gate.
export async function serveComposer(req, res) {
    const store = req.app.locals.portalStore;
    res.setHeader('Cache-Control', 'private, no-store');
    const fail = (message, status = 400) => res.status(status).json({ saved: false, message });
    await store.initialize();
    if ((await store.getSystemSettings()).featureSubmissions === false) {
        return req.method === 'POST'
            ? fail('Resource submissions are disabled.', 503)
            : res.status(503).send('Resource submissions are temporarily disabled.');
    }
    if (req.method === 'POST' && !req.is('application/json'))
        return fail('Use the Studio editor to submit this form.', 415);
    if (req.method === 'POST' && req.body.action === 'check-link') {
        const url = resourceUrl(req.body.url);
        if (!url) return fail('Enter a valid HTTPS address.');
        const existing = await existingResource(store.getPool(), url);
        const thumbnail = thumbnailCandidate(url);
        return res.json({
            duplicate: existing ? Number(existing.id) : null,
            preview: thumbnail?.kind === 'video' ? thumbnail.url : null
        });
    }
    const catalog = await composerCatalog(store);
    const by = (await adminUsername(store)) || 'admin';
    if (req.method !== 'POST') {
        return res.send(composerPage({ ...catalog, by, pictures: STUDIO_PICTURES }));
    }
    const data = readComposition(req.body, catalog);
    if (data.error) return fail(data.error);
    let saved;
    try {
        saved = await store.saveResource(data.category, data.period, data.resource, data.visibility, {
            by,
            role: 'admin',
            createOnly: true,
            studio: data.studio,
            ...(catalog.placements ? { placements: data.placements } : {})
        });
    } catch (error) {
        if (
            error.code === 'PLACEMENT_INVALID' ||
            (error instanceof TypeError && /^Choose |^Academic placements/.test(error.message))
        )
            return fail(error.message);
        if (error.message?.startsWith('One or more selected '))
            return fail('The academic catalogue has changed. Refresh and choose access again.', 409);
        throw error;
    }
    if (!saved) return fail('This link already exists in the Library. Its access has not changed.', 409);
    // The resource and all grants have committed. A failed secondary task must not prompt a second submission.
    try {
        await store.recordSecurityEvent?.({
            eventType: 'resource_added',
            actor: by,
            subject: data.resource.title.slice(0, 80),
            detail: `Resource #${saved.id} created in Resource Studio with ${data.placements.length} semester placements.`
        });
    } catch (error) {
        console.error('Resource audit event failed', error.code);
    }
    return res.json({ saved: true, id: Number(saved.id) });
}
