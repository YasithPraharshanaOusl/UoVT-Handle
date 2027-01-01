// Studio enhancements. Links and GET forms still work as standalone pages.
const main = document.querySelector('#admin-main');
const topBar = document.querySelector(".admin-topbar");
if (topBar && window.ResizeObserver) new ResizeObserver(() => {
    document.body.style.setProperty("--rs-header", topBar.offsetHeight + "px");
}).observe(topBar);
const toggle = document.querySelector('.rs-rail-toggle');
if (toggle) {
    const key = 'ullms-studio-rail';
    function setRail(collapsed) {
        document.body.classList.toggle('rs-rail-collapsed', collapsed);
        toggle.setAttribute('aria-expanded', String(!collapsed));
        toggle.title = collapsed ? 'Expand navigation' : 'Collapse navigation';
        toggle.setAttribute('aria-label', toggle.title);
    }
    let collapsed = false;
    try { collapsed = sessionStorage.getItem(key) === '1'; } catch {}
    setRail(collapsed);
    toggle.addEventListener('click', () => {
        setRail(collapsed = !collapsed);
        try { sessionStorage.setItem(key, collapsed ? '1' : '0'); } catch {}
    });
}

const search = main.querySelector('input[type=search][name=resourceSearch], input[name=q]');
const filters = main.querySelector('#rs-filters');
if (filters) {
    const trigger = main.querySelector('.rs-filter-toggle');
    const show = on => {
        filters.hidden = !on;
        trigger.setAttribute('aria-expanded', String(on));
    };
    trigger.hidden = false;
    show(Number(filters.dataset.active) > 0);
    trigger.addEventListener('click', () => show(filters.hidden));
    filters.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !e.isComposing) { show(false); trigger.focus(); }
    });
    filters.querySelector('[name=resourceCover]').addEventListener('change', () => filters.closest('form').requestSubmit());
}
if (search) {
    search.setAttribute('aria-keyshortcuts', '/ Control+k Meta+k');
    search.title = 'Search resources ( / or Ctrl + K )';
    document.addEventListener('keydown', e => {
        if (e.defaultPrevented || e.isComposing || e.altKey || e.shiftKey || e.target.isContentEditable ||
            e.target.matches('input,textarea,select') || document.querySelector('dialog[open], .am-drawer.is-open, .admin-sidebar-open, .staff-shortcuts')) return;
        if (e.key === '/' && !e.ctrlKey && !e.metaKey || (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
            e.preventDefault();
            e.stopImmediatePropagation();
            search.focus();
            search.select();
        }
    }, true);
}

// Keep the same tab when moving between links on the current results page.
const inspector = document.querySelector('#link-drawer');
if (inspector && main.classList.contains('rs-library')) {
    const buttons = [...main.querySelectorAll('.rs-inspector-open[data-drawer-open="link-drawer"]')];
    const previous = inspector.querySelector('[data-rs-prev]');
    const next = inspector.querySelector('[data-rs-next]');
    const position = inspector.querySelector('[data-rs-position]');
    const placementSearch = inspector.querySelector('[data-placement-search]');
    const placementList = inspector.querySelector('[data-placement-list]');
    const placementStatus = inspector.querySelector('[data-placement-status]');
    const placementRetry = inspector.querySelector('[data-placement-retry]');
    const placementPageLabel = inspector.querySelector('[data-placement-page]');
    const placementPrevious = inspector.querySelector('[data-placement-prev]');
    const placementNext = inspector.querySelector('[data-placement-next]');
    let index = -1, modified = false;
    let placementPage = 1, placementPages = 1, placementQuery = '', placementController = null, placementTimer = 0;
    let savedListScroll = null;
    document.addEventListener('click', event => {
        if (event.target.closest('[data-drawer-open="link-drawer"]')) savedListScroll = window.scrollY;
    }, true);
    new MutationObserver(() => {
        if (!inspector.classList.contains('is-open') && savedListScroll !== null) {
            const y = savedListScroll;
            savedListScroll = null;
            placementController?.abort();
            requestAnimationFrame(() => window.scrollTo(0, y));
        }
    }).observe(inspector, { attributes: true, attributeFilter: ['class'] });
    const textElement = (tag, className, value) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        node.textContent = value == null ? '' : String(value);
        return node;
    };
    async function loadPlacementPage() {
        const resourceId = inspector.querySelector('[name=resourceId]')?.value;
        if (!resourceId || !/^[1-9]\d*$/.test(resourceId)) return;
        placementController?.abort();
        const controller = placementController = new AbortController();
        placementStatus.classList.remove('is-error');
        placementRetry.hidden = true;
        placementStatus.textContent = 'Loading academic access…';
        placementList.replaceChildren();
        placementList.setAttribute('aria-busy', 'true');
        placementPageLabel.textContent = '';
        placementPrevious.disabled = true;
        placementNext.disabled = true;
        try {
            const params = new URLSearchParams({ page: String(placementPage) });
            if (placementQuery) params.set('q', placementQuery);
            const response = await fetch(`/team/admin/api/resource-studio/resources/${encodeURIComponent(resourceId)}/placements?${params}`, {
                credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' }, signal: controller.signal
            });
            const answer = await response.json();
            if (!response.ok || !Array.isArray(answer.items)) throw new Error(answer.error || 'Academic access could not be loaded.');
            placementPage = answer.page;
            placementPages = answer.pageCount;
            placementPageLabel.textContent = answer.total ? `${answer.page} / ${answer.pageCount} · ${answer.total} placements` : '';
            placementPrevious.disabled = answer.page <= 1;
            placementNext.disabled = answer.page >= answer.pageCount;
            if (!answer.items.length) {
                placementStatus.textContent = placementQuery ? 'No placements match this search.' : 'No academic placements are set for this resource.';
                return;
            }
            for (const item of answer.items) {
                const li = document.createElement('li');
                const path = [item.university, item.faculty, item.department].filter(Boolean).join(' › ');
                const destination = item.degree
                    ? `${item.degree}${item.degreeId ? ` · degree #${item.degreeId}` : ''}`
                    : 'Department placement';
                li.append(textElement('strong', '', destination), textElement('span', '', path));
                li.append(textElement('span', 'rs-placement-period', `Year ${item.studyYear} · Semester ${item.semester}${item.moduleCode ? ` · ${item.moduleCode}` : ''}`));
                if (item.subject && item.subject !== item.degree) li.append(textElement('span', '', item.subject));
                if (item.lecturer || item.curriculum) li.append(textElement('small', '', [item.lecturer, item.curriculum].filter(Boolean).join(' · ')));
                placementList.append(li);
            }
            placementStatus.textContent = '';
        } catch (error) {
            if (error.name === 'AbortError') return;
            placementStatus.textContent = error.message || 'Academic access could not be loaded. Try again.';
            placementStatus.classList.add('is-error');
            placementRetry.hidden = false;
        } finally {
            if (placementController === controller) placementList.removeAttribute('aria-busy');
        }
    }
    placementSearch.addEventListener('input', () => {
        window.clearTimeout(placementTimer);
        placementQuery = placementSearch.value.trim().slice(0, 100);
        placementPage = 1;
        placementTimer = window.setTimeout(loadPlacementPage, 250);
    });
    placementPrevious.addEventListener('click', () => { if (placementPage > 1) { placementPage--; loadPlacementPage(); } });
    placementNext.addEventListener('click', () => { if (placementPage < placementPages) { placementPage++; loadPlacementPage(); } });
    placementRetry.addEventListener('click', loadPlacementPage);
    function syncInspector() {
        const id = inspector.querySelector('[name=resourceId]').value;
        index = buttons.findIndex(button => button.dataset.resource === id);
        modified = false;
        previous.disabled = index < 1;
        next.disabled = index < 0 || index + 1 >= buttons.length;
        position.textContent = index < 0 ? '' : (index + 1) + ' / ' + buttons.length;
        placementSearch.value = '';
        placementQuery = '';
        placementPage = 1;
        placementStatus.classList.remove('is-error');
        loadPlacementPage();
    }
    inspector.addEventListener('drawer-filled', () => {
        syncInspector();
        renderAccessGrantCards();
    });

    function renderAccessGrantCards() {
        const source = inspector.querySelector('[data-access-grant-source]');
        const grid = inspector.querySelector('[data-access-grant-cards]');
        const count = inspector.querySelector('[data-access-grant-count]');
        const empty = inspector.querySelector('[data-access-grant-empty]');
        if (!source || !grid || !count || !empty) return;
        const entries = source.textContent.split(/\\n+/).map(value => value.trim()).filter(Boolean);
        grid.replaceChildren();
        count.textContent = entries.length ? entries.length + (entries.length === 1 ? ' segment' : ' segments') : '0 segments';
        empty.hidden = entries.length > 0;
        for (const entry of entries) {
            const separator = entry.indexOf(' · ');
            const type = separator < 0 ? 'Academic access' : entry.slice(0, separator).trim();
            const destination = separator < 0 ? entry : entry.slice(separator + 3).trim();
            const parts = destination.split(' → ').map(value => value.trim()).filter(Boolean);
            const card = document.createElement('article');
            card.className = 'rs-inspector-grant-card';
            const label = document.createElement('span');
            label.className = 'rs-inspector-grant-type';
            label.textContent = type;
            const target = document.createElement('strong');
            target.className = 'rs-inspector-grant-target';
            target.textContent = parts.pop() || destination;
            card.append(label, target);
            if (parts.length) {
                const path = document.createElement('p');
                path.className = 'rs-inspector-grant-path';
                path.textContent = parts.join('  /  ');
                card.append(path);
            }
            grid.append(card);
        }
    }
    if (!inspector.hidden) syncInspector();
    inspector.addEventListener('input', e => {
        if (e.target.name && e.target.type !== 'search') modified = true;
    });
    const discard = () => !modified || window.confirm('Discard your unsaved changes to this resource?');
    function move(offset) {
        const target = buttons[index + offset];
        if (!target || !discard()) return;
        const active = inspector.querySelector('[data-p1-tab][aria-pressed=true]');
        target.click();
        if (active) {
            active.click();
            requestAnimationFrame(() => active.focus({ preventScroll: true }));
        }
    }
    previous.addEventListener('click', () => move(-1));
    next.addEventListener('click', () => move(1));
    function guardClose(e) {
        if (!discard()) {
            e.preventDefault();
            e.stopImmediatePropagation();
        }
    }
    document.addEventListener('click', e => {
        if (inspector.classList.contains('is-open') && e.target.closest('#link-drawer [data-drawer-close], [data-drawer-backdrop="link-drawer"]')) guardClose(e);
    }, true);
    document.addEventListener('keydown', e => {
        if (!inspector.classList.contains('is-open') || e.isComposing || e.defaultPrevented) return;
        if (e.key === 'Escape') guardClose(e);
        if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.target.matches('select') || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
        e.preventDefault();
        if (!e.repeat) move(e.key === 'ArrowUp' ? -1 : 1);
    }, true);
}

