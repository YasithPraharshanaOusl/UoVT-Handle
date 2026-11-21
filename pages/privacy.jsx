import { renderLegalPage } from '../lib/legal-page.js';
import { applyPublicCache } from '../lib/public-cache.js';
import { PRIVACY } from '../lib/legal-text.js';

// The words are in lib/legal-text.js (with the "last updated" date); the layout is in lib/legal-page.js.
export default function(req, res) {
    applyPublicCache(req, res);
    renderLegalPage(res, { doc: PRIVACY, title: 'Privacy' });
}
