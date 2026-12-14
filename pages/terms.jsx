import { renderLegalPage } from '../lib/legal-page.js';
import { applyPublicCache } from '../lib/public-cache.js';
import { TERMS } from '../lib/legal-text.js';

// The words are in lib/legal-text.js (with the "last updated" date); the layout is in lib/legal-page.js.
// The top bar and footer tags are written here, in the page file, because only a page file has its component tags replaced.
export default function(req, res) {
    applyPublicCache(req, res);
    renderLegalPage(res, { doc: TERMS, title: 'Terms of use', nav: `<nav.comp></nav.comp>`, footer: `<footer.comp></footer.comp>` });
}