const dialog = main.querySelector('#rs-create');
if (dialog?.showModal) initCreate(dialog);

function initCreate(panel) {
    const endpoint = '/team/resource-studio/create';
    const mount = panel.querySelector('[data-rs-scroll]');
    const status = panel.querySelector('[role=status]');
    const options = panel.querySelector('.rs-entry-options');
    const full = options.querySelector('[data-rs-full]');
    const closeButton = panel.querySelector('header button');
    const another = options.querySelector('[data-rs-again]');
    const done = options.querySelector('[data-rs-close]');
    const library = main.classList.contains('rs-library');
    let saving = false, loaded = false, changed = false, saved = false;
    let current = null, refreshNeeded = false;
    const notice = (text, error = false) => {
        status.hidden = !text;
        status.classList.toggle('is-error', error);
        status.textContent = text;
    };
    const warn = event => { if (changed) { event.preventDefault(); event.returnValue = ''; } };
    function dirty(value) {
        changed = value;
        if (value) window.addEventListener('beforeunload', warn);
        else window.removeEventListener('beforeunload', warn);
    }
    function dismiss() {
        if (saving || (changed && !window.confirm('Discard this unsaved resource?'))) return;
        dirty(false);
        current?.abort();
        current = null;
        panel.close();
        mount.replaceChildren();
        if (refreshNeeded && (library || main.classList.contains('rs-home'))) {
            // Always a GET. Reloading a response to a POST could run maintenance twice.
            const applied = main.querySelector('[data-link-check]')?.dataset.doneUrl;
            const url = new URL(applied || location.href, location.origin);
            url.hash = '';
            url.searchParams.delete('edit');
            url.searchParams.delete('done');
            location.replace(url.href);
        }
    }
    panel.addEventListener('cancel', e => {
        if (e.target === panel) { e.preventDefault(); dismiss(); }
    });
    panel.querySelectorAll('[data-rs-close]').forEach(button => button.addEventListener('click', dismiss));

    async function request(init) {
        const response = await fetch(endpoint + '?panel=1', {
            credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' }, ...init
        });
        if (response.redirected) throw Error('Sign in again to add resources.');
        if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
            throw Error(response.status === 503 ? 'Resource submissions are currently unavailable.' :
                init.method === 'POST' ? 'Save could not be confirmed. Check the Library before retrying.' : 'Unable to load the resource form.');
        }
        return response.json();
    }

    async function save(e) {
        e.stopPropagation();
        if (e.defaultPrevented) return;
        e.preventDefault();
        if (saving || saved) return;
        const form = e.currentTarget;
        const body = new URLSearchParams(new FormData(form));
        saving = true;
        closeButton.disabled = true;
        form.inert = true;
        notice('Saving resource…');
        try {
            const result = await request({ method: 'POST', body, signal: AbortSignal.timeout?.(45000) });
            if (!result.saved) throw Error(result.message || 'Please check the form and try again.');
            refreshNeeded = true;
            saved = true;
            dirty(false);
            mount.replaceChildren();
            notice('Resource saved with the selected access.');
            full.hidden = library;
            full.href = '/team/resource-studio/library';
            full.textContent = 'View library';
            options.hidden = false;
            another.hidden = false;
            done.focus();
        } catch (error) {
            notice(error instanceof TypeError || error.name === 'TimeoutError'
                ? 'Save could not be confirmed. Check the Library before retrying.' : error.message, true);
            status.focus();
        } finally {
            saving = false;
            form.inert = false;
            closeButton.disabled = false;
        }
    }

    async function open() {
        if (panel.open && !saved) return;
        saved = false;
        another.hidden = true;
        options.hidden = true;
        notice('Loading resource options…');
        if (!panel.open) panel.showModal();
        else closeButton.focus();
        const controller = current = new AbortController();
        const timer = setTimeout(() => controller.abort(), 20000);
        try {
            if (!loaded) {
                for (const name of ['admin-resource-entry', 'admin-resource-wizard', 'library-cards']) {
                    const href = '/css/' + name + '.css';
                    if (document.querySelector('link[href^="' + href + '"]')) continue;
                    const style = Object.assign(document.createElement('link'), { rel: 'stylesheet', href });
                    document.head.insertBefore(style, document.querySelector('link[href^="/css/resource-studio.css"]'));
                }
                loaded = true;
            }
            const [data, entry, platform] = await Promise.all([
                request({ signal: controller.signal }),
                import('./admin-resource-entry.js'),
                import('./admin-link-platform.js?studio=1'),
                window.ullmsLibraryCard || import('./library-card.js')
            ]);
            if (controller !== current) return;
            const doc = new DOMParser().parseFromString(data.form, 'text/html');
            const form = doc.querySelector('#resourceForm');
            if (!form) throw Error('Unable to load the resource form.');
            form.action = endpoint;
            // The import screen also has a separate access selector and presets.
            for (const id of ['audienceDialogTitle','audiencePreset']) {
                const field = form.querySelector('#' + id);
                if (field) field.id = 'rs-' + id;
                for (const attr of ['aria-labelledby', 'for']) {
                    form.querySelector('[' + attr + '="' + id + '"]')?.setAttribute(attr, 'rs-' + id);
                }
            }
            const cancel = form.querySelector('.admin-resource-footer a');
            cancel.setAttribute('data-no-loading','');
            cancel.addEventListener('click', e => { e.preventDefault(); dismiss(); });
            mount.replaceChildren(form);
            platform.bindLinkPlatform(form);
            entry.bindEntry(form, data.termMap);
            form.addEventListener('submit', save);
            form.addEventListener('input', () => dirty(true));
            form.addEventListener('change', () => dirty(true));
            notice('');
            mount.scrollTop = 0;
            form.querySelector('[name=visibilityMode]:checked')?.focus({ preventScroll: true });
        } catch (error) {
            if (controller !== current) return;
            mount.replaceChildren();
            notice(error.name === 'AbortError' ? 'Loading took too long. Please try again.' : error.message, true);
            full.href = endpoint;
            full.textContent = 'Open full page';
            full.hidden = options.hidden = false;
        } finally { clearTimeout(timer); }
    }
    another.addEventListener('click', open);
    for (const link of document.querySelectorAll('a[data-rs-modal][href="' + endpoint + '"]:not([data-rs-full])')) {
        link.setAttribute('aria-haspopup','dialog');
        link.setAttribute('data-no-loading','');
        link.addEventListener('click', e => {
            if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.button !== 0) return;
            e.preventDefault();
            if (document.body.classList.contains('admin-sidebar-open')) {
                document.querySelector('.admin-sidebar-close').click();
                document.querySelector('.admin-sidebar-toggle').focus();
            }
            open();
        });
    }
}


