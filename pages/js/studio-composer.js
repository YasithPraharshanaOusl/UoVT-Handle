import {
    $,
    esc,
    I,
    config,
    root,
    dialog,
    btn,
    ib,
    field,
    input,
    select,
    modal,
    toast,
    initialize,
    ytMark
} from './studio-composer-ui.js';
import { accessControls } from './studio-composer-access.js';
import { detectResourcePlatform } from './resource-link-platform.js';

const types = { yt: 'YouTube', drive: 'Google Drive', telegram: 'Telegram', whatsapp: 'WhatsApp', default: 'Web link' };
const verbs = {
    yt: 'Watch lecture',
    drive: 'Open in Drive',
    telegram: 'Open Telegram',
    whatsapp: 'Open WhatsApp',
    default: 'Open resource'
};
const blank = () => ({
    url: '',
    title: '',
    label: 'Open resource',
    category: config.categories[0]?.slug || '',
    description: '',
    batch: '',
    mode: 'selected',
    rows: [],
    period: 1,
    hidden: false,
    image: '',
    linkType: 'default'
});
// Draft and access changes are local until the final review is confirmed.
const data = blank();
let automatic = '';
const storageKey = 'ullms:add-resource:' + config.by;
let busy = false,
    dirty = false,
    previewIndex = 0,
    duplicate = null,
    timer,
    version = 0,
    labelEdited = false;
