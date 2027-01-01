import { bindAcademicTree } from './academic-tree.js';
import { readPlacementCsv } from './placement-csv.js';
// Resource Studio > Access: filter the degree lists, add and remove place rows, warn about unsaved changes.
const places = document.querySelector('[data-places]');
const dirty = new Set();
const full = new WeakMap();

const warn = event => { event.preventDefault(); event.returnValue = ''; };
const changed = form => {
    if (!form) return;
    dirty.add(form);
    window.addEventListener('beforeunload', warn);
};

// Options are rebuilt, because some phone browsers ignore hidden options.
function filter(box) {
    const select = box.closest('fieldset, form').querySelector('select[name="target"]');
    if (!full.has(select)) full.set(select, [...select.children].map(node => node.cloneNode(true)));
    const words = box.value.toLowerCase().split(/\s+/).filter(Boolean);
    const chosen = select.value;
    select.replaceChildren(...full.get(select).flatMap(node => {
        if (node.tagName !== 'OPTGROUP') return [node.cloneNode(true)];
        const group = node.cloneNode(false);
        group.append(...[...node.children].filter(option => option.value === chosen
            || words.every(word => `${node.label} ${option.textContent}`.toLowerCase().includes(word))).map(option => option.cloneNode(true)));
        return group.children.length ? [group] : [];
    }));
    select.value = chosen;
}

document.addEventListener('input', event => {
    if (event.target.matches('[data-filter]')) filter(event.target);
    else changed(event.target.closest('[data-guard], [data-resource-studio-workspace]'));
});
// Enter in a filter box must not save the form.
document.addEventListener('keydown', event => { if (event.key === 'Enter' && event.target.matches('[data-filter]')) event.preventDefault(); });
// Saving one form still warns if the other has unsaved changes.
document.addEventListener('submit', event => {
    if (event.defaultPrevented) return;
    dirty.delete(event.target);
    if (!dirty.size) window.removeEventListener('beforeunload', warn);
});

if (places) setupPlacements();