/* Floating status tooltips: portal to body so table overflow never clips them. */
{
 const selector = '.rs-link-indicator[title]';
 const tip = document.createElement('div');
 tip.id = 'rs-floating-status-tip';
 tip.setAttribute('role','tooltip');
 tip.hidden = true;
 Object.assign(tip.style,{position:'fixed',zIndex:'10000',maxWidth:'min(280px, calc(100vw - 24px))',padding:'10px 12px',borderRadius:'9px',background:'var(--t-surface, #252525)',color:'var(--t-text, #fff)',border:'1px solid var(--t-border, #777)',boxShadow:'0 8px 24px #0003',fontSize:'13px',lineHeight:'1.5',whiteSpace:'normal',overflowWrap:'anywhere',pointerEvents:'none'});
 document.body.append(tip);
 let current = null;
 function hideTip(){
   if(current){current.removeAttribute('aria-describedby');current=null;}
   tip.hidden=true;
 }
 function showTip(el){
   if(current===el)return;
   hideTip();
   const value=el.dataset.rsTooltip || el.getAttribute('title');
   if(!value)return;
   el.dataset.rsTooltip=value;el.removeAttribute('title');
   current=el;el.setAttribute('aria-describedby',tip.id);
   tip.style.whiteSpace=el.classList.contains('rs-info')?'pre-line':'normal';
   tip.style.maxWidth=el.classList.contains('rs-info')?'min(420px, calc(100vw - 24px))':'min(280px, calc(100vw - 24px))';
   if(el.classList.contains('rs-metadata-info')){tip.textContent='View resource details';tip.style.maxWidth='280px';}else if(el.classList.contains('rs-visibility-icon')){
     tip.style.maxWidth='min(460px, calc(100vw - 24px))';
     const [heading,...entries]=value.split(/\r?\n/);
     const title=document.createElement('strong');
     title.textContent=heading;
     title.style.display='block';
     tip.replaceChildren(title);
     const list=document.createElement('ul');
     Object.assign(list.style,{margin:'8px 0 0',paddingInlineStart:'18px',display:'grid',gap:'7px',fontSize:'12px',lineHeight:'1.5'});
     for(const entry of entries.filter(Boolean)){
       const item=document.createElement('li');
       item.textContent=entry;
       list.append(item);
     }
     if(list.childElementCount)tip.append(list);
    }else if(el.classList.contains('rs-info') || el.closest('.am-row-meta')){
     const isResource=el.classList.contains('rs-info');
     const parts=value.split(isResource?/\r?\n/:/ · /);
     const heading=document.createElement('strong');
     heading.textContent=parts.shift();
     Object.assign(heading.style,{display:'block',fontSize:'13px',fontWeight:'650',lineHeight:'1.4'});
     tip.replaceChildren(heading);
     if(parts.length){
       const body=document.createElement('div');
       body.textContent=parts.join(isResource?'\n':' · ');
       Object.assign(body.style,{marginTop:'7px',paddingTop:'7px',borderTop:'1px solid var(--t-border, #777)',fontSize:'12px',lineHeight:'1.5',whiteSpace:'pre-line'});
       tip.append(body);
     }
     tip.style.maxWidth=isResource?'min(420px, calc(100vw - 24px))':'min(340px, calc(100vw - 24px))';
   }else{tip.textContent=value;}
   tip.hidden=false;
   const r=el.getBoundingClientRect(), w=tip.offsetWidth,h=tip.offsetHeight;
   tip.style.left=Math.max(12,Math.min(innerWidth-w-12,r.left+r.width/2-w/2))+'px';
   tip.style.top=Math.max(12,r.top-h-8>=12?r.top-h-8:Math.min(innerHeight-h-12,r.bottom+8))+'px';
 }
 const target=e=>e.target.closest?.('.rs-link-indicator[title], .rs-link-indicator[data-rs-tooltip]');
 document.addEventListener('pointerover',e=>{const el=target(e);if(el&&e.pointerType!=='touch')showTip(el);});
 document.addEventListener('pointerout',e=>{if(current&&current.contains(e.target)&&!current.contains(e.relatedTarget))hideTip();});
 document.addEventListener('focusin',e=>{const el=target(e);if(el)showTip(el);});
 document.addEventListener('focusout',e=>{if(current===target(e))hideTip();});
 document.addEventListener('click',e=>{const el=target(e);if(el?.classList.contains('rs-metadata-info')){e.preventDefault();hideTip();openResourceDetails(el);}else if(el)showTip(el);else hideTip();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape')hideTip();});
 window.addEventListener('scroll',hideTip,true);
 window.addEventListener('resize',hideTip);
}

/* Read-only resource metadata drawer, independent of the edit inspector. */
function openResourceDetails(trigger) {
 const raw=trigger.dataset.rsTooltip || trigger.getAttribute('title');
 if(!raw || document.querySelector('#rs-resource-details[open]')) return;
 const dialog=document.createElement('dialog');
 dialog.id='rs-resource-details';
 dialog.setAttribute('aria-labelledby','rs-resource-details-title');
 Object.assign(dialog.style,{position:'fixed',inset:'0 0 0 auto',margin:'0',width:'min(480px, 100vw)',maxWidth:'100vw',height:'100dvh',maxHeight:'100dvh',boxSizing:'border-box',padding:'0',border:'1px solid var(--t-border)',background:'var(--t-surface)',color:'var(--t-text)',overflow:'hidden',zIndex:'10001'});
 const style=document.createElement('style');
 style.textContent='#rs-resource-details::backdrop{background:rgba(0,0,0,.42)} #rs-resource-details button:focus-visible{outline:2px solid currentColor;outline-offset:2px}';
 style.textContent += `
#rs-resource-details{border-radius:16px 0 0 16px;box-shadow:-12px 0 48px #0003}
#rs-resource-details .rs-detail-scroll{scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--t-text) 35%,var(--t-surface)) var(--t-surface)}
#rs-resource-details .rs-detail-scroll::-webkit-scrollbar{width:8px}
#rs-resource-details .rs-detail-scroll::-webkit-scrollbar-track{background:var(--t-surface)}
#rs-resource-details .rs-detail-scroll::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--t-text) 35%,var(--t-surface));border:2px solid var(--t-surface);border-radius:8px}
#rs-resource-details .rs-detail-scroll::-webkit-scrollbar-thumb:hover{background:color-mix(in srgb,var(--t-text) 55%,var(--t-surface))}

#rs-resource-details .rs-detail-card{border:1px solid var(--t-border);border-radius:12px;padding:14px;margin-bottom:12px!important;background:color-mix(in srgb,var(--t-text) 3%,var(--t-surface))}
#rs-resource-details .rs-detail-card h3{letter-spacing:.015em}
#rs-resource-details .rs-detail-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
#rs-resource-details .rs-detail-metric{border:1px solid var(--t-border);border-radius:9px;padding:12px 4px;text-align:center}
#rs-resource-details .rs-detail-metric strong{display:block;font-size:23px;font-variant-numeric:tabular-nums}
#rs-resource-details .rs-detail-metric span{font-size:12px;color:var(--t-muted)}
#rs-resource-details .rs-detail-access{display:grid;gap:8px}
#rs-resource-details .rs-detail-access div{border-inline-start:2px solid var(--t-border);padding:6px 10px;overflow-wrap:anywhere}
@media(prefers-reduced-motion:no-preference){#rs-resource-details[open]{animation:rs-detail-enter .18s ease-out}@keyframes rs-detail-enter{from{transform:translateX(24px);opacity:.6}to{transform:translateX(0);opacity:1}}}
@media(max-width:480px){#rs-resource-details{border-radius:0}}
`;
 dialog.append(style);
 const shell=document.createElement('div');
 Object.assign(shell.style,{display:'flex',flexDirection:'column',height:'100%',minHeight:'0'});
 const header=document.createElement('header');
 Object.assign(header.style,{display:'flex',alignItems:'center',justifyContent:'space-between',gap:'12px',padding:'18px 20px',borderBottom:'1px solid var(--t-border)'});
 const heading=document.createElement('h2');heading.id='rs-resource-details-title';heading.textContent='Resource details';heading.style.margin='0';heading.style.fontSize='18px';
 const close=document.createElement('button');close.type='button';close.textContent='×';close.setAttribute('aria-label','Close resource details');
 Object.assign(close.style,{width:'44px',height:'44px',fontSize:'24px',border:'1px solid var(--t-border)',borderRadius:'8px',background:'transparent',color:'inherit',cursor:'pointer'});
 const headingWrap=document.createElement('div');headingWrap.append(heading);
 const subtitle=document.createElement('div');subtitle.textContent='Resource metadata';Object.assign(subtitle.style,{fontSize:'12px',color:'var(--t-muted)',marginTop:'4px'});headingWrap.append(subtitle);
 header.append(headingWrap,close);
 const body=document.createElement('div');body.className='rs-detail-scroll';Object.assign(body.style,{overflowY:'auto',overscrollBehavior:'contain',padding:'14px 16px',flex:'1',minHeight:'0'});
 const entries=raw.split(/\r?\n/).slice(1).map(line=>{const i=line.indexOf(': ');return i<0?null:[line.slice(0,i),line.slice(i+2)];}).filter(Boolean);
 const hero=document.createElement('div');hero.className='rs-detail-card';
 const resourceName=trigger.parentElement?.textContent?.trim();
 const name=document.createElement('strong');name.textContent=resourceName || 'Resource overview';Object.assign(name.style,{display:'block',fontSize:'17px',overflowWrap:'anywhere'});
 const meta=document.createElement('div');meta.textContent=entries.filter(([k])=>['Resource ID','Category','Platform'].includes(k)).map(([k,v])=>k==='Resource ID'?'#'+v:v).join(' · ');Object.assign(meta.style,{fontSize:'12px',color:'var(--t-muted)',marginTop:'6px'});
 hero.append(name,meta);body.append(hero);
 const id=entries.find(([key])=>key==='Resource ID')?.[1]?.replace(/^#/,'');
 if (/^[1-9][0-9]*$/.test(id)) {
   const link=document.createElement('a');
   link.href='/team/resource-studio/access?resource='+id;
   link.className='admin-secondary-button';
   link.textContent='Manage academic access';
   hero.append(link);
 }
 const groups=[['General information',entries.filter(([k])=>!['Visibility','Access','Clicks','Likes','Dislikes','Link status'].includes(k))],['Academic access',entries.filter(([k])=>['Visibility','Access'].includes(k))],['Engagement',entries.filter(([k])=>['Clicks','Likes','Dislikes'].includes(k))],['Link status',entries.filter(([k])=>k==='Link status')]];
 for(const [label,items] of groups){
   if(!items.length)continue;
   const section=document.createElement('section');section.className='rs-detail-card';
   const h=document.createElement('h3');h.textContent=label;Object.assign(h.style,{fontSize:'14px',margin:'0 0 12px',paddingBottom:'8px',borderBottom:'1px solid var(--t-border)'});
   if(label==='Engagement'){
     const metrics=document.createElement('div');metrics.className='rs-detail-metrics';
     for(const [key,value] of items){const tile=document.createElement('div');tile.className='rs-detail-metric';const n=document.createElement('strong'),caption=document.createElement('span');n.textContent=value;caption.textContent=key;tile.append(n,caption);metrics.append(tile);}
     section.append(h,metrics);body.append(section);continue;
   }
   if(label==='Academic access'){
     const values=items.flatMap(([,value])=>value.split(/\s+(?=(?:Degree course|University|Faculty|Department)\s*·)/i)).map(v=>v.trim()).filter(Boolean);
     const count=document.createElement('span');count.textContent=String(values.length);Object.assign(count.style,{float:'right',fontSize:'12px',color:'var(--t-muted)',border:'1px solid var(--t-border)',borderRadius:'12px',padding:'0 8px'});h.append(count);
     const search=document.createElement('input');search.type='search';search.placeholder='Find academic access…';search.setAttribute('aria-label','Search academic access');
     Object.assign(search.style,{width:'100%',boxSizing:'border-box',padding:'9px 10px',marginBottom:'10px',border:'1px solid var(--t-border)',borderRadius:'8px',background:'var(--t-surface)',color:'var(--t-text)',fontSize:'13px'});
     const access=document.createElement('div');access.className='rs-detail-access';Object.assign(access.style,{minWidth:'0'});
     const summary=document.createElement('div');Object.assign(summary.style,{fontSize:'12px',color:'var(--t-muted)',marginTop:'9px'});summary.setAttribute('aria-live','polite');
     let expanded=false;
     const more=document.createElement('button');more.type='button';Object.assign(more.style,{width:'100%',marginTop:'10px',padding:'9px',border:'1px solid var(--t-border)',borderRadius:'8px',background:'transparent',color:'inherit',cursor:'pointer',fontSize:'13px'});
     more.addEventListener('click',()=>{expanded=!expanded;renderAccess();});
     function renderAccess(){
       const filtered=values.filter(v=>v.toLowerCase().includes(search.value.trim().toLowerCase()));
       access.replaceChildren();
       const visible=expanded?filtered:filtered.slice(0,4);
       for(const part of visible){
         const item=document.createElement('article');Object.assign(item.style,{border:'1px solid var(--t-border)',borderRadius:'8px',padding:'10px',minWidth:'0',overflowWrap:'anywhere'});
         const split=part.indexOf(' · '), type=split<0?'Access':part.slice(0,split), detail=split<0?part:part.slice(split+3);
         const path=detail.split(' → ');
         const tag=document.createElement('span');tag.textContent=type;Object.assign(tag.style,{fontSize:'11px',color:'var(--t-muted)',display:'block',marginBottom:'4px'});
         const title=document.createElement('strong');title.textContent=path.pop();Object.assign(title.style,{display:'block',fontSize:'13px',lineHeight:'1.45'});
         item.append(tag,title);
         if(path.length){const parent=document.createElement('small');parent.textContent=path.join(' → ');Object.assign(parent.style,{display:'block',color:'var(--t-muted)',fontSize:'12px',marginTop:'4px'});item.append(parent);}
         access.append(item);
       }
       summary.textContent=filtered.length?'Showing '+visible.length+' of '+values.length+' access entries':'No matching access entries';
       more.hidden=filtered.length<=4;more.textContent=expanded?'Show less':'Show '+(filtered.length-4)+' more';more.setAttribute('aria-expanded',String(expanded));
     }
     search.addEventListener('input',renderAccess);renderAccess();
     section.append(h);if(values.length>4)section.append(search);section.append(access,more,summary);body.append(section);continue;
   }
   const dl=document.createElement('dl');Object.assign(dl.style,{display:'grid',gridTemplateColumns:'minmax(80px, 100px) minmax(0,1fr)',gap:'10px 12px',margin:'0',fontSize:'13px',lineHeight:'1.5'});
   for(const [key,value] of items){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=key==='Visibility'?'Access':key;dt.style.color='var(--t-muted)';dd.textContent=value;Object.assign(dd.style,{margin:'0',overflowWrap:'anywhere',whiteSpace:'pre-line'});dl.append(dt,dd);}
   section.append(h,dl);body.append(section);
 }
 shell.append(header,body);dialog.append(shell);document.body.append(dialog);
 close.addEventListener('click',()=>dialog.close());
 dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
 const root=document.documentElement;
 const previousOverflow=root.style.overflow;
 const previousBodyOverflow=document.body.style.overflow;
 dialog.addEventListener('close',()=>{
   root.style.overflow=previousOverflow;
   document.body.style.overflow=previousBodyOverflow;
   dialog.remove();trigger.focus({preventScroll:true});
 },{once:true});
 dialog.showModal();
 root.style.overflow='hidden';
 document.body.style.overflow='hidden';
 close.focus();
}
