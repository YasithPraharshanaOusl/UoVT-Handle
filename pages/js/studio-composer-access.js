import { $, esc, I, config, btn, ib, field, input, select, modal, dialog } from './studio-composer-ui.js';

const byKey = new Map(config.nodes.map((n) => [n.key, n]));
const level = { u: 'University', f: 'Faculty', d: 'Department', c: 'Degree' };
const chain = (key) => {
    const nodes = [];
    while (byKey.has(key)) {
        const node = byKey.get(key);
        nodes.unshift(node);
        key = node.parent;
    }
    return nodes;
};
const path = (key) =>
    chain(key)
        .map((n) => n.name)
        .join(' / ');
const unit = (key) => chain(key)[0]?.name || 'Unavailable';
const initials = (name) =>
    /^(?:the )?open university of sri lanka$/i.test(name)
        ? 'OUSL'
        : /^(?:the )?university of vocational technology$/i.test(name)
          ? 'UoVT'
          : name === 'University of Sri Jayewardenepura'
            ? 'USJ'
            : !name.trim().includes(' ')
              ? name
              : name
                    .split(/\s+/)
                    .filter((w) => !['of', 'the', 'and'].includes(w.toLowerCase()))
                    .map((w) => (/^\d+$/.test(w) ? w : w[0]))
                    .join('')
                    .slice(0, 8)
                    .toUpperCase();
const campus = (key) => initials(unit(key));
for (const node of config.nodes)
    node.search = [campus(node.key), path(node.key), level[node.key[0]]].join(' ').toLowerCase();
const periodLabel = (n, node) =>
    n === 'pre' ? 'Pre-academic' : n === 'common' ? 'Common' : (node?.term || 'Semester') + ' ' + n;
const periods = (node) => [
    ['common', 'Common'],
    ['pre', 'Pre-academic'],
    ...Array.from({ length: node?.count || 24 }, (_, i) => [i + 1, periodLabel(i + 1, node)])
];
const parse = (v) => (['pre', 'common'].includes(v) ? v : Number(v));
const canMap = (n, period) => config.placements && ['c', 'd'].includes(n?.key[0]) && typeof period === 'number';
const teacher = (r) => config.lecturers?.find((l) => l.id === r.assignmentId)?.name;
const caption = (r) => [r.subject, r.moduleCode, teacher(r), r.curriculum].filter(Boolean).join(' · ');
const modes = [
    ['selected', 'Selected groups'],
    ['all', 'All registered students'],
    ['admin', 'Admin only']
];
const modeText = (m) => modes.find(([v]) => v === m)?.[1];

