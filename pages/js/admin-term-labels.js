// Add resource / Bulk import: the period words follow the chosen degrees ("A trimester", "Trimester 1 ... Trimester 9").
// The stored period codes never change. Runs in the capture phase, so the captions and the preview read the new words.
(() => {
    const map = document.querySelector('[data-term-map]');
    if (!map) return;
    let courses = [];
    try { courses = JSON.parse(map.dataset.termMap); } catch { return; }

    const numberOf = code => (code >= 10 ? code - 1 : code);

    // The degrees the ticked boxes stand for: [{ l: label, n: periods }]. Nothing ticked (or public) = every degree.
    function chosen(form) {
        const ticked = name => [...form.querySelectorAll('input[name="' + name + '"]:checked')].filter(box => !box.disabled).map(box => box.value);
        const found = ticked('degreeCourseIds').flatMap(id => courses.filter(course => String(course.c) === id));
        ticked('departmentIds').forEach(id => {
            const own = courses.filter(course => String(course.d) === id);
            found.push(...(own.length ? own : [{ l: 'Semester', n: 8 }]));
        });
        [['universityIds', 'u'], ['facultyIds', 'f']].forEach(([name, key]) => ticked(name).forEach(id => found.push(...courses.filter(course => String(course[key]) === id))));
        return { list: found.length ? found : courses, picked: found.length > 0 };
    }

    function setText(element, text) {
        if (element && element.textContent !== text) element.textContent = text;
    }

    function update(form) {
        const { list, picked } = chosen(form);
        const labels = [...new Set(list.map(course => course.l))];
        const label = labels.length === 1 ? labels[0] : labels.length ? 'Period' : 'Semester';
        const count = picked ? Math.max(...list.map(course => course.n)) : Infinity;
        const scope = labels.length > 1 ? 'A semester / period'
            : ['Semester', 'Trimester', 'Quarter'].includes(label) ? 'A ' + label.toLowerCase() : 'A period';
        form.dataset.termLabel = label;
        form.querySelectorAll('input[value="semester"][name$="eriodKind"]').forEach(radio => setText(radio.parentElement.querySelector('strong'), scope));
        ['semNumber', 'defaultSemester'].forEach(id => {
            const select = form.querySelector('#' + id);
            if (!select) return;
            const caption = form.querySelector('label[for="' + id + '"]')?.firstChild;
            if (caption) caption.textContent = (id === 'semNumber' ? label : 'Default ' + label.toLowerCase()) + ' ';
            [...select.options].forEach(option => {
                const number = numberOf(Number(option.value));
                setText(option, label + ' ' + number);
                option.disabled = option.hidden = number > count;
            });
            const reset = select.selectedOptions[0]?.disabled;
            if (reset) select.value = select.options[0].value;
            let note = select.parentElement.querySelector('[data-period-reset]');
            if (reset && !note) {
                note = Object.assign(document.createElement('p'), { className: 'admin-field-hint' });
                note.dataset.periodReset = '';
                note.setAttribute('role', 'status');
                select.after(note);
            }
            if (reset) note.textContent = 'The earlier period does not exist for this audience, so it was reset. Please check it.';
        });
    }

    const forms = () => [...document.querySelectorAll('form')].filter(form => form.querySelector('#semNumber, #defaultSemester'));
    document.addEventListener('change', () => forms().forEach(update), true);
    document.addEventListener('click', () => setTimeout(() => forms().forEach(update), 0));
    forms().forEach(form => {
        update(form);
        form.querySelector('#semNumber, #defaultSemester')?.dispatchEvent(new Event('change', { bubbles: true }));
    });
})();
