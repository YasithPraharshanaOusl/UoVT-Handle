import { pageTitle } from '../lib/ui-config.js';
import { renderStatusBody } from '../lib/status-page.js';

export default async function(req, res) {
    // One shared check per server instance, built in server.js and kept for 30 s (lib/status-page.js).
    const summary = await req.app.locals.statusChecker();
    res.setHeader('Cache-Control', 'no-cache');
    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="description" content="Is the UoVT Student Learning Space working? A plain check of the website, accounts and the support chat.">
    <title>${pageTitle('Status')}</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/content.css" rel="stylesheet">
    <link href="/css/banners.css" rel="stylesheet">
</head>
<body>
    <nav.comp></nav.comp>
    <main class="info-page">
        <section class="info-hero info-hero-compact">
            <p class="info-eyebrow">SYSTEM STATUS</p>
            <h1>Is everything working?</h1>
            <p>A quick check of the parts students use every day.</p>
        </section>
        <div class="info-content status-content">
            ${renderStatusBody(summary)}
        </div>
    </main>
    <footer.comp></footer.comp>
</body>
</html>`);
}
