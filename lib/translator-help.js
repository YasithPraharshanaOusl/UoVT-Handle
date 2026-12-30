// Static help only. Never put a user's draft or a team's glossary into the examples.
const paths = {
    book: 'M12 6c-3-2-6-2-10-1v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14',
    close: 'M6 6l12 12M18 6L6 18',
    edit: 'M14 4H4v16h16V10M9 15l1-4 9-9 3 3-9 9-4 1z',
    tools: 'M3 7h5m4 0h9M3 17h9m4 0h5M8 5h4v4H8zM12 15h4v4h-4z',
    keys: 'M2 5h20v14H2zM6 9h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M6 12h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M8 15h8',
    simple: 'M3 4h18v16H3z',
    standard: 'M3 4h18v16H3zM9 4v16',
    advanced: 'M2 4h20v16H2zM8 4v16M16 4v16',
    scan: 'M12 7v6M12 17v.1M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
    bookmark: 'M6 3h12v18l-6-4-6 4z',
    guide: 'M5 3h14v18H5zM8 7h8M8 11h8M8 15h6',
    arrow: 'M4 12h16m-6-6 6 6-6 6'
};
const icon = name => `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;

export const helpButton = `<button type="button" class="trn-secondary lr-help-button" data-open-lr-help hidden aria-haspopup="dialog" aria-controls="lr-help" aria-label="Quick guide" title="Quick guide (සිංහල / English)">
    ${icon('book')}<span>Quick guide</span></button>`;

function guideCopy(lang, admin) {
    const t = (si, en) => lang === 'si' ? si : en;
    const step = (title, description, example = '') => `<li><h3>${title}</h3><p>${description}</p>${example}</li>`;
    const item = (symbol, name, description) => `<li>${icon(symbol)}<div><h3 lang="en">${name}</h3><p>${description}</p></div></li>`;
    const shortcut = (label, ...keys) => `<div><dt><span>${label}</span></dt><dd>${keys.map(key => `<kbd lang="en">${key}</kbd>`).join(' + ')}</dd></div>`;
    const example = `<div class="lr-sample">
        <div lang="en"><span>English source</span>Save <code>{count}</code> files</div>
        ${icon('arrow')}
        <div lang="si"><span>සිංහල</span>ගොනු <code>{count}</code> ක් සුරකින්න</div>
    </div>`;
    const translate = `<ol class="lr-steps">
        ${step(t('පෙළක් තෝරන්න', 'Choose a phrase'),
            t('<b lang="en">Phrase library</b> එකේ <b lang="en">Standard</b> තෝරන්න. <b lang="en">Pending</b> ඔබා ලැයිස්තුවෙන් පෙළක් තෝරන්න.',
              'In <b>Phrase library</b>, choose <b>Standard</b>. Open <b>Pending</b> and select a phrase from the list.'))}
        ${step(t('පරිවර්තනය ලියන්න', 'Write the translation'),
            t('මුල් පෙළ කියවා <b lang="en">Translation</b> කොටුවේ පරිවර්තනය ලියන්න. <code>{count}</code> වැනි සලකුණු එලෙසම තබන්න.',
              'Read the English source and type in <b>Translation</b>. Keep placeholders like <code>{count}</code> exactly as written.'), example)}
        ${admin ? step(t('පරීක්ෂා කර පළ කරන්න', 'Check and publish'),
            t('අර්ථය සහ අක්ෂර වින්‍යාසය බලන්න. <b lang="en">Save and publish</b> හෝ <b lang="en">Publish &amp; next</b> එබූ විගස පරිවර්තනය වෙබ් අඩවියේ පළ වෙනවා.',
              'You are a reviewer. Check the wording and spelling. Both <b>Save and publish</b> and <b>Publish &amp; next</b> make the translation live immediately.'))
            : step(t('කෙටුම්පත සුරකින්න', 'Save your draft'),
            t('<b lang="en">Save draft</b> හෝ <b lang="en">Save draft &amp; next</b> ඔබන්න. අවසන් කළ පසු <b lang="en">Submit for review</b> තෝරන්න. සමාලෝචකයා අනුමත කළ පසු පරිවර්තනය පළ වෙනවා.',
              'Choose <b>Save draft</b> or <b>Save draft &amp; next</b>, then <b>Submit for review</b> when ready. Your translation goes live after approval.'))}
    </ol>`;

    const tools = `<ul class="lr-items">
        ${item('simple', 'Simple', t('පෙළක් ලියන්න වැඩි ඉඩක් අවශ්‍ය නම් සංස්කාරකය පමණක් පෙන්වයි.', 'Show just the editor for more writing space.'))}
        ${item('standard', 'Standard', t('පෙළ ලැයිස්තුවෙන් එකක් තෝරා එතැනම පරිවර්තනය කරන්න.', 'Pick a phrase from the list and edit it in the same view.'))}
        ${item('advanced', 'Advanced', t('ගැළපෙන පද, සමාන පරිවර්තන සහ ලිවීමේ උපදෙස් බලන්න.', 'See glossary matches, similar translations and the style guide.'))}
        ${item('scan', 'Scan', t('වෙබ් අඩවියෙන් හඳුනාගත් පෙළ බලන්න. ලැයිස්තුවට යළි එන්න <b lang="en">All</b> ඔබන්න.', 'View phrases found by the site scan. Choose <b>All</b> to return to the library.'))}
        ${item('edit', 'Scratchpad', t('සුරකින්න කලින් වචන අත්හදා බලන්න. අවශ්‍ය නම් <b lang="en">Insert translation</b> ඔබන්න.', 'Try wording without saving. Use <b>Insert translation</b> to put it in the editor.'))}
        ${item('bookmark', 'Bookmark', t('පසුව බලන්න පෙළක් සලකුණු කරන්න.', 'Mark a phrase so you can return to it from Bookmarks.'))}
    </ul>`;
    const resources = `<ul class="lr-items">
        ${item('book', 'Glossary', t('වචනයකට කණ්ඩායම තෝරාගත් යෙදුම බලන්න.', 'Look up the term your team prefers.') +
            ' <strong lang="en">Save → <span lang="si">සුරකින්න</span></strong>')}
        ${item('guide', 'Style guide', t('කණ්ඩායමේ ලිවීමේ රීති බලන්න. උදාහරණයක් ලෙස බොත්තමක ක්‍රියාව කෙටියෙන් ලියන්න.', 'Follow the team’s writing rules. For example, keep button labels short.') +
            ' <strong lang="en">Save changes → <span lang="si">වෙනස්කම් සුරකින්න</span></strong>')}
        ${item('advanced', 'Phrase library', t('<b lang="en">Advanced</b> තේරූ විට ගැළපෙන පද පෙනෙනවා. උපදෙස් බලන්න උදව් තීරුවේ පහළින් <b lang="en">Style guide</b> ඔබන්න.',
            'Choose <b>Advanced</b> for matching terms. Open <b>Style guide</b> at the bottom of the help panel.'))}
    </ul><p class="lr-tip">${admin ? t('පද එක් කිරීමට <b lang="en">Add term</b> සහ රීති සුරැකීමට <b lang="en">Save guide</b> භාවිත කරන්න. කලින් පළ කළ පෙළ වෙනස් වන්නේ නැහැ.',
        'Use <b>Add term</b> for new entries and <b>Save guide</b> for writing rules. Published translations stay unchanged.')
        : t('පද හෝ උපදෙස් නැතත් පරිවර්තනය කරන්න පුළුවන්. සැකයක් ඇත්නම් <b lang="en">Ask Reviewer</b> ඔබන්න.',
        'You can translate even if both resources are empty. Use <b>Ask Reviewer</b> if you need advice.')} </p>`;

    const shortcuts = `<p class="lr-tip" data-shortcuts-off hidden>${t('කෙටිමං අක්‍රියයි. ඒවා සක්‍රිය කිරීමට', 'Shortcuts are off. To enable them, select')} <b lang="en">Settings → Enable keyboard shortcuts</b>${t(' තෝරන්න.', '.')}</p>
        <dl class="lr-keys">
        ${shortcut(t('පෙළක් හෝ පිටුවක් සොයන්න', 'Search phrases or pages'), 'Ctrl / ⌘', 'K')}
        ${shortcut(t('පෙර පෙළට යන්න', 'Previous phrase'), 'Alt', '↑')}
        ${shortcut(t('ඊළඟ පෙළට යන්න', 'Next phrase'), 'Alt', '↓')}
        ${shortcut(admin ? t('පරිවර්තනය පළ කරන්න', 'Publish translation') : t('කෙටුම්පත සුරකින්න', 'Save draft'), 'Ctrl / ⌘', 'Enter')}
        ${shortcut(t('මාර්ගෝපදේශය වසන්න', 'Close this guide'), 'Esc')}
        </dl><p class="lr-tip">${t('පෙළ මාරු කිරීමට හෝ සුරැකීමට මාර්ගෝපදේශය වසා <b lang="en">Phrase library</b> එකේ <b lang="en">Translation</b> කොටුව තෝරන්න.',
        'To navigate or save, close this guide and focus the <b>Translation</b> field in the Phrase library.')}</p>`;

    const topics = [
        ['translate', 'edit', t('පරිවර්තනය', 'Translate'), translate],
        ['tools', 'tools', t('මෙවලම්', 'Tools'), tools],
        ['resources', 'book', t('යොමු', 'Resources'), resources],
        ['shortcuts', 'keys', t('කෙටිමං', 'Shortcuts'), shortcuts]
    ];
    return `<section lang="${lang}" data-help-copy${lang === 'en' ? ' hidden' : ''}>
        <div class="lr-topics" role="tablist" aria-label="${t('මාතෘකා', 'Guide topics')}">
        ${topics.map(([id, symbol, title], i) => `<button type="button" role="tab" data-topic="${id}" id="lr-${lang}-${id}" aria-selected="${!i}" aria-controls="lr-${lang}-${id}-body" tabindex="${i ? -1 : 0}">${icon(symbol)}<span>${title}</span></button>`).join('')}</div>
        ${topics.map(([id,,, body], i) => `<div role="tabpanel" tabindex="0" id="lr-${lang}-${id}-body" aria-labelledby="lr-${lang}-${id}"${i ? ' hidden' : ''}>${body}</div>`).join('')}
    </section>`;
}

export function translatorHelp(admin) {
    return `<dialog id="lr-help" class="lr-help" aria-labelledby="lr-title">
        <div class="lr-titlebar">
            <h2 id="lr-title">${icon('book')}Quick guide</h2>
            <span class="lr-role">${admin ? 'Reviewer' : 'Translator'}</span>
            <div class="lr-languages" role="group" aria-label="Guide language">
                <button type="button" lang="si" data-help-lang="si" aria-pressed="true">සිංහල</button>
                <button type="button" lang="en" data-help-lang="en" aria-pressed="false">English</button>
            </div>
            <button type="button" data-close-help aria-label="Close quick guide" autofocus>${icon('close')}</button>
        </div>
        ${guideCopy('si', admin)}${guideCopy('en', admin)}
    </dialog>`;
}
