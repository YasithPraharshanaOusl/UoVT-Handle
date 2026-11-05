import { escapeHtml } from '../lib/html.js';

export default async function(req, res) {
    let announcements = [];
    if (typeof req?.app?.locals?.portalStore?.getStudentAnnouncements === 'function') {
        try {
            announcements = await req.app.locals.portalStore.getStudentAnnouncements(null);
        } catch (error) {
            console.error('Public announcement lookup failed:', error);
        }
    }
    const announcementMarkup = announcements.length
        ? `<section class="public-announcement-banner" aria-label="Announcements">
            ${announcements.slice(0, 3).map(item => `
                <article class="public-announcement public-announcement-${escapeHtml(item.severity || 'info')}">
                    <strong>${escapeHtml(item.title)}</strong>
                    <p>${escapeHtml(item.message)}</p>
                </article>`).join('')}
        </section>`
        : '';
    res.send(`
        <!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>UoVT Student Learning Space Handle | Learning resources</title>
            <link href="/css/global.css" rel="stylesheet">
            <link href="/css/content.css" rel="stylesheet">
        </head>
        <body>
            <nav.comp></nav.comp>
            ${announcementMarkup}

            <main>
                <home-hero.comp></home-hero.comp>
                <home-features.comp></home-features.comp>
            </main>
            <footer.comp></footer.comp>
        </body>
        </html>
    `);
}