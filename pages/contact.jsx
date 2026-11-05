// Contact page. The text comes from Admin > Site pages (see lib/site-content.js); this file is only the frame.
import { renderMain, PUBLIC_PAGE_CACHE } from '../lib/site-pages.js';

export default async function(req, res) {
    const main = await renderMain(req, 'contact');
    res.setHeader('Cache-Control', PUBLIC_PAGE_CACHE);
    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="description" content="Contact the student maintainer about a broken learning-resource link or an issue with the UoVT Student Learning Space Handle.">
    <title>Contact the project maintainer | UoVT Student Learning Space Handle</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/content.css" rel="stylesheet">
</head>
<body>
    <nav.comp></nav.comp>
    ${main}
    <footer.comp></footer.comp>
</body>
</html>`);
}
