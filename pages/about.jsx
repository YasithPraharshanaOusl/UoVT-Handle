// About page: only the frame. The text comes from GET /api/site-content (set in Admin > Site pages, built by lib/site-content.js); pages/js/site-main.js fills it in.
import { applyPublicCache } from '../lib/public-cache.js';
import { pageTitle } from '../lib/ui-config.js';

export default async function(req, res) {
    applyPublicCache(req, res);
    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="description" content="Learn why a UoVT student created this independent learning-resource hub for the benefit of fellow students.">
    <title>${pageTitle('About this student project')}</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/content.css" rel="stylesheet">
    <link href="/css/banners.css" rel="stylesheet">
</head>
<body>
    <nav.comp></nav.comp>
    <main id="siteMain" data-site-page="about" aria-busy="true"><p class="site-main-status" role="status">Loading…</p><noscript><p>This page needs JavaScript to show its text.</p></noscript></main>
    <footer.comp></footer.comp>
    <script src="/js/site-main.js" defer></script><script src="/js/overview-hero.js" defer></script>
    <script src="/js/story-switch.js" defer></script>
</body>
</html>`);
}
