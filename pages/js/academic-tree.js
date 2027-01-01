// Parent buttons select the matching leaves only. No parent value is submitted as a broader grant.
export function bindAcademicTree(root, changed, filter = root?.querySelector('[data-course-filter]')) {
    const tree = root?.querySelector('[data-course-scroll]');
    if (!tree) return () => {};
    // Keep the original flat layout on legacy Admin pages that do not load Studio CSS.
    if (!tree.closest('.rs-studio-shell')) {
        filter?.addEventListener('input', () => {
            const words = filter.value.toLowerCase().trim().split(/\s+/);
            for (const item of tree.querySelectorAll('[data-course-item]'))
                item.hidden = !words.every(word => item.dataset.courseName.includes(word));
            for (const field of tree.querySelectorAll('[data-course-group]'))
                field.hidden = !field.querySelector('[data-course-item]:not([hidden])');
        });
        return () => {};
    }
    const branches = new Map();
    const items = [];
    const empty = document.createElement('p');
    empty.textContent = 'No matching degrees. Try a university, faculty or department.';
    tree.classList.add('rs-tree');

    function branch(parent, key, title, level) {
        if (branches.has(key)) return branches.get(key);
        const node = document.createElement('details');
        const summary = document.createElement('summary');
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.setAttribute('role', 'checkbox');
        toggle.setAttribute('aria-label', 'Select matching degrees in ' + title);
        toggle.title = 'Select or clear matching degrees';
        const label = document.createElement('span');
        label.textContent = title;
        const count = document.createElement('small');
        summary.append(toggle, label, count);
        node.append(summary);
        node.className = 'rs-level-' + level;
        parent.append(node);
        const entry = { node, count, toggle, leaves: [] };
        branches.set(key, entry);
        toggle.addEventListener('click', event => {
            event.preventDefault();
            const select = toggle.getAttribute('aria-checked') !== 'true';
            for (const { item, box } of entry.leaves) if (!item.hidden && !box.disabled) box.checked = select;
            changed();
        });
        return entry;
    }

    for (const field of tree.querySelectorAll('[data-course-group]')) {
        const d = field.dataset;
        // Older installations may omit an ancestor ID. Never infer identity from a name.
        const uid = d.universityId || 'dept-' + d.departmentId;
        const fid = uid + '/' + (d.facultyId || 'dept-' + d.departmentId);
        const uni = branch(tree, uid, d.university || 'University', 1);
        const faculty = branch(uni.node, fid, d.faculty || 'Faculty', 2);
        const dept = branch(faculty.node, fid + '/' + d.departmentId, d.department, 3);
        for (const item of field.querySelectorAll('[data-course-item]')) {
            const leaf = { item, box: item.querySelector('input') };
            if (leaf.box.dataset.label) {
                leaf.box.dataset.label = [d.university, d.faculty, leaf.box.dataset.label].filter(Boolean).join(' → ');
                leaf.box.dataset.chipLabel = [d.university, leaf.box.dataset.chipLabel, '#' + leaf.box.value].filter(Boolean).join(' · ');
            }
            items.push(leaf);
            dept.node.append(item);
            for (const group of [uni, faculty, dept]) {
                group.leaves.push(leaf);
                if (leaf.box.checked) group.node.open = true;
            }
        }
        field.remove();
    }
    tree.append(empty);
    function refresh() {
        for (const { node, count, toggle, leaves } of branches.values()) {
            const matches = leaves.filter(leaf => !leaf.item.hidden);
            const n = matches.filter(leaf => leaf.box.checked).length;
            node.hidden = !matches.length;
            count.textContent = n + '/' + matches.length;
            toggle.setAttribute('aria-checked', !n ? 'false' : n === matches.length ? 'true' : 'mixed');
            toggle.textContent = !n ? '' : n === matches.length ? '✓' : '−';
        }
        empty.hidden = items.some(leaf => !leaf.item.hidden);
    }
    filter?.addEventListener('input', () => {
        const words = filter.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
        for (const { item } of items) item.hidden = !words.every(word => item.dataset.courseName.includes(word));
        refresh();
        for (const { node, leaves } of branches.values()) {
            node.open = words.length ? !node.hidden : leaves.some(leaf => leaf.box.checked);
        }
    });
    filter?.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault(); });
    refresh();
    return refresh;
}