export function accessControls(data, changed) {
    let pending,
        mode,
        common,
        query = '',
        offset = 0,
        page = 0;
    const list = () => data.rows;
    const active = () => new Set(pending.map((r) => r.key));
    function context(index) {
        const r = list()[index] || list()[0];
        return r
            ? [campus(r.key), periodLabel(r.period, byKey.get(r.key)).replace('Semester ', 'Sem '), teacher(r)]
                  .filter(Boolean)
                  .join(' · ')
            : data.mode === 'selected'
              ? 'Select academic access'
              : modeText(data.mode) + ' · ' + periodLabel(data.period);
    }
    function choices(index) {
        if (!list().length) return '';
        const labels = list().map((r) => [campus(r.key), periodLabel(r.period, byKey.get(r.key))].join(' · '));
        return `<div class="contextPick"><label for="previewCampus">Preview as</label>${select(
            'previewCampus',
            list().map((r, i) => [
                i,
                labels[i] + (labels.indexOf(labels[i]) !== labels.lastIndexOf(labels[i]) ? ' · ' + path(r.key) : '')
            ]),
            index,
            'Preview as'
        )}</div>`;
    }
    function summary() {
        if (!list().length) return `<p>${esc(context(0))}</p>`;
        return list()
            .map(
                (r) => `<div class="confirmRow"><strong>${esc(periodLabel(r.period, byKey.get(r.key)))}</strong>
            <div>${esc(path(r.key))}</div><small>${esc(caption(r))}</small></div>`
            )
            .join('');
    }
    function render() {
        const n = list().length;
        page = Math.min(page, Math.max(0, Math.ceil(n / 4) - 1));
        $('#draftAccess').innerHTML =
            `<div class="spread"><h2>${I('cap', 22)}Academic access ${n ? `<span class="tag plain">${n}</span>` : ''}</h2>
        ${btn('plus', 'Manage access', 'manage', 'manageScope')}</div>
        ${
            n
                ? `<div class="destinationList">${list()
                      .slice(page * 4, page * 4 + 4)
                      .map((r, k) => {
                          const node = byKey.get(r.key),
                              i = k + 4 * page;
                          return `<div class="destination"><div class="schoolIcon unit${(Number(chain(r.key)[0].key.slice(2)) - 1) % 4}">${I('building', 20)}</div>
            <div class="destName"><strong title="${esc(path(r.key))}">${esc(campus(r.key))} · ${esc(node.name)}</strong>
            <small>${esc([r.subject, teacher(r)].filter(Boolean).join(' · ') || level[r.key[0]] + ' · ' + unit(r.key))}</small></div>
            <span class="semPill">${esc(periodLabel(r.period, node).replace('Semester ', 'Sem '))}</span>
            ${ib('edit', 'Edit placement ' + (i + 1), 'edit|' + i)}${ib('x', 'Remove placement ' + (i + 1), 'remove|' + i, 'dropPlace')}</div>`;
                      })
                      .join('')}</div>`
                : `<p class="noGrants">${data.mode === 'selected' ? 'Select a university, faculty, department or degree. Set separate semesters and lecturers for each campus.' : esc(context(0))}</p>`
        }
        ${n > 4 ? pager(page, n, 4, 'grantPage') : ''}`;
    }
    function pager(number, total, size, act) {
        const pages = Math.ceil(total / size);
        return `<div class="spread pagination"><small>Page ${number + 1} of ${pages}</small><div class="row">${number ? btn('', 'Previous', act + '|' + (number - 1)) : ''}${number + 1 < pages ? btn('', 'Next', act + '|' + (number + 1)) : ''}</div></div>`;
    }
    const roots = [],
        children = new Map(),
        ancestors = new Map();
    for (const n of config.nodes) {
        if (!n.parent) roots.push(n);
        else {
            if (!children.has(n.parent)) children.set(n.parent, []);
            children.get(n.parent).push(n);
        }
        ancestors.set(
            n.key,
            chain(n.key).map((item) => item.key)
        );
    }
    const campusKey = (r) => ancestors.get(r.key)[0];
    const count = (n, word) => n + ' ' + word + (n === 1 ? '' : word === 'campus' ? 'es' : 's');
    let tab, filter, batch, expanded, collapsed, focusRow, stepPage;
    // Edit a working copy. Cancel, Escape and closing the drawer leave the form untouched.
    function open(index) {
        pending = data.rows.map((r) => ({ ...r }));
        batch = data.batch;
        common = data.period;
        mode = data.mode;
        query = filter = '';
        offset = stepPage = 0;
        expanded = new Set();
        collapsed = new Set();
        focusRow = index === undefined ? null : pending[index];
        if (focusRow) stepPage = Math.floor(Number(index) / 8);
        show(focusRow ? 'placements' : 'choose');
    }
    function show(next) {
        tab = next;
        const reviewing = tab === 'review';
        modal(
            'Academic access',
            `<div class="scopeTitle">${I('cap')}<strong>${esc(data.title || 'New resource')}</strong></div>
            ${
                reviewing
                    ? ''
                    : `<div class="spread wrap" id="scopeTabs"><div class="switch">
            ${btn('org', 'Choose degrees', 'choose')}${btn('calendar', 'Placements', 'placements')}</div>
            ${btn('', 'Clear selection', 'clear', 'link')}</div>`
            }
            <div id="scopeContent" class="stack"></div>`,
            '<span></span>'
        );
        dialog.className = 'accessPanel';
        if (!reviewing) {
            for (const b of dialog.querySelectorAll('.switch button'))
                b.setAttribute('aria-pressed', String(b.dataset.do === tab));
        }
        if (tab === 'choose') browse();
        if (tab === 'placements') plan();
        if (reviewing) reviewChanges();
        footer();
    }
    function footer() {
        const keys = active(),
            campuses = new Set(pending.map(campusKey));
        const selected = mode === 'selected';
        const kinds = [...keys].every((k) => k[0] === 'c') ? 'degree' : 'group';
        const next =
            tab === 'choose'
                ? btn('calendar', 'Set placements', 'placements', 'primary')
                : tab === 'placements'
                  ? btn('check', 'Review changes', 'reviewAccess', 'primary')
                  : btn('check', 'Apply access', 'applyAccess', 'primary');
        $('.accessPanel .dfoot').innerHTML =
            `<div class="grow" role="status"><strong>${selected ? count(keys.size, kinds) : modeText(mode)}</strong>
            <small>${selected ? count(campuses.size, 'campus') : esc(periodLabel(common))}</small></div>` +
            (tab === 'choose'
                ? btn('', 'Cancel', 'close', 'ghost')
                : btn('', 'Back', tab === 'placements' ? 'choose' : 'placements', 'ghost')) +
            next;
        $('.accessPanel .dfoot .primary').disabled = selected && !pending.length;
        if ($('#scopeTabs .link')) $('#scopeTabs .link').hidden = selected && !pending.length;
    }
    function warn(s) {
        $('#problem').textContent = s;
        if (s) $('#problem').scrollIntoView({ block: 'nearest' });
    }
    function browse() {
        $('#scopeContent').innerHTML =
            `<div class="search">${I('search', 17)}${input('findAccess', 'Find a university, faculty, department or degree', query, 140, 'search')}</div>
            <div id="tree"></div>`;
        $('#findAccess').setAttribute('aria-label', 'Find a university, faculty, department or degree');
        $('#findAccess').oninput = (e) => {
            query = e.target.value;
            offset = 0;
            collapsed.clear();
            tree();
        };
        tree();
    }
    // Count degrees bottom-up. Never infer a whole university grant from equal display names.
    function tree() {
        const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
        const visible = new Set(),
            covered = active(),
            totals = new Map(),
            checked = new Map();
        const partial = new Set();
        for (const key of covered) for (const k of ancestors.get(key)) if (key !== k) partial.add(k);
        for (const node of config.nodes) {
            if (!terms.every((t) => node.search.includes(t))) continue;
            const branch = ancestors.get(node.key);
            const chosen = branch.some((k) => covered.has(k));
            for (const k of branch) {
                visible.add(k);
                if (node.key[0] !== 'c') continue;
                totals.set(k, (totals.get(k) || 0) + 1);
                if (chosen) checked.set(k, (checked.get(k) || 0) + 1);
            }
        }
        const universities = roots.filter((n) => visible.has(n.key));
        const total = universities.reduce((sum, n) => sum + (totals.get(n.key) || 0), 0);
        const line = (node) => {
            const key = node.key;
            const isParent = children.get(key)?.some((n) => visible.has(n.key));
            const open = isParent && (terms.length ? !collapsed.has(key) : expanded.has(key));
            const inherited = ancestors.get(key).some((k) => k !== key && covered.has(k));
            const title = node.parent || campus(key) === node.name ? node.name : campus(key) + ' · ' + node.name;
            const max = totals.get(key) || 0,
                value = checked.get(key) || 0;
            const hiddenChildren = terms.length && children.has(key) && !terms.every((t) => node.search.includes(t));
            const disabled = inherited || (hiddenChildren && !covered.has(key));
            const text = inherited
                ? 'Included by parent'
                : hiddenChildren
                  ? 'Select matching groups below'
                  : covered.has(key) && isParent
                    ? 'Whole ' + level[key[0]].toLowerCase() + ' · includes future students'
                    : level[key[0]];
            return `<div class="treeRow depth${ancestors.get(key).length}">
                ${isParent ? `<button type="button" data-do="toggleNode|${key}" class="icon" aria-expanded="${Boolean(open)}" aria-label="${open ? 'Collapse' : 'Expand'} ${esc(node.name)}">${I('right', 16)}</button>` : '<span class="treeSpace"></span>'}
                <label><input type="checkbox" value="${key}" ${inherited || covered.has(key) ? 'checked' : ''} ${disabled ? 'disabled' : ''}
                    aria-label="${esc((isParent ? 'Whole group · ' : '') + path(key))}">
                <span><strong>${esc(title)}</strong><small>${text}</small></span></label>
                ${max ? `<span class="tag ${value ? 'mint' : 'plain'}">${value} / ${max}</span>` : ''}</div>
                ${
                    open
                        ? children
                              .get(key)
                              .filter((n) => visible.has(n.key))
                              .map(line)
                              .join('')
                        : ''
                }`;
        };
        $('#tree').innerHTML =
            `<div class="spread treeCount"><small>${count(universities.length, 'campus')} · ${count(total, 'degree')}</small>
            ${select('scopeMode', modes, mode, 'Access mode')}</div>` +
            (mode !== 'selected'
                ? `<p>${mode === 'all' ? 'All registered students will have access when visible.' : 'Only administrators will have access.'}</p>`
                : universities
                      .slice(offset * 12, offset * 12 + 12)
                      .map(line)
                      .join('') || '<p>No academic groups found.</p>') +
            (mode === 'selected' && universities.length > 12 ? pager(offset, universities.length, 12, 'page') : '');
        $('#scopeMode').onchange = (e) => {
            mode = e.target.value;
            tree();
            footer();
        };
        for (const box of $('#tree').querySelectorAll('input')) box.indeterminate = partial.has(box.value);
        $('#tree').onchange = (e) => {
            const key = e.target.value;
            if (!byKey.has(key)) return;
            if (e.target.checked) {
                const keep = pending.filter((r) => !ancestors.get(r.key).includes(key));
                if (keep.length >= 100) {
                    e.target.checked = false;
                    return warn('Choose up to 100 placements.');
                }
                if (
                    keep.length !== pending.length &&
                    !confirm(
                        'Replace the individual placements with access for this whole group, including future students?'
                    )
                ) {
                    tree();
                    return;
                }
                const previous = data.rows.filter((r) => r.key === key);
                pending = keep.concat(
                    previous.length && keep.length + previous.length <= 100
                        ? previous.map((r) => ({ ...r }))
                        : [{ key, period: common }]
                );
            } else pending = pending.filter((r) => r.key !== key);
            warn('');
            tree();
            footer();
            $('#tree input[value="' + key + '"]')?.focus({ preventScroll: true });
        };
    }
    const fieldName = (i, name) => 'placement-' + i + '-' + name;
    const eligible = (r) => canMap(byKey.get(r.key), r.period);
    function fields(r, i) {
        const n = byKey.get(r.key),
            id = (name) => fieldName(i, name);
        const dept = Number((n.key[0] === 'd' ? n.key : n.parent).slice(2));
        const teachers = (config.lecturers || []).filter(
            (t) => t.department === dept && (!t.course || 'c:' + t.course === n.key)
        );
        const mapped = eligible(r);
        const max = maxPeriod(n);
        const choices = periods(n)
            .filter(([v]) => typeof v !== 'number' || v <= max)
            .map(([v, label]) => [v, typeof v === 'number' ? v : label]);
        if (!choices.some(([v]) => v === r.period)) choices.unshift([r.period, 'Choose a valid period']);
        return `<section class="placement" data-index="${i}">
            <div class="placeTitle spread"><div><div class="row"><span class="tag gold">${esc(campus(n.key))}</span>
            <small>${n.key[0] === 'c' ? 'D' + n.key.slice(2) : 'Whole ' + level[n.key[0]].toLowerCase()}</small></div>
            <h3>${esc(n.name)}</h3><small>${esc(n.parent ? campus(n.key) + ' · ' + path(n.parent) : level[n.key[0]])}</small></div>
            ${ib('x', 'Remove placement ' + (i + 1), 'drop|' + i)}</div>
            <div class="two allocation">
            ${field(n.term || 'Semester', select(id('period'), choices, r.period, n.term || 'Semester'))}
            ${mapped ? field('Subject', input(id('subject'), data.title || 'Use resource title', r.subject, 200)) : ''}
            ${mapped && config.lecturers ? field('Curriculum', input(id('curriculum'), 'All curricula', r.curriculum, 80)) : ''}
            ${field('Batch', input(id('batch'), 'All batches', batch, 20))}
            ${mapped && config.lecturers ? field('Lecturer', select(id('assignmentId'), [['', 'Unassigned'], ...teachers.map((t) => [t.id, t.name + ' · #' + t.id])], r.assignmentId || '', 'Lecturer')) : ''}
            ${mapped ? field('Module code', input(id('moduleCode'), 'Optional', r.moduleCode, 40)) : ''}
            </div>
            ${mapped ? btn('plus', 'Add placement', 'repeat|' + i, 'link repeatLine') : '<small class="repeatLine">This group uses the shared study period.</small>'}
        </section>`;
    }
    const filtered = () => pending.filter((r) => !filter || campusKey(r) === filter);
    function plan() {
        const main = $('#scopeContent');
        if (mode !== 'selected') {
            main.innerHTML = `<p>${modeText(mode)}</p>${field('Study period', select('defaultPeriod', periods(), common, 'Study period'))}${field('Batch', input('globalBatch', 'All batches', batch, 20))}`;
            $('#defaultPeriod').onchange = (e) => {
                common = parse(e.target.value);
                footer();
            };
            $('#globalBatch').oninput = (e) => (batch = e.target.value);
            return;
        }
        if (!pending.length) {
            main.innerHTML = '<p>Choose a group to set its placements.</p>';
            return;
        }
        const campuses = [...new Set(pending.map(campusKey))];
        if (!campuses.includes(filter)) filter = '';
        const shown = filtered();
        stepPage = Math.min(stepPage, Math.ceil(shown.length / 8) - 1);
        const mapped = shown.filter(eligible);
        main.innerHTML =
            select(
                'planCampus',
                [['', 'All selected campuses'], ...campuses.map((key) => [key, unit(key)])],
                filter,
                'Filter placements'
            ) +
            (mapped.length > 1
                ? `<details class="mass"><summary>Set shared fields for ${mapped.length} placements</summary><div class="stack">
            ${select('sharedPeriod', [['', 'Keep current semesters'], ...periods().slice(2)], '', 'Shared semester')}
            ${field('Subject', input('sharedSubject', 'Keep existing subjects', '', 200))}
            ${config.lecturers ? field('Curriculum', input('sharedCurriculum', 'Keep existing curricula', '', 80)) : ''}
            ${btn('check', 'Apply shared fields', 'applyShared')}</div></details>`
                : '') +
            `<small>Batch applies to the whole resource. ${mapped.length ? 'Add a placement for another semester.' : 'Broad groups share one study period.'}</small>
            <div id="placeList" class="stack">${shown
                .slice(stepPage * 8, stepPage * 8 + 8)
                .map((r) => fields(r, pending.indexOf(r)))
                .join('')}</div>` +
            (shown.length > 8 ? pager(stepPage, shown.length, 8, 'stepPage') : '');
        $('#planCampus').onchange = (e) => {
            filter = e.target.value;
            stepPage = 0;
            plan();
        };
        $('#placeList').oninput = (event) => {
            const el = event.target,
                i = Number(el.closest('.placement').dataset.index);
            const r = pending[i],
                name = el.id.split('-').pop();
            if (name === 'batch') {
                batch = el.value;
                for (const other of document.querySelectorAll('#placeList input[id$="-batch"]'))
                    if (other !== el) other.value = batch;
            } else if (name === 'period') {
                r.period = parse(el.value);
                if (!eligible(r)) {
                    common = r.period;
                    for (const other of pending) if (!eligible(other)) other.period = common;
                }
                plan();
                document.getElementById(el.id).focus({ preventScroll: true });
            } else if (name === 'assignmentId') r.assignmentId = Number(el.value) || null;
            else r[name] = el.value;
            warn('');
        };
        if (focusRow) {
            const index = pending.indexOf(focusRow);
            focusRow = null;
            document.getElementById(fieldName(index, 'period'))?.scrollIntoView({ block: 'center' });
        }
    }
    function repeat(i) {
        const r = pending[i],
            n = byKey.get(r.key);
        const period = Array.from({ length: n.count || 16 }, (_, j) => j + 1).find(
            (p) => !pending.some((s) => s.key === r.key && s.period === p)
        );
        if (!period || pending.length === 100) return warn('No additional semesters are available for this selection.');
        focusRow = { ...r, period };
        pending.splice(Number(i) + 1, 0, focusRow);
        stepPage = Math.floor(filtered().indexOf(focusRow) / 8);
        plan();
        footer();
    }
    const maxPeriod = (n) => (config.placements && n.key[0] === 'd' ? 16 : n.count || 24);
    function applyShared() {
        const semester = Number($('#sharedPeriod').value),
            subject = $('#sharedSubject').value.trim(),
            curriculum = $('#sharedCurriculum')?.value.trim();
        const mapped = filtered().filter(eligible);
        if (semester && mapped.some((r) => semester > maxPeriod(byKey.get(r.key))))
            return warn('This semester is outside a selected degree plan.');
        if (semester && mapped.length !== new Set(mapped.map((r) => r.key)).size)
            return warn('Use separate semesters for repeated placements.');
        for (const r of mapped) {
            if (semester) r.period = semester;
            if (subject) r.subject = subject;
            if (curriculum) r.curriculum = curriculum;
        }
        warn('');
        plan();
    }
    function reviewAccess() {
        if (mode === 'selected') {
            if (!pending.length) return warn('Select at least one group.');
            const seen = new Set();
            for (const r of pending) {
                const node = byKey.get(r.key);
                if (r.period > maxPeriod(node)) return warn('Choose a shorter period for ' + path(r.key) + '.');
                const key = r.key + '|' + r.period;
                if (seen.has(key) || (!eligible(r) && pending.some((s) => s !== r && s.key === r.key)))
                    return warn('Choose distinct semesters for ' + node.name + '.');
                seen.add(key);
            }
            const broad = pending.filter((r) => !eligible(r));
            if (new Set(broad.map((r) => r.period)).size > 1) return warn('Use a shared period for broad access groups.');
        }
        show('review');
    }
    function reviewChanges() {
        $('#scopeContent').innerHTML =
            `<h3>Review changes</h3>${batch ? '<small>Batch · ' + esc(batch) + '</small>' : ''}` +
            (mode !== 'selected'
                ? `<p>${modeText(mode)} · ${esc(periodLabel(common))}</p>`
                : pending
                      .map(
                          (r) => `<div class="confirmRow">
            <strong>${esc(path(r.key))}</strong><small>${esc(periodLabel(r.period, byKey.get(r.key)))}
            ${eligible(r) ? esc(' · ' + (caption(r) || data.title)) : ' · Whole ' + level[r.key[0]].toLowerCase()}</small></div>`
                      )
                      .join(''));
    }
    function applyAccess() {
        const rows = mode === 'selected' ? pending.map((r) => (eligible(r) ? r : { key: r.key, period: r.period })) : [];
        Object.assign(data, { mode, rows, period: common, batch });
        if (mode === 'admin') data.hidden = true;
        $('#batch').value = batch;
        page = 0;
        dialog.close();
        render();
        changed(0);
        $('.manageScope').focus({ preventScroll: true });
    }
    return {
        context,
        summary,
        render,
        choices,
        subtitle: (i) => list()[i]?.moduleCode,
        actions: {
            manage: () => open(),
            edit: open,
            choose: () => show('choose'),
            placements: () => show('placements'),
            reviewAccess,
            applyAccess,
            applyShared,
            repeat,
            remove(i) {
                data.rows.splice(Number(i), 1);
                render();
                changed(0);
                $('.manageScope').focus({ preventScroll: true });
            },
            drop(i) {
                pending.splice(Number(i), 1);
                plan();
                footer();
            },
            toggleNode(key) {
                const set = query.trim() ? collapsed : expanded;
                if (!set.delete(key)) set.add(key);
                tree();
                $('#tree button[data-do="toggleNode|' + key + '"]')?.focus({ preventScroll: true });
            },
            grantPage(i) {
                page = Number(i);
                render();
            },
            page(i) {
                offset = Number(i);
                tree();
                $('.dbody').scrollTop = 0;
            },
            stepPage(i) {
                stepPage = Number(i);
                plan();
                $('.dbody').scrollTop = 0;
            },
            clear() {
                pending = [];
                mode = 'selected';
                stepPage = 0;
                show('choose');
            }
        }
    };
}