function setupPlacements() {
    const form = places.closest('form');
    const inlineRoot = places.closest('[data-resource-studio-placement]');
    const panel = (inlineRoot?.closest('section') || form?.closest('section'))?.querySelector('.rs-place-panel');
    if (!form || !panel) return;
    const pick = selector => panel.querySelector(selector);
    const message = pick('[data-place-message]');
    const apply = pick('[data-place-apply]');
    const dept = pick('[data-departments]');
    const courses = pick('[data-course-scroll]');
    const review = inlineRoot?.querySelector('[data-review]') || form.querySelector('[data-review]');
    const template = form.querySelector('[data-place-template]');
    const staff = [...form.querySelector('[data-teachers]').content.querySelectorAll('option')];
    const targets = new Map([...document.querySelectorAll('#bulk option[value], [data-place-targets] option[value]')].filter(o => o.value && !o.disabled).map(o => [o.value, o]));
    const fields = () => [...places.querySelectorAll('fieldset')];
    const input = (row, key) => row.querySelector(`[name="${key}"]`);
    const chosen = () => [...courses.querySelectorAll('input:checked')];
    const original = fields().map(row => input(row, 'target').value);
    const inline = Boolean(inlineRoot || form.hasAttribute('data-placement-inline'));
    const workspaceInline = Boolean(inlineRoot);
    const resourceForm = inline ? document.querySelector('#resourceForm') : null;
    const placementPayload = () => fields().map(row => {
        const value = key => input(row, key)?.value.trim() || '';
        const [departmentId, degreeCourseId] = value('target').split(':');
        return { departmentId, degreeCourseId: degreeCourseId || null, studyYear: value('year'),
            semester: value('semester'), subjectTitle: value('subject'), moduleCode: value('code'),
            assignmentId: value('assignment'), curriculum: value('curriculum') };
    });
    let mode;
    let confirmed = false;
    let resumeResourceSave = false;
    function restoreResourceSave(message) {
        const save = resourceForm?.querySelector('[data-wizard-save]');
        if (save) {
            save.disabled = false;
            save.textContent = 'Save resource';
        }
        const summary = resourceForm?.querySelector('[data-resource-save-summary]');
        if (summary) summary.textContent = message;
    }

    panel.addEventListener('close', () => {
        if (!resumeResourceSave) return;
        resumeResourceSave = false;
        restoreResourceSave('Placement review canceled. Save again to review these changes.');
    });

    function refresh() {
        document.querySelector('[data-place-count]').textContent = fields().length + ' / 100 placements';
    }
    function prepare(row) {
        const target = input(row, 'target').value;
        const option = targets.get(target);
        const teacher = input(row, 'assignment');
        if (teacher) {
            const group = target.split(':')[0] + ':';
            for (const a of staff) if ((a.dataset.place === group || a.dataset.place === target) && a.value !== teacher.value)
                teacher.append(a.cloneNode(true));
        }
        if (!option || target.endsWith(':')) return;
        const semester = input(row, 'semester');
        const year = input(row, 'year');
        const size = Number(option.dataset.perYear);
        year.max = option.dataset.years;
        semester.max = Math.min(24, size * Number(year.max));
        semester.addEventListener('input', () => { year.value = semester.value ? Math.ceil(Number(semester.value) / size) : ''; });
    }
    function add(rows) {
        if (!rows.length) throw new Error('Choose a department or at least one degree.');
        if (fields().length + rows.length > 100) throw new Error('A resource can have up to 100 placements.');
        const fragment = document.createDocumentFragment();
        for (const values of rows) {
            const option = targets.get(values.target);
            if (!option) throw new Error(`Unknown or inactive destination ${values.target}. Check both IDs.`);
            const row = template.content.firstElementChild.cloneNode(true);
            row.querySelector('legend').textContent = option.textContent + ' · ' + option.dataset.faculty + ' [' + option.value + ']';
            for (const [key, value] of Object.entries({ subject: places.dataset.subject, ...values })) input(row, key).value = value;
            prepare(row);
            fragment.append(row);
        }
        const first = fragment.firstElementChild;
        places.append(fragment);
        changed(form);
        refresh();
        panel.close();
        input(first, 'semester').focus();
    }

    function buildTree() {
        const groups = new Map();
        for (const [key, option] of targets) {
            if (key.endsWith(':')) continue;
            const d = option.dataset;
            if (!groups.has(d.departmentId)) {
                const group = document.createElement('div');
                Object.assign(group.dataset, d, { courseGroup: '' });
                groups.set(d.departmentId, group);
                courses.append(group);
            }
            const label = document.createElement('label');
            label.dataset.courseItem = '';
            label.dataset.courseName = [d.university, d.faculty, d.department, d.degree, key].join(' ').toLowerCase();
            const box = document.createElement('input');
            box.type = 'checkbox';
            box.value = key;
            label.append(box, d.degree + ' [' + key + ']');
            groups.get(d.departmentId).append(label);
        }
        const sync = () => {
            refreshTree();
            const count = chosen().length;
            message.textContent = `${count} degree${count === 1 ? '' : 's'} selected`;
        };
        const refreshTree = bindAcademicTree(panel, sync);
        courses.addEventListener('change', sync);
    }
    function departments() {
        const q = pick('[data-dept-search]').value.trim().toLowerCase();
        dept.replaceChildren(new Option('Choose a department', ''));
        for (const [key, option] of targets) {
            const title = option.parentElement.label + ' [' + key + ']';
            if (key.endsWith(':') && title.toLowerCase().includes(q)) dept.add(new Option(title, key));
        }
    }
    function open(name, title) {
        mode = name;
        message.textContent = '';
        pick('h2').textContent = title;
        apply.textContent = mode === 'review' ? (inline ? (resumeResourceSave ? 'Confirm and save resource' : 'Use placements') : 'Save placements') : 'Add to editor';
        for (const pane of panel.querySelectorAll('[data-pane]')) pane.hidden = pane.dataset.pane !== mode;
        if (mode === 'degrees') {
            for (const box of chosen()) box.checked = false;
            pick('[data-course-filter]').value = '';
            pick('[data-course-filter]').dispatchEvent(new Event('input'));
        }
        if (mode === 'department') departments();
        panel.showModal();
        pick('[data-pane]:not([hidden]) input')?.focus();
    }
    function preview(resume = false) {
        resumeResourceSave = false;
        const invalid = fields().flatMap(row => [...row.querySelectorAll('input, select, textarea')])
            .find(control => control.required && !control.checkValidity());
        if (invalid) {
            invalid.reportValidity();
            invalid.focus();
            if (resume) restoreResourceSave('Complete academic placement details before saving.');
            return;
        }
        const seen = new Set();
        const list = pick('[data-review-list]');
        list.replaceChildren();
        for (const row of fields()) {
            const value = key => input(row, key)?.value.trim();
            const key = [value('target'), value('year'), value('semester')].join('/');
            const problem = !value('subject') ? 'Enter a subject.' : seen.has(key) ? 'This placement appears twice.' :
                !value('target').endsWith(':') && targets.has(value('target')) &&
                Math.ceil(Number(value('semester')) / Number(targets.get(value('target')).dataset.perYear)) !== Number(value('year'))
                    ? 'Check semester and year.' : '';
            if (problem) {
                const box = input(row, 'subject');
                box.setCustomValidity(problem);
                box.reportValidity();
                box.setCustomValidity('');
                if (resume) restoreResourceSave('Correct the academic placement details before saving.');
                return;
            }
            seen.add(key);
            const item = document.createElement('li');
            const lecturer = input(row, 'assignment');
            item.textContent = [row.querySelector('legend').textContent, 'Year ' + value('year'), 'Semester ' + value('semester'),
                value('subject'), value('code'), lecturer?.value && lecturer.selectedOptions[0].text, value('curriculum')].filter(Boolean).join(' · ');
            list.append(item);
        }
        resumeResourceSave = resume;
        open('review', 'Review placements');
        const removed = original.filter(key => !fields().some(row => input(row, 'target').value === key));
        const count = list.children.length;
        message.textContent = count
            ? `${count} placement${count === 1 ? '' : 's'} · ${removed.length} destinations removed`
            : 'All extra placements will be removed.';
        if (resume) {
            const summary = resourceForm?.querySelector('[data-resource-save-summary]');
            if (summary) summary.textContent = 'Review and confirm academic placements before saving the resource.';
        }
    }

    resourceForm?.addEventListener('submit', event => {
        if (event.defaultPrevented || !event.submitter?.matches('[data-wizard-save]')) return;
        const hidden = resourceForm.querySelector('[name="placementPayload"]');
        if (!hidden || hidden.value === JSON.stringify(placementPayload())) return;
        event.preventDefault();
        preview(true);
    });

    fields().forEach(prepare);
    document.querySelector('#title')?.addEventListener('input', event => {
        places.dataset.subject = event.target.value.trim();
        for (const row of fields()) {
            const subject = input(row, 'subject');
            if (subject && !subject.value.trim()) subject.value = places.dataset.subject;
        }
    });
    buildTree();
    refresh();
    document.querySelector('[data-place-actions]').hidden = false;
    review.hidden = false;
    document.querySelector('[data-pick-places]').onclick = () => open('degrees', 'Choose degrees');
    document.querySelector('[data-pick-dept]').onclick = () => open('department', 'Entire department');
    document.querySelector('[data-pick-csv]').onclick = () => open('csv', 'Import placements');
    pick('[data-dept-search]').oninput = departments;
    pick('[data-dismiss]').onclick = () => panel.close();
    pick('[data-csv-file]').onchange = async event => {
        const file = event.target.files[0];
        if (!file) return;
        pick('[data-csv]').value = '';
        if (file.size > 100000) { message.textContent = 'Use a CSV up to 100 KB.'; return; }
        pick('[data-csv]').value = await file.text();
    };
    places.addEventListener('click', event => {
        if (!event.target.closest('[data-remove]')) return;
        event.target.closest('fieldset').remove();
        changed(form);
        refresh();
    });
    if (workspaceInline) review.addEventListener('click', () => preview());
    else form.addEventListener('submit', event => {
        if (confirmed) return;
        event.preventDefault();
        event.stopPropagation();
        preview();
    });
    apply.onclick = () => {
        try {
            if (mode === 'review') {
                if (inline) {
                    const payload = placementPayload();
                    const hidden = resourceForm?.querySelector('[name="placementPayload"]');
                    if (!hidden) throw new Error('Reload the resource form before reviewing placements.');
                    hidden.value = JSON.stringify(payload);
                    const status = document.querySelector('[data-placement-save-status]');
                    if (status) status.textContent = payload.length
                        ? `${payload.length} academic placement${payload.length === 1 ? '' : 's'} reviewed. They will be saved with the resource.`
                        : 'No additional placements selected. Existing Access choices above remain unchanged.';
                    dirty.delete(form);
                    if (!dirty.size) window.removeEventListener('beforeunload', warn);
                    panel.close();
                    if (resumeResourceSave) {
                        resumeResourceSave = false;
                        const save = resourceForm?.querySelector('[data-wizard-save]');
                        if (save) {
                            save.disabled = false;
                            save.textContent = 'Save resource';
                            resourceForm.requestSubmit(save);
                        }
                    }
                    return;
                }
                confirmed = true;
                panel.close();
                form.requestSubmit();
                confirmed = false;
            } else if (mode === 'csv') add(readPlacementCsv(pick('[data-csv]').value));
            else if (mode === 'degrees') add(chosen().map(box => ({ target: box.value })));
            else add(dept.value ? [{ target: dept.value }] : []);
        } catch (error) { message.textContent = error.message; }
    };
}

