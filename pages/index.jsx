import { pageTitle } from '../lib/ui-config.js';
import { applyPublicCache } from '../lib/public-cache.js';

export default async function(req, res) {
    applyPublicCache(req, res);
    res.send(`
        <!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>${pageTitle('Learning resources')}</title>
            <link href="/css/global.css" rel="stylesheet">
            <link href="/css/content.css" rel="stylesheet">
            <link href="/css/banners.css" rel="stylesheet">
        </head>
        <body>
            <nav.comp></nav.comp>
            <section class="public-announcement-banner" id="publicAnnouncements" aria-label="Announcements" hidden></section>

            <main>
                <home-hero.comp></home-hero.comp>
                <home-features.comp></home-features.comp>
            </main>
            <footer.comp></footer.comp>
            <script src="/js/public-announcements.js" defer></script>
        </body>
        </html>
    `);
}
