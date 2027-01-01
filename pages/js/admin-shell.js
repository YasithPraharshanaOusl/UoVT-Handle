// Admin shell behaviour: the notification bell, side panels (drawers), bulk selection, list search and confirm prompts.
// Plain script, no libraries. Everything that comes from the server is written with textContent, never innerHTML.
(() => {
    'use strict';
    const $ = (selector, root = document) => root.querySelector(selector);
    const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
    const el = (tag, className, text) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    };

    /* ---------- Notification bell ---------- */
    function initBell() {
        const root = $('[data-bell]');
        if (!root) return;
        const toggle = $('[data-bell-toggle]', root);
        const panel = $('[data-bell-panel]', root);
        const body = $('[data-bell-body]', root);
        const countBadge = $('[data-bell-count]', root);
        const readButton = $('[data-bell-read]', root);
        let loading = false;

        const timeText = value => {
            const date = new Date(value);
            if (Number.isNaN(date.getTime())) return '';
            const minutes = Math.round((Date.now() - date.getTime()) / 60000);
            if (minutes < 1) return 'just now';
            if (minutes < 60) return minutes + ' min ago';
            if (minutes < 1440) return Math.round(minutes / 60) + ' h ago';
            return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
        };

        const render = data => {
            body.textContent = '';
            const total = Number(data.total) || 0;
            countBadge.hidden = total === 0;
            countBadge.textContent = total > 99 ? '99+' : String(total);
            toggle.setAttribute('aria-label', total ? 'Notifications, ' + total + ' need attention' : 'Notifications');
            readButton.hidden = !(Number(data.unread) > 0);
            if (Array.isArray(data.tasks) && data.tasks.length) {
                body.append(el('h3', 'am-bell-label', 'Needs your attention'));
                const list = el('ul', 'am-bell-list');
                data.tasks.forEach(task => {
                    const li = el('li');
                    const link = el('a', 'am-bell-task');
                    link.href = task.href;
                    link.append(el('b', '', String(task.count)), el('span', '', task.label));
                    li.append(link);
                    list.append(li);
                });
                body.append(list);
            }
            if (Array.isArray(data.items) && data.items.length) {
                body.append(el('h3', 'am-bell-label', 'Recent alerts'));
                const list = el('ul', 'am-bell-list');
                data.items.forEach(item => {
                    const li = el('li', 'am-bell-item' + (item.read ? '' : ' is-unread') + ' is-' + String(item.severity).replace(/[^a-z]/g, ''));
                    li.append(el('strong', '', item.title), el('p', '', item.message), el('small', '', timeText(item.createdAt)));
                    list.append(li);
                });
                body.append(list);
            }
            if (!body.childNodes.length) body.append(el('p', 'am-bell-empty', 'You are all caught up. Nothing needs your attention.'));
        };

        const load = async () => {
            if (loading) return;
            loading = true;
            try {
                const response = await fetch('/team/admin/api/notifications', { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
                if (!response.ok) throw new Error('bad status');
                render(await response.json());
            } catch {
                if (panel.hidden) return;
                body.textContent = '';
                body.append(el('p', 'am-bell-empty', 'Notifications could not be loaded. Try again in a moment.'));
            } finally {
                loading = false;
            }
        };

        const setOpen = open => {
            panel.hidden = !open;
            toggle.setAttribute('aria-expanded', String(open));
            if (open) load();
        };
        toggle.addEventListener('click', event => { event.stopPropagation(); setOpen(panel.hidden); });
        document.addEventListener('click', event => { if (!panel.hidden && !root.contains(event.target)) setOpen(false); });
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && !panel.hidden) { setOpen(false); toggle.focus(); }
        });
        readButton.addEventListener('click', async () => {
            readButton.disabled = true;
            try {
                await fetch('/team/admin/notifications', { method: 'POST', credentials: 'same-origin', headers: { 'X-Requested-With': 'fetch', Accept: 'application/json' } });
            } catch { /* the next load shows the real state */ }
            readButton.disabled = false;
            load();
        });
        // Any element with data-open-bell (the "New alerts" tile) opens the panel.
        $$('[data-open-bell]').forEach(node => node.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); setOpen(true); toggle.focus(); }));
        load();
        window.setInterval(() => { if (!document.hidden) load(); }, 60000);
    }

    /* ---------- Side panels ---------- */
    const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    let openDrawer = null;
    let lastTrigger = null;

    function fillDrawer(drawer, data) {
        if (!data) return;
        Object.entries(data).forEach(([key, value]) => {
            $$('[data-fill-text="' + key + '"]', drawer).forEach(node => { node.textContent = value == null ? '' : String(value); });
            $$('[name="' + key + '"]', drawer).forEach(field => {
                if (Array.isArray(value)) {
                    // A list (the departments a link is shared with): tick the boxes whose value is in it.
                    if (field.type === 'checkbox') field.checked = value.map(String).includes(field.value);
                    field.dispatchEvent(new Event('change', { bubbles: true }));
                    return;
                }
                if (field.type === 'checkbox') field.checked = value === true || value === 'true' || value === 1;
                else if (field.type === 'radio') field.checked = String(field.value) === String(value);
                else field.value = value == null ? '' : String(value);
                field.dispatchEvent(new Event('change', { bubbles: true }));
            });
            $$('[data-fill-show="' + key + '"]', drawer).forEach(node => { node.hidden = !(value === true || value === 'true'); });
            $$('[data-fill-hide="' + key + '"]', drawer).forEach(node => { node.hidden = value === true || value === 'true'; });
            // A link inside the panel that must point at the filled value (only https addresses are ever used).
            $$('[data-fill-href="' + key + '"]', drawer).forEach(node => {
                if (typeof value === 'string' && /^https:\/\//i.test(value)) node.setAttribute('href', value); else node.removeAttribute('href');
            });
            $$('[data-fill-copy="' + key + '"]', drawer).forEach(node => {
                if (typeof value === 'string' && /^https:\/\//i.test(value)) node.dataset.p3CopyUrl = value;
                else delete node.dataset.p3CopyUrl;
            });
            $$('[data-fill-src="' + key + '"]', drawer).forEach(node => {
                const safe = typeof value === 'string' && (/^https:\/\//i.test(value) || /^\/subject-images\/[A-Za-z0-9_.-]+$/.test(value));
                if (safe) { node.src = value; node.hidden = false; }
                else { node.removeAttribute('src'); node.hidden = true; }
            });
        });
        // A period menu shared by every student: name its options after this student's degree ("Trimester 3") and hide the ones the degree does not have.
        if (data.periodTermLabel) {
            const count = Number(data.periodCount) || 8;
            $$('select[data-period-select] option', drawer).forEach(option => {
                const match = /^(?:Period|.+?) (\d+)$/.exec(option.dataset.base || option.textContent);
                if (!match) return;
                option.dataset.base = option.dataset.base || option.textContent;
                const number = Number(match[1]);
                option.textContent = data.periodTermLabel + ' ' + number;
                option.hidden = number > count;
                option.disabled = number > count;
            });
        }
        drawer.dispatchEvent(new CustomEvent('drawer-filled'));
    }

    function closeDrawer() {
        if (!openDrawer) return;
        const drawer = openDrawer;
        openDrawer = null;
        drawer.classList.remove('is-open');
        const backdrop = $('[data-drawer-backdrop="' + drawer.id + '"]');
        if (backdrop) backdrop.classList.remove('is-open');
        document.body.classList.remove('am-drawer-lock');
        window.setTimeout(() => { if (openDrawer !== drawer) { drawer.hidden = true; if (backdrop) backdrop.hidden = true; } }, 220);
        if (lastTrigger && document.contains(lastTrigger)) lastTrigger.focus({ preventScroll: true });
    }

    function showDrawer(id, trigger) {
        const drawer = document.getElementById(id);
        if (!drawer) return;
        if (openDrawer && openDrawer !== drawer) closeDrawer();
        lastTrigger = trigger || null;
        if (trigger && trigger.dataset.fill) {
            try { fillDrawer(drawer, JSON.parse(trigger.dataset.fill)); } catch { /* a bad data attribute only leaves the fields as they were */ }
        }
        const backdrop = $('[data-drawer-backdrop="' + id + '"]');
        drawer.hidden = false;
        if (backdrop) backdrop.hidden = false;
        document.body.classList.add('am-drawer-lock');
        requestAnimationFrame(() => {
            drawer.classList.add('is-open');
            if (backdrop) backdrop.classList.add('is-open');
            const first = $('[data-autofocus]', drawer) || $('input:not([type="hidden"]):not([readonly]), select, textarea', drawer) || $('[data-drawer-close]', drawer);
            if (first) first.focus({ preventScroll: true });
        });
        openDrawer = drawer;
    }

    function initDrawers() {
        document.addEventListener('click', event => {
            const opener = event.target.closest('[data-drawer-open]');
            if (opener) { event.preventDefault(); showDrawer(opener.dataset.drawerOpen, opener); return; }
            if (event.target.closest('[data-drawer-close]') || event.target.matches('[data-drawer-backdrop]')) closeDrawer();
        });
        document.addEventListener('keydown', event => {
            if (!openDrawer) return;
            if (event.key === 'Escape') { event.preventDefault(); closeDrawer(); return; }
            if (event.key !== 'Tab') return;
            const items = $$(FOCUSABLE, openDrawer).filter(node => node.offsetParent !== null);
            if (!items.length) return;
            const first = items[0];
            const last = items[items.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        });
        // A page can open a panel straight away: /team/admin/links?edit=12 adds data-open-on-load to the trigger.
        const auto = $('[data-open-on-load]');
        if (auto) showDrawer(auto.dataset.drawerOpen, auto);
    }

    /* ---------- Bulk selection ---------- */
    function initBulk() {
        $$('[data-bulk]').forEach(root => {
            const rows = $$('[data-bulk-row]', root);
            const all = $('[data-bulk-all]', root);
            const bar = $('[data-bulk-bar]', root);
            const count = $('[data-bulk-count]', root);
            const matching = $('[data-bulk-matching]', root);
            const matchingInput = $('[data-bulk-matching-input]', root);
            const matchTotal = Number(root.dataset.bulkTotal) || rows.length;
            let useMatching = false;
            const selected = () => rows.filter(box => box.checked);
            const update = () => {
                const chosen = selected().length;
                const shown = useMatching ? matchTotal : chosen;
                if (bar) bar.classList.toggle('is-visible', shown > 0);
                if (count) count.textContent = shown + ' selected';
                if (all) { all.checked = chosen > 0 && chosen === rows.length; all.indeterminate = chosen > 0 && chosen < rows.length; }
                rows.forEach(box => box.closest('tr, li')?.classList.toggle('is-selected', box.checked));
                if (matching) matching.hidden = !(all && all.checked && matchTotal > rows.length) || useMatching;
                const undo = $('[data-bulk-undo-matching]', root);
                if (undo) undo.hidden = !useMatching;
                if (matchingInput) matchingInput.value = useMatching ? '1' : '';
                root.dispatchEvent(new CustomEvent('bulk-change', { detail: { count: shown } }));
            };
            rows.forEach(box => box.addEventListener('change', () => { useMatching = false; update(); }));
            if (all) all.addEventListener('change', () => { useMatching = false; rows.forEach(box => { box.checked = all.checked; }); update(); });
            if (matching) $('button', matching)?.addEventListener('click', () => { useMatching = true; update(); });
            $('[data-bulk-undo-matching]', root)?.addEventListener('click', () => { useMatching = false; update(); });
            $('[data-bulk-clear]', root)?.addEventListener('click', () => { useMatching = false; rows.forEach(box => { box.checked = false; }); update(); });
            // Before a bulk form is sent, copy the chosen rows into it (as `usernames`, or the field the form names in data-bulk-field).
            $$('[data-bulk-form]', root).forEach(form => form.addEventListener('submit', event => {
                $$('input[data-bulk-copy]', form).forEach(node => node.remove());
                if (!useMatching) {
                    const chosen = selected();
                    if (!chosen.length) { event.preventDefault(); return; }
                    chosen.forEach(box => {
                        const input = el('input');
                        input.type = 'hidden'; input.name = form.dataset.bulkField || 'usernames'; input.value = box.value; input.dataset.bulkCopy = '1';
                        form.append(input);
                    });
                }
            }));
            // Show only the bulk option the admin picked (move needs a department, semester needs a number).
            const picker = $('[data-bulk-kind]', root);
            if (picker) {
                const sync = () => $$('[data-bulk-extra]', root).forEach(node => { node.hidden = node.dataset.bulkExtra !== picker.value; });
                picker.addEventListener('change', sync);
                sync();
            }
            update();
        });
    }

    /* ---------- Search a long list, show it in pages ---------- */
    function initLists() {
        $$('[data-list]').forEach(list => {
            const items = $$('[data-list-item]', list);
            const input = $('[data-list-search]', list.closest('[data-list-scope]') || document);
            const filters = $$('[data-list-filter]', list.closest('[data-list-scope]') || document);
            const more = $('[data-list-more]', list.closest('[data-list-scope]') || document);
            const empty = $('[data-list-empty]', list.closest('[data-list-scope]') || document);
            const count = $('[data-list-count]', list.closest('[data-list-scope]') || document);
            const pageSize = Number(list.dataset.pageSize) || 30;
            let limit = pageSize;
            const apply = () => {
                const query = (input ? input.value : '').trim().toLowerCase();
                const rules = filters.map(select => [select.dataset.listFilter, select.value]).filter(([, value]) => value);
                let matches = 0;
                let shown = 0;
                items.forEach(item => {
                    const okText = !query || (item.dataset.search || item.textContent).toLowerCase().includes(query);
                    const okRules = rules.every(([key, value]) => (item.dataset[key] || '') === value);
                    const ok = okText && okRules;
                    if (ok) matches += 1;
                    const visible = ok && shown < limit;
                    if (visible) shown += 1;
                    item.hidden = !visible;
                    item.dataset.match = ok ? '1' : '0';
                });
                if (empty) empty.hidden = matches > 0;
                if (count) count.textContent = matches === items.length ? String(items.length) : matches + ' of ' + items.length;
                list.dispatchEvent(new CustomEvent('list-filtered', { bubbles: true }));
                if (more) { more.hidden = matches <= shown; const button = $('button', more); if (button) button.textContent = 'Show more (' + (matches - shown) + ' left)'; }
            };
            if (input) input.addEventListener('input', () => { limit = pageSize; apply(); });
            filters.forEach(select => select.addEventListener('change', () => { limit = pageSize; apply(); }));
            if (more) $('button', more)?.addEventListener('click', () => { limit += pageSize; apply(); });
            apply();
        });
    }

    /* ---------- Tick rows of a list, then show / hide / delete them together ---------- */
    // "Select all" picks every row that matches the search and filters (also those behind "Show more"); a row that a new search
    // or filter hides is un-ticked, so a bulk change never touches something the admin cannot see.
    function initPick() {
        $$('[data-pick]').forEach(root => {
            const rows = $$('[data-pick-row]', root);
            const all = $('[data-pick-all]', root);
            const bar = $('[data-pick-bar]', root);
            const count = $('[data-pick-count]', root);
            const total = $('[data-pick-total]', root);
            const matches = box => { const item = box.closest('[data-list-item]'); return !item || item.dataset.match !== '0'; };
            const chosen = () => rows.filter(box => box.checked && matches(box));
            const update = () => {
                rows.forEach(box => { if (box.checked && !matches(box)) box.checked = false; });
                const picked = chosen().length;
                const available = rows.filter(matches).length;
                if (total) total.textContent = String(available);
                if (count) count.textContent = picked + ' of ' + available + ' selected';
                if (bar) bar.classList.toggle('is-visible', picked > 0);
                if (all) { all.checked = picked > 0 && picked === available; all.indeterminate = picked > 0 && picked < available; }
                rows.forEach(box => box.closest('[data-list-item]')?.classList.toggle('is-selected', box.checked));
            };
            rows.forEach(box => box.addEventListener('change', update));
            if (all) all.addEventListener('change', () => { rows.filter(matches).forEach(box => { box.checked = all.checked; }); update(); });
            $('[data-pick-clear]', root)?.addEventListener('click', () => { rows.forEach(box => { box.checked = false; }); update(); });
            root.addEventListener('list-filtered', update);
            $$('[data-pick-form]', root).forEach(form => {
                form.addEventListener('submit', event => {
                    const picked = chosen();
                    if (!picked.length) { event.preventDefault(); return; }
                    $('input[name="ids"]', form).value = picked.map(box => box.value).join(',');
                    $$('input[data-pick-confirm]', form).forEach(node => node.remove());
                    const op = event.submitter && event.submitter.value;
                    const noun = form.dataset.noun || 'items';
                    if (op === 'delete') {
                        // The browser question below is the confirmation; the server also needs to see that it was given.
                        const yes = el('input'); yes.type = 'hidden'; yes.name = 'confirmDelete'; yes.value = 'yes'; yes.dataset.pickConfirm = '1';
                        form.append(yes);
                    }
                    if (event.submitter) event.submitter.dataset.confirm = op === 'delete'
                        ? 'Permanently delete ' + picked.length + ' of the ' + noun + '? Items that are in use are kept. This cannot be undone.'
                        : (op === 'hide' ? 'Hide ' : 'Show ') + picked.length + ' of the ' + noun + (op === 'hide' ? ' from students? Nothing is deleted.' : ' to students?');
                });
            });
            update();
        });
    }

    /* ---------- Audience picker (who can see a link) ---------- */
    function initPickers() {
        $$('[data-picker]').forEach(form => {
            const radios = $$('input[name="visibilityMode"]', form);
            const panels = $$('[data-picker-panel]', form);
            const mode = () => (radios.find(radio => radio.checked) || { value: 'public' }).value;
            const activePanel = () => panels.find(panel => panel.dataset.pickerPanel === mode()) || null;
            const summarize = () => {
                panels.forEach(panel => {
                    const summary = $('[data-picker-summary]', panel);
                    if (!summary) return;
                    const count = $$('input[type="checkbox"]:checked', panel).length;
                    summary.textContent = count ? count + ' selected' : 'Nothing ticked yet. Tick at least one, or choose Everyone.';
                    summary.classList.remove('is-error');
                });
            };
            const sync = () => {
                const current = mode();
                panels.forEach(panel => {
                    panel.hidden = panel.dataset.pickerPanel !== current;
                    // A list with every group closed looks empty: open the first group so there is something to tick.
                    const first = $('[data-picker-group]:not([hidden])', panel);
                    if (!panel.hidden && first && !$('[data-picker-group][open]', panel)) first.open = true;
                });
                $$('[data-picker-hint]', form).forEach(node => { node.hidden = node.dataset.pickerHint !== current; });
                summarize();
            };
            const openTicked = () => {
                $$('[data-picker-group]', form).forEach(group => { group.open = Boolean($('input:checked', group)); });
            };
            const filter = panel => {
                const search = $('[data-picker-search]', panel);
                const query = search ? search.value.trim().toLowerCase() : '';
                $$('[data-picker-group]', panel).forEach(group => {
                    let shown = 0;
                    $$('[data-picker-item]', group).forEach(item => {
                        const ok = !query || (item.dataset.text || '').includes(query);
                        item.hidden = !ok;
                        if (ok) shown += 1;
                    });
                    group.hidden = shown === 0;
                    if (query) group.open = shown > 0;
                });
            };
            form.addEventListener('change', sync);
            form.addEventListener('input', event => { if (event.target.matches('[data-picker-search]')) filter(event.target.closest('[data-picker-panel]')); });
            form.addEventListener('click', event => {
                const all = event.target.closest('[data-picker-all]');
                if (!all) return;
                const boxes = $$('input[type="checkbox"]', all.closest('[data-picker-group]')).filter(box => !box.closest('[hidden]'));
                const everyTicked = boxes.every(box => box.checked);
                boxes.forEach(box => { box.checked = !everyTicked; });
                sync();
            });
            form.addEventListener('submit', event => {
                const panel = activePanel();
                if (!panel || $$('input[type="checkbox"]:checked', panel).length) return;
                event.preventDefault();
                const summary = $('[data-picker-summary]', panel);
                if (summary) { summary.textContent = 'Tick at least one, or choose Everyone.'; summary.classList.add('is-error'); }
            });
            const holder = form.closest('.am-drawer');
            if (holder) holder.addEventListener('drawer-filled', () => {
                panels.forEach(panel => { const search = $('[data-picker-search]', panel); if (search) search.value = ''; filter(panel); });
                sync();
                openTicked();
            });
            sync();
        });
    }

    /* ---------- Confirm prompts ---------- */
    function initConfirm() {
        document.addEventListener('submit', event => {
            const form = event.target;
            if (!(form instanceof HTMLFormElement)) return;
            const submitter = event.submitter;
            const text = (submitter && submitter.dataset && submitter.dataset.confirm) || form.dataset.confirm;
            if (text && !window.confirm(text)) event.preventDefault();
        });
    }

    /* ---------- Show / hide a section by a select ---------- */
    function initToggles() {
        $$('[data-toggle-by]').forEach(select => {
            const scope = select.closest('form, [data-toggle-scope]') || document;
            const sync = () => $$('[data-toggle-when]', scope).forEach(node => {
                const wanted = node.dataset.toggleWhen.split(',');
                node.hidden = !wanted.includes(select.value);
            });
            select.addEventListener('change', sync);
            sync();
        });
    }

    // After a change made to one department the list opens on that row, so the admin sees what just happened.
    function focusRow() {
        const row = $('[data-focus="1"]');
        if (!row) return;
        row.hidden = false;
        row.classList.add('is-focus');
        row.scrollIntoView({ block: 'center' });
    }

    function initPageFinder() {
        const box = $('.admin-find');
        if (!box) return;
        const field = $('input', box);
        const status = $('p', box);
        const groups = $$('.admin-sidebar-nav [data-nav-group]');
        const pages = groups.flatMap(group => $$('a', group).map(link => ({
            link, text: [$('.admin-nav-label', group)?.textContent, $('span', link)?.textContent,
                link.pathname.split('/').pop().replaceAll('-', ' ')].join(' ').toLowerCase()
        })));
        const filter = () => {
            const terms = field.value.toLowerCase().trim().split(/\s+/);
            let count = 0;
            for (const page of pages) {
                page.link.hidden = !terms.every(term => page.text.includes(term));
                if (!page.link.hidden) count++;
            }
            for (const group of groups) group.hidden = !group.querySelector('a:not([hidden])');
            status.hidden = !field.value.trim();
            status.textContent = count ? count + (count === 1 ? ' page' : ' pages') : 'No pages found. Try another word.';
        };
        field.addEventListener('input', filter);
        field.addEventListener('keydown', event => {
            if (event.isComposing) return;
            if (event.key === 'Escape' && field.value) {
                event.preventDefault();
                field.value = '';
                filter();
            } else if (event.key === 'Enter') {
                event.preventDefault();
                pages.find(page => !page.link.hidden)?.link.focus();
            }
        });
        box.hidden = false;
        filter();
    }

    const start = () => { initPageFinder(); initBell(); initDrawers(); initBulk(); initLists(); initPick(); focusRow(); initPickers(); initConfirm(); initToggles(); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
