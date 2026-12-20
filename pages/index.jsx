import { pageTitle } from '../lib/ui-config.js';
import { applyPublicCache } from '../lib/public-cache.js';

export default async function(req, res) {
    applyPublicCache(req, res);
    res.send(`
        <!doctype html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <meta name="theme-color" content="#f8fafc">
            <title>${pageTitle('Your learning, beautifully connected')}</title>
            <link href="/css/global.css" rel="stylesheet">
            <link href="/css/content.css" rel="stylesheet">
            <link href="/css/banners.css" rel="stylesheet">
            <link href="/css/home-premium.css" rel="stylesheet">
            <link href="/css/home-premium-sections.css" rel="stylesheet">
            <link href="/css/home-premium-responsive.css" rel="stylesheet">
        </head>
        <body class="public-home-page">
            <a class="home-skip-link" href="#main-content">Skip to content</a>
            <nav.comp></nav.comp>

            <section class="public-announcement-banner" id="publicAnnouncements" aria-label="Announcements" hidden></section>

            <main id="main-content" class="home-main">
                <home-hero.comp></home-hero.comp>
                <home-features.comp></home-features.comp>
            </main>

            <footer.comp></footer.comp>
            <script src="/js/public-announcements.js" defer></script>
        </body>
        </html>
    `);
}
