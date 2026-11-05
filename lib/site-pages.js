// Glue between the public page files and lib/site-content.js.
import { renderAboutMain, renderServicesMain, renderContactMain, PUBLIC_PAGE_CACHE } from './site-content.js';

export { PUBLIC_PAGE_CACHE };

const BUILDERS = {
    about: content => renderAboutMain(content),
    services: (content, counts) => renderServicesMain(content, counts),
    contact: content => renderContactMain(content, process.env.CONTACT_EMAIL)
};

// Returns the <main> HTML of one public page. Normally served from memory (see createSiteContent).
export function renderMain(req, key) {
    return req.app.locals.siteContent.render(key, BUILDERS[key]);
}
