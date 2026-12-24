import { escapeHtml as e } from '../../../lib/html.js';
import { lecturerHead } from '../../../lib/lecturer-layout.js';

export default function lecturerCollection(req, res) {
    const set = req.lecturer.collection;
    const items = set.items.map((item, index) => `<article class="lec-public-item"><span class="lec-public-number">${String(index + 1).padStart(2, '0')}</span><div><h2>${e(item.label)}</h2>${item.description ? `<p>${e(item.description)}</p>` : ''}<span class="lec-public-type">${e(item.linkType || 'Learning resource')}</span></div><a href="${e(item.url)}" target="_blank" rel="noopener noreferrer">Open link ↗</a></article>`).join('');
    const body = `<!doctype html><html lang="en"><head>${lecturerHead(set.title)}</head><body class="lec-body lec-public-body"><header class="lec-public-header"><a class="lec-brand" href="/"><span class="lec-brand-mark">U</span><span>ULLMS<small>Learning Resources</small></span></a><a href="/account">My account ↗</a></header><main class="lec-public-main"><p class="lec-eyebrow">LECTURER COLLECTION · ${e(set.subjectTitle)}</p><h1>${e(set.title)}</h1><p class="lec-public-description">${e(set.description || 'Learning materials shared for this subject.')}</p><div class="lec-public-meta"><span>${e(set.lecturerName)}</span><span>Period ${Number(set.semester)}</span>${set.batch ? `<span>Batch ${e(set.batch)}</span>` : ''}</div><section class="lec-public-list"><div class="lec-panel-heading"><div><h2>Learning materials</h2><p>${set.items.length} organised resources, in recommended order.</p></div></div>${items}</section><footer class="lec-public-footer">ULLMS · Academic learning resources</footer></main></body></html>`;
    return res.send(body);
}