const grants = document.querySelector('[data-grants]');
if (grants) {
    const open = document.querySelector('[data-open-grants]');
    const search = grants.querySelector('[data-grant-search]');
    const level = grants.querySelector('[data-level]');
    const rows = [...grants.querySelectorAll('[data-grant]')];
    const review = grants.querySelector('[data-show-selected]');
    const save = grants.querySelector('[type=submit]');
    let reviewing = false;
    function display() {
        const words = search.value.trim().toLowerCase().split(/\s+/);
        let count = 0;
        let shown = 0;
        for (const row of rows) {
            const picked = row.querySelector('input').checked;
            if (picked) count++;
            row.hidden = reviewing ? !picked : (level.value && level.value !== row.dataset.grant)
                || !words.every(word => row.textContent.toLowerCase().includes(word));
            if (!row.hidden) shown++;
        }
        search.closest('label').hidden = level.closest('label').hidden = reviewing;
        grants.querySelector('[data-grant-total]').textContent = count + ' / 500 selected';
        grants.querySelector('[data-no-grants]').hidden = shown > 0;
        review.textContent = reviewing ? 'Back' : 'Review';
        review.disabled = !reviewing && (!count || count > 500);
        save.hidden = !reviewing;
        save.disabled = !reviewing || !count || count > 500;
    }
    open.hidden = false;
    open.onclick = () => {
        reviewing = false;
        display();
        grants.showModal();
        search.focus();
    };
    grants.querySelector('[data-close-grants]').onclick = () => {
        grants.querySelector('form').reset();
        grants.close();
    };
    grants.addEventListener('cancel', () => grants.querySelector('form').reset());
    grants.addEventListener('input', display);
    review.onclick = () => {
        reviewing = !reviewing;
        display();
        grants.querySelector('.rs-place-body').scrollTop = 0;
    };
}