function warnUnsaved(event) {
    if (!dirty && !busy) return;
    event.preventDefault();
    event.returnValue = '';
}
function updateGuard() {
    if (dirty || busy) window.addEventListener('beforeunload', warnUnsaved);
    else window.removeEventListener('beforeunload', warnUnsaved);
}
function setDirty(value) {
    dirty = value;
    updateGuard();
}
const access = accessControls(data, (i) => {
    setDirty(true);
    previewIndex = data.rows[i] ? i : 0;
    refresh();
});
const title = () => data.title.trim() || 'Resource title';
const sourceIcon = () => (data.linkType === 'yt' ? ytMark : I(data.linkType === 'drive' ? 'file' : 'link', 18));
function valid(url) {
    try {
        const u = new URL(url);
        return /^https:\/\/[^/]/i.test(url) && !u.username && !u.password && !/[\s<>"\\]/.test(url);
    } catch {
        return false;
    }
}
function restoreButton() {
    try {
        return sessionStorage.getItem(storageKey) ? btn('clock', 'Restore draft', 'restore', 'ghost') : '';
    } catch {
        return '';
    }
}
function render() {
    $('#admin-main').innerHTML = `<div class="composer">
        <div class="composeTop"><h1>Add resource</h1><div id="draftTools">${btn('refresh', 'Start blank', 'reset', 'ghost')}${restoreButton()}</div>
        <div class="composeActions">${ib('eye', 'Preview student card', 'expand', 'previewMobile')}${btn('save', 'Save draft', 'draft')}${btn('board', 'Review & add', 'review', 'primary')}</div></div>
        <div class="composeGrid"><div class="composeColumn">
        <section class="composeForm">
        <div class="spread"><h2>${I('details', 20)}Resource details</h2><span class="sourceStatus" id="sourceStatus"></span></div>
        <label for="url">Resource link</label><div class="sourceInput"><span id="sourceMark"></span>
        ${input('url', 'Paste a YouTube, Drive or web link', data.url, 2048, 'url')}${ib('x', 'Clear link', 'clearLink', 'clearLink')}</div>
        <div id="linkWarning" role="status"></div>
        <div class="spread titleLabel"><label for="title">Resource title</label><small id="titleCount"></small></div>
        ${input('title', 'e.g. Fluid Mechanics – Bernoulli’s Equation', data.title)}
        <div class="composePair">${field(
            'Category',
            select(
                'category',
                config.categories.map((c) => [c.slug, c.label]),
                data.category,
                'Category'
            )
        )}
        ${field('Button label', input('label', 'Open resource', data.label, 120))}</div>
        <details class="notesFold" ${data.description || data.batch ? 'open' : ''}><summary>${I('file', 16)}Description <small>Optional</small>${I('down', 15)}</summary>
        <div class="stack moreFields">${field('Description', `<textarea id="description" maxlength="600" rows="3" placeholder="What will students learn?">${esc(data.description)}</textarea>`)}
        <div class="two">${field('Batch', input('batch', 'e.g. 24/25', data.batch, 20))}${field('Link type', select('linkType', Object.entries(types), data.linkType, 'Link type'))}</div>
        <small>The batch label applies to the whole resource.</small></div></details></section>
        <section class="composeAccess"><div id="draftAccess"></div></section><div id="createError" role="alert"></div></div>
        <div class="composeColumn composeSide"><section class="composePreview">
        <div class="spread"><h2>${I('eye', 20)}Student preview</h2>${ib('focus', 'Expand preview', 'expand')}</div>
        <div id="studentCard"></div><div id="studentContext"></div></section>
        <section class="composeVisibility"><h2>${I('tune', 20)}Visibility</h2>
        <div class="pubOptions">${btn('eye', 'Visible', 'visible')}${btn('eyeOff', 'Hidden', 'hidden')}</div><small id="visibilityHint"></small></section>
        </div></div></div>`;
    access.render();
    checkLink();
    refresh();
}
function updateCard() {
    $('#titleCount').textContent = data.title.length + ' / 160';
    $('#createError').textContent = '';
    $('#studentCard').innerHTML = card();
    $('.clearLink').hidden = !data.url;
    $('#sourceMark').innerHTML = sourceIcon();
    $('#sourceStatus').innerHTML = detectResourcePlatform(data.url)
        ? `<span class="mint">${I('tick', 16)}${types[data.linkType]} detected</span>`
        : '';
    $('#linkType').disabled = !!detectResourcePlatform(data.url);
}
function refresh() {
    updateCard();
    $('#studentContext').innerHTML = access.choices(previewIndex);
    if ($('#previewCampus'))
        $('#previewCampus').onchange = (e) => {
            previewIndex = Number(e.target.value);
            updateCard();
        };
    document.querySelectorAll('.pubOptions button').forEach((b) => {
        b.setAttribute('aria-pressed', String((b.dataset.do === 'hidden') === data.hidden));
        b.disabled = data.mode === 'admin' && b.dataset.do === 'visible';
    });
    $('#visibilityHint').textContent =
        data.mode === 'admin'
            ? 'Admin only. Change academic access to share with students.'
            : data.hidden
              ? 'Hidden in student libraries. Access settings are retained.'
              : data.mode === 'all'
                ? 'All registered students can view it.'
                : data.rows.length
                  ? 'Only students with the selected access can view it.'
                  : 'Select academic access before adding.';
}
function card(full = false) {
    const category = config.categories.find((c) => c.slug === data.category)?.label || 'Choose category';
    const artwork = data.image || automatic;
    const heading = title()
        .split(/\s+[–—-]\s+|:/)[0]
        .slice(0, 42);
    const subtitle = access.subtitle(previewIndex) || category;
    return `<div class="actualCard"><div class="lectureArt">
        <div class="waterCover"><div>${esc(subtitle)}</div><strong>${esc(heading)}</strong></div>
        ${artwork && artwork !== config.pictures[0].value ? `<img class="ownCover" referrerpolicy="no-referrer" alt="Resource cover" src="${esc(artwork)}">` : ''}
        ${full ? '' : ib('image', 'Change cover', 'cover', 'changeArt')}
        ${data.linkType === 'yt' ? ib('play', 'Open resource', 'open', 'playSymbol') : ''}</div>
        <div class="cardCopy"><div class="sourceLine">${sourceIcon()}${types[data.linkType]}<span>·</span>${esc(category)}</div>
        <h3>${esc(title())}</h3><small>${esc(access.context(previewIndex))}${data.batch ? ' · ' + esc(data.batch) : ''}</small>
        ${data.description ? `<p class="studentDesc">${esc(data.description)}</p>` : ''}
        ${full ? btn('link', data.label || 'Open resource', 'open', 'previewAction') : ''}</div></div>`;
}
function cover() {
    modal(
        'Choose cover',
        `<div class="coverChoices">
        <button data-do="auto" aria-pressed="${!data.image}">${I('image')}Automatic</button>
        ${config.pictures.map(({ value, label }, i) => `<button title="${esc(label)}" data-do="picture|${i}" aria-pressed="${value === data.image}"><img alt="${esc(label)}" src="${esc(value)}"></button>`).join('')}</div>
        ${field('Custom image URL', input('customUrl', 'https://…', valid(data.image) ? data.image : '', 2048, 'url'))}
`,
        btn('', 'Cancel', 'close') + btn('check', 'Use image URL', 'custom', 'primary')
    );
    $('#customUrl').onkeydown = (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            $('[data-do="custom"]').click();
        }
    };
    $('#customUrl').oninput = () => ($('#problem').textContent = '');
}
function setCover(image) {
    data.image = image;
    setDirty(true);
    dialog.close();
    updateCard();
}
async function post(action, values) {
    const response = await fetch(root + '/create', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ ...values, action })
    });
    if (response.redirected) throw Error('Sign in again before saving.');
    if (!response.headers.get('content-type')?.includes('application/json'))
        throw Error('Unable to confirm this request. Check the Library before retrying.');
    const result = await response.json();
    if (!response.ok) throw Error(result.message || 'Could not save the resource.');
    return result;
}
function checkLink() {
    const token = ++version;
    clearTimeout(timer);
    duplicate = null;
    automatic = '';
    const warning = $('#linkWarning');
    warning.textContent = data.url && !valid(data.url) ? 'Enter a full HTTPS link without credentials.' : '';
    if (!valid(data.url)) return;
    timer = setTimeout(async () => {
        try {
            const result = await post('check-link', { url: data.url });
            if (token !== version) return;
            duplicate = result.duplicate;
            automatic = result.preview || '';
            if (!data.image && automatic) $('#studentCard').innerHTML = card();
            if (duplicate && dialog.open && dialog.querySelector('[data-do="submit"]')) {
                $('#problem').textContent =
                    'This link is already in the Library. Return to the editor to view its access.';
                dialog.querySelector('[data-do="submit"]').disabled = true;
            }
            if (duplicate)
                warning.innerHTML = `This link is already in the Library. <a href="${root}/access?resource=${Number(duplicate)}" target="_blank" rel="noopener">View access</a>`;
        } catch {
            if (token === version)
                warning.textContent = 'Link check unavailable. Duplicates will be checked again on save.';
        }
    }, 500);
}
function updateLink() {
    data.url = $('#url').value.trim();
    data.linkType = detectResourcePlatform(data.url) || 'default';
    $('#linkType').value = data.linkType;
    if (!labelEdited) {
        data.label = verbs[data.linkType];
        $('#label').value = data.label;
    }
    checkLink();
}
document.addEventListener(
    'error',
    (event) => {
        const img = event.target;
        if (!img.matches?.('img.ownCover')) return;
        img.remove();
        if (data.image) toast('The cover could not load. Choose another image or check the URL.');
    },
    true
);
$('#admin-main').addEventListener('input', (e) => {
    const { id, value } = e.target;
    if (!['title', 'url', 'category', 'batch', 'description', 'label', 'linkType'].includes(id)) return;
    data[id] = value;
    setDirty(true);
    if (id === 'url') updateLink();
    if (id === 'label') labelEdited = !!value;
    updateCard();
});
function validate() {
    if (!valid(data.url)) return ['#url', 'Enter a valid HTTPS link.'];
    if (duplicate) return ['#url', 'This link is already in the Library.'];
    if (data.batch.trim() && !/^[A-Za-z0-9][A-Za-z0-9 ./,&+-]*$/.test(data.batch.trim())) {
        $('.notesFold').open = true;
        return ['#batch', 'Use a batch such as 24/25 or 2025.'];
    }
    if (!data.title.trim()) return ['#title', 'Enter a resource title.'];
    if (!data.category) return ['#category', 'Choose an active category.'];
    if (!data.label.trim()) return ['#label', 'Enter a button label.'];
    if (data.mode === 'selected' && !data.rows.length) return ['.manageScope', 'Select academic access.'];
}
function review() {
    const error = validate();
    if (error) {
        $(error[0]).focus();
        $('#createError').textContent = error[1];
        toast(error[1]);
        return;
    }
    modal(
        'Review resource',
        `<div class="reviewSummary"><h3>${esc(title())}</h3><p class="destinationUrl">${esc(data.url)}</p>
        <small>${esc(config.categories.find((c) => c.slug === data.category)?.label)} · ${esc(data.label)} ${data.batch ? ' · Batch ' + esc(data.batch) : ''}</small>
        <p>${esc(data.description)}</p></div>
        <div class="row wrap"><span class="tag ${data.hidden ? 'plain' : 'mint'}">${data.mode === 'admin' ? 'Admin only' : data.hidden ? 'Hidden' : 'Visible'}</span>
        ${data.rows.length ? `<span class="tag blue">${data.rows.length} selected</span>` : ''}</div>
        <div>${access.summary()}</div>`,
        btn('', 'Keep editing', 'close', 'ghost') + btn('plus', 'Add to Library', 'submit', 'primary')
    );
}
async function submit() {
    if (busy) return;
    const problem = validate();
    if (problem) {
        $('#problem').textContent = problem[1];
        return;
    }
    busy = true;
    updateGuard();
    const button = dialog.querySelector('[data-do="submit"]');
    button.disabled = true;
    button.textContent = 'Saving…';
    try {
        const result = await post('studio-create', data);
        if (!result.saved) throw Error('Save not confirmed. Check your Library.');
        setDirty(false);
        version++;
        try {
            sessionStorage.removeItem(storageKey);
        } catch {}
        modal(
            'Resource added',
            `<h3>${esc(title())}</h3><p>${data.hidden || data.mode === 'admin' ? 'Saved privately.' : 'Saved with the selected academic access.'}</p>`,
            btn('plus', 'Add another', 'blank') +
                `<a class="primary" href="${root}/library?resourceSearch=${encodeURIComponent(data.title)}">Open Library</a>`,
            true
        );
        Object.assign(data, blank());
        labelEdited = false;
        previewIndex = 0;
        render();
    } catch (error) {
        button.disabled = false;
        button.textContent = 'Add to Library';
        $('#problem').textContent = error.message;
        $('#problem').scrollIntoView({ block: 'nearest' });
    } finally {
        busy = false;
        updateGuard();
    }
}
function draft() {
    try {
        sessionStorage.setItem(storageKey, JSON.stringify(data));
        setDirty(false);
        toast('Draft saved in this tab');
        if (!$('#draftTools [data-do="restore"]')) $('#draftTools').insertAdjacentHTML('beforeend', restoreButton());
    } catch {
        toast('Draft storage is unavailable in this browser.');
    }
}
function restore() {
    try {
        const d = JSON.parse(sessionStorage.getItem(storageKey));
        if (
            !d ||
            !['selected', 'admin', 'all'].includes(d.mode) ||
            typeof d.title !== 'string' ||
            typeof d.url !== 'string' ||
            typeof d.image !== 'string' ||
            (d.image && !valid(d.image) && !config.pictures.some((p) => p.value === d.image)) ||
            !config.categories.some((c) => c.slug === d.category) ||
            !Array.isArray(d.rows) ||
            d.rows.some((r) => !config.nodes.some((n) => n.key === r.key)) ||
            !Object.hasOwn(types, d.linkType)
        )
            return toast('Review the academic catalogue. This draft is outdated.');
        if (dirty && !confirm('Replace your unsaved changes with the saved draft?')) return;
        for (const k of Object.keys(blank())) data[k] = d[k];
        labelEdited = data.label !== verbs[data.linkType];
        previewIndex = 0;
        setDirty(false);
        render();
        toast('Draft restored');
    } catch {
        toast('This draft could not be opened.');
    }
}
function reset() {
    if (dirty && !confirm('Discard your unsaved changes?')) return;
    Object.assign(data, blank());
    labelEdited = false;
    previewIndex = 0;
    setDirty(false);
    dialog.close();
    render();
    $('#url').focus();
}
initialize(
    {
        ...access.actions,
        review,
        submit,
        draft,
        restore,
        cover,
        reset,
        blank: reset,
        clearLink() {
            $('#url').value = '';
            setDirty(true);
            updateLink();
            updateCard();
            $('#url').focus();
        },
        open() {
            if (valid(data.url)) window.open(data.url, '_blank', 'noopener,noreferrer');
            else toast('Add an HTTPS link first.');
        },
        expand() {
            modal(
                'Student preview',
                card(true) + (!data.image ? '<small>Automatic cover preview. The saved image may differ.</small>' : ''),
                btn('', 'Done', 'close', 'primary'),
                true
            );
        },
        auto: () => setCover(''),
        picture: (i) => setCover(config.pictures[i].value),
        custom() {
            const url = $('#customUrl').value.trim();
            if (valid(url)) setCover(url);
            else $('#problem').textContent = 'Enter a valid HTTPS image URL.';
        },
        visible() {
            data.hidden = false;
            setDirty(true);
            refresh();
        },
        hidden() {
            data.hidden = true;
            setDirty(true);
            refresh();
        }
    },
    () => busy
);
render();
