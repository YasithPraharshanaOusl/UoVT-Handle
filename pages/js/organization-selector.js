(async function initializeOrganizationSelectors() {
    const form = document.querySelector('[data-organization-form]');
    if (!form) return;

    const university = form.querySelector('[name="universityId"]');
    const faculty = form.querySelector('[name="facultyId"]');
    const department = form.querySelector('[name="departmentId"]');
    const universityName = form.querySelector('[name="universityName"]');
    const facultyName = form.querySelector('[name="facultyName"]');
    const departmentName = form.querySelector('[name="departmentName"]');
    const status = form.querySelector('[data-organization-status]');
    // The degree block (optional on a page that has none of it): the department's degree list, or the three steps that describe a degree.
    const block = form.querySelector('[data-degree-block]');
    const courseGroup = form.querySelector('[data-degree-course-group]');
    const course = form.querySelector('[name="degreeCourseId"]');
    const courseHelp = form.querySelector('[data-degree-course-help]');
    const customGroup = form.querySelector('[data-degree-custom-group]');
    const customIntro = form.querySelector('[data-degree-custom-intro]');
    const award = form.querySelector('[name="degreeAward"]');
    const awardOther = form.querySelector('[name="degreeAwardOther"]');
    const mode = form.querySelector('[name="degreeMode"]');
    const plan = form.querySelector('[data-degree-plan]');
    const years = form.querySelector('[name="degreeYears"]');
    const perYear = form.querySelector('[name="degreeSemesters"]');
    const field = form.querySelector('[name="degreeField"]');
    const fieldOther = form.querySelector('[name="degreeFieldOther"]');
    const preview = form.querySelector('[data-degree-preview]');
    const lengthNote = form.querySelector('[data-degree-length]');
    const semesterSelect = document.getElementById('currentSemester');
    const OTHER = '__other__';
    const MAX_SEMESTERS = 16;
    const semesterCode = value => value >= 9 ? value + 1 : value;
    const semesterNumber = code => code >= 10 ? code - 1 : code;
    let data;
    // A saved degree whose length is not the standard one of its kind (an older sign-up) keeps the Years menus, so nothing is changed by surprise.
    let customLength = false;

    function savedCustomOf() {
        try { return form.dataset.degreeCustom ? JSON.parse(form.dataset.degreeCustom) : null; } catch (error) { return null; }
    }

    function setCustomField(select, input, visible, placeholder) {
        input.hidden = !visible;
        input.required = visible;
        input.disabled = !visible;
        select.setAttribute('aria-describedby', visible ? input.id : '');
        if (visible && !input.value) input.placeholder = placeholder;
    }

    function reset(select, label, rows, parentId, parentKey) {
        select.replaceChildren(new Option(label, '', true, true));
        select.options[0].disabled = true;
        rows.filter(row => parentId !== null && String(row[parentKey]) === String(parentId))
            .forEach(row => select.add(new Option(row.name, row.id)));
        select.add(new Option('Not listed — request admin approval', '__new__'));
        select.disabled = parentId === null;
    }

    function updateUniversity() {
        const isNew = university.value === '__new__';
        setCustomField(university, universityName, isNew, 'Enter the official university / campus name');
        reset(faculty, 'Choose your faculty', data.faculties, isNew ? null : university.value, 'university_id');
        faculty.disabled = false;
        if (isNew) faculty.value = '__new__';
        updateFaculty();
    }

    function updateFaculty() {
        const isNew = faculty.value === '__new__';
        setCustomField(faculty, facultyName, isNew || university.value === '__new__', 'Enter the faculty name');
        reset(
            department,
            'Choose your department',
            data.departments,
            isNew || university.value === '__new__' ? null : faculty.value,
            'faculty_id'
        );
        department.disabled = !isNew && university.value !== '__new__' && !faculty.value;
        if (isNew || university.value === '__new__') department.value = '__new__';
        updateDepartment();
    }

    function setEnabled(element, enabled) {
        if (!element) return;
        element.disabled = !enabled;
        if (element.tagName === 'SELECT') element.required = enabled;
    }

    function setOther(input, visible) {
        if (!input) return;
        input.hidden = !visible;
        input.disabled = !visible;
        input.required = visible;
    }

    function numberOptions(select, from, to, chosen) {
        select.replaceChildren();
        for (let value = from; value <= to; value += 1) select.add(new Option(String(value), String(value), false, String(value) === String(chosen)));
    }

    // Fill the three menus once, from the catalogue the options carry.
    function buildCatalogue(catalogue) {
        if (!award || !catalogue || award.dataset.ready) return;
        award.dataset.ready = '1';
        award.replaceChildren(new Option('Choose your award (B.Tech, B.Eng, B.Ed, B.Sc ...)', '', true, true));
        award.options[0].disabled = true;
        const bachelors = catalogue.awards.filter(item => item.isced === 6);
        const others = catalogue.awards.filter(item => item.isced !== 6);
        [['Bachelor’s degrees', bachelors], ['Diplomas, master’s and doctoral', others]].forEach(([label, list]) => {
            const group = document.createElement('optgroup');
            group.label = label;
            list.forEach(item => { const option = new Option(item.abbr + ' — ' + item.name, item.code); option.dataset.name = item.name; group.append(option); });
            award.append(group);
        });
        award.add(new Option('Other — I will type it', OTHER));
        mode.replaceChildren(new Option('Honours, General or other', '', true, true));
        mode.options[0].disabled = true;
        catalogue.modes.forEach(item => mode.add(new Option(item.label, item.code)));
        numberOptions(years, 1, catalogue.limits.maxYears, 4);
        numberOptions(perYear, 1, catalogue.limits.maxSemestersPerYear, catalogue.limits.defaultSemestersPerYear);
    }

    function nameKey(name) { return String(name || '').replace(/\s+/g, ' ').trim().toLowerCase(); }

    // The "in ..." menu, read from the database through the sign-up options: the names this department's degrees and students already
    // use first, then the standard list (without the names already shown), then Other, which opens a text box.
    function buildFields(departmentId, departmentRows) {
        const catalogue = data.degreeCatalogue;
        const used = new Map();
        const add = name => { const key = nameKey(name); if (key && !used.has(key)) used.set(key, String(name).replace(/\s+/g, ' ').trim()); };
        departmentRows.forEach(row => add(row.field_name));
        (data.degreeFieldNames || []).filter(item => String(item.department_id) === String(departmentId)).forEach(item => add(item.name));
        field.replaceChildren(new Option('Choose the name of your degree', '', true, true));
        field.options[0].disabled = true;
        if (used.size) {
            const group = document.createElement('optgroup');
            group.label = 'Used in your department';
            used.forEach(name => group.append(new Option(name, name)));
            field.append(group);
        }
        const standard = document.createElement('optgroup');
        standard.label = 'Standard list (ISCED-F)';
        catalogue.fields.filter(item => !used.has(nameKey(item.name))).forEach(item => standard.append(new Option(item.name + ' (' + item.code + ')', item.code)));
        field.append(standard);
        field.add(new Option('Other — not in this list, I will type it', OTHER));
    }

    // Years x terms in a year may not be more than the 16 semesters the library supports.
    function limitPlan() {
        const total = Number(years.value) || 0;
        [...perYear.options].forEach(option => { option.disabled = total * Number(option.value) > MAX_SEMESTERS; });
        if (perYear.selectedOptions[0] && perYear.selectedOptions[0].disabled) {
            const fit = [...perYear.options].reverse().find(option => !option.disabled);
            if (fit) perYear.value = fit.value;
        }
    }

    function modeOf(code) { return ((data.degreeCatalogue && data.degreeCatalogue.modes) || []).find(item => item.code === code) || null; }

    // The whole name of the degree, or '' until all three steps are done.
    function customTitle() {
        const awardName = award.value === OTHER ? awardOther.value.trim() : (award.selectedOptions[0]?.dataset.name || '');
        const picked = modeOf(mode.value);
        const kind = mode.value === 'honours' ? ' (Honours)' : mode.value === 'general' ? ' (General)' : '';
        // A typed name that is already in the menu (only capital letters or spaces differ) is shown, and saved by the server, in the menu's spelling.
        const typed = fieldOther.value.trim().replace(/\s+/g, ' ');
        const inMenu = [...field.options].filter(option => option.value && option.value !== OTHER).map(option => option.textContent.replace(/ \(\d{4}\)$/, ''))
            .find(name => nameKey(name) === nameKey(typed));
        const fieldName = field.value === OTHER ? (inMenu || typed)
            : (field.value ? field.selectedOptions[0].textContent.replace(/ \(\d{4}\)$/, '') : '');
        return awardName && picked && fieldName ? awardName + kind + ' in ' + fieldName : '';
    }

    function showPreview(text) {
        preview.replaceChildren();
        preview.hidden = !text;
        if (!text) return;
        const label = document.createElement('span');
        label.textContent = 'Your degree';
        const name = document.createElement('strong');
        name.textContent = text;
        preview.append(label, name);
    }

    function plural(count, word) { return count + ' ' + word + (count === 1 ? '' : 's'); }

    // A typed name: at least 2 characters, no angle brackets. The message shows under the box once the person has left it (or tried to submit).
    function checkTyped(input, emptyMessage) {
        if (!input) return;
        const message = form.querySelector('[data-error-for="' + input.id + '"]');
        const text = input.value.replace(/\s+/g, ' ').trim();
        const problem = input.hidden || input.disabled ? '' : /[<>]/.test(text) ? 'Please do not use the < or > characters.' : text.length < 2 ? emptyMessage : '';
        input.setCustomValidity(problem);
        const show = Boolean(problem) && input.dataset.touched === '1';
        input.toggleAttribute('aria-invalid', show);
        if (message) { message.textContent = show ? problem : ''; message.hidden = !show; }
    }

    function watchTyped(input, emptyMessage) {
        if (!input) return;
        input.addEventListener('blur', () => { input.dataset.touched = '1'; checkTyped(input, emptyMessage); });
        input.addEventListener('invalid', () => { input.dataset.touched = '1'; checkTyped(input, emptyMessage); });
        input.addEventListener('input', () => checkTyped(input, emptyMessage));
    }
    const AWARD_EMPTY = 'Type your degree award, for example Bachelor of Technology.';
    const FIELD_EMPTY = 'Type the name of your degree, for example Food Processing.';

    function semestersOfCourse(row) {
        const total = (Number(row.duration_years) || 4) * (Number(row.semesters_per_year) || 2);
        return total <= MAX_SEMESTERS ? total : MAX_SEMESTERS;
    }

    // "Current semester" follows the degree; code 9 stays reserved for Pre-academic.
    function limitSemesters(total) {
        if (!semesterSelect) return;
        const kept = semesterSelect.value;
        const first = semesterSelect.options[0] && semesterSelect.options[0].value === '' ? semesterSelect.options[0] : null;
        const fixed = [...semesterSelect.options].filter(option => option.dataset.keep); // Pre-academic stays whatever the degree length is
        semesterSelect.replaceChildren(...(first ? [first] : []), ...fixed);
        for (let value = 1; value <= total; value += 1) semesterSelect.add(new Option('Semester ' + value, String(semesterCode(value))));
        semesterSelect.value = kept && (fixed.some(option => option.value === kept) || semesterNumber(Number(kept)) <= total) ? kept : '';
        if (!semesterSelect.value && !first) semesterSelect.value = String(total);
    }

    function updateCustomParts() {
        const describing = !customGroup.hidden;
        [award, mode, field].forEach(element => setEnabled(element, describing));
        setOther(awardOther, describing && award.value === OTHER);
        setOther(fieldOther, describing && field.value === OTHER);
        if (awardOther.hidden) awardOther.dataset.touched = '';
        if (fieldOther.hidden) fieldOther.dataset.touched = '';
        // Honours and General have a standard length: it is shown, not asked. Only "Other" (or an older saved length) shows the two menus.
        const picked = modeOf(mode.value);
        const fixedYears = picked && picked.years ? picked.years : null;
        const asksLength = describing && Boolean(picked) && (fixedYears === null || customLength);
        if (describing && fixedYears !== null && !customLength) {
            years.value = String(fixedYears);
            perYear.value = String(data.degreeCatalogue.limits.defaultSemestersPerYear);
        }
        plan.hidden = !asksLength;
        years.disabled = !asksLength;   // a menu that is off is not sent; the server then uses the standard length of the kind of degree
        perYear.disabled = !asksLength;
        limitPlan();
        const total = (Number(years.value) || 0) * (Number(perYear.value) || 0);
        const showsLength = describing && Boolean(picked) && !asksLength && total > 0;
        lengthNote.hidden = !showsLength;
        lengthNote.textContent = showsLength ? picked.label + ' · ' + plural(Number(years.value), 'year') + ' · ' + plural(total, 'semester') + ' — the standard length' : '';
        checkTyped(awardOther, AWARD_EMPTY);
        checkTyped(fieldOther, FIELD_EMPTY);
        showPreview(describing ? customTitle() : '');
        if (describing && picked && total > 0) limitSemesters(total);
        else if (describing) limitSemesters(MAX_SEMESTERS);
    }

    function applyCustom(saved) {
        if (!saved) return;
        award.value = saved.awardCode || OTHER;
        awardOther.value = saved.awardCode ? '' : (saved.awardName || '');
        mode.value = saved.studyMode || '';
        years.value = String(saved.years || 4);
        perYear.value = String(saved.semestersPerYear || 2);
        const standard = modeOf(saved.studyMode);
        customLength = Boolean(standard && standard.years)
            && (Number(saved.years) !== standard.years || Number(saved.semestersPerYear) !== data.degreeCatalogue.limits.defaultSemestersPerYear);
        const has = value => Boolean(value) && [...field.options].some(option => option.value === value);
        const wanted = has(saved.fieldCode) ? saved.fieldCode : has(saved.fieldName) ? saved.fieldName : '';
        field.value = wanted || OTHER;
        fieldOther.value = wanted ? '' : (saved.fieldName || '');
    }

    function updateDegreeCourse(wanted, savedCustom) {
        if (!block || !course) return;
        const isNewDepartment = department.value === '__new__' || faculty.value === '__new__' || university.value === '__new__';
        const hasDepartment = Boolean(department.value) && !isNewDepartment;
        const rows = hasDepartment ? (data.degreeCourses || []).filter(row => String(row.department_id) === String(department.value)) : [];
        block.hidden = !hasDepartment && !isNewDepartment;
        buildCatalogue(data.degreeCatalogue);
        if (!block.hidden) buildFields(hasDepartment ? department.value : null, rows);

        // 1. the department's own list: one degree is chosen, several are a list, "not listed" opens the three steps
        const listed = rows.length > 0;
        courseGroup.hidden = !listed;
        course.replaceChildren(new Option(rows.length === 1 ? 'Your degree' : 'Choose your degree', '', true, true));
        course.options[0].disabled = true;
        rows.forEach(row => {
            // A renamed degree keeps its old name in brackets, so a student who still knows the old name finds it.
            const former = Array.isArray(row.previous_names) ? row.previous_names.slice(0, 2).join(' / ') : '';
            const label = (row.code ? row.name + ' (' + row.code + ')' : row.name) + (former ? ' — formerly ' + former : '');
            course.add(new Option(label, row.id));
        });
        if (listed) course.add(new Option('My degree is not listed — I will describe it', OTHER));
        if (wanted && rows.some(row => String(row.id) === String(wanted))) course.value = String(wanted);
        else if (savedCustom && listed) course.value = OTHER;
        else if (rows.length === 1) course.value = String(rows[0].id);
        course.disabled = !listed;
        course.required = listed;
        if (courseHelp) {
            courseHelp.textContent = rows.length === 1
                ? 'Your department has one degree, so it is chosen for you. Choose “My degree is not listed” if yours is different.'
                : 'Choose your degree, so you see the right materials.';
        }

        applyDegreeChoice(savedCustom);
    }

    // The student's choice in the degree list decides what shows next: nothing more, or the three steps (and the semester list).
    function applyDegreeChoice(savedCustom) {
        const isNewDepartment = department.value === '__new__' || faculty.value === '__new__' || university.value === '__new__';
        const hasDepartment = Boolean(department.value) && !isNewDepartment;
        const rows = hasDepartment ? (data.degreeCourses || []).filter(row => String(row.department_id) === String(department.value)) : [];
        const listed = rows.length > 0;
        customGroup.hidden = block.hidden || (listed && course.value !== OTHER);
        if (courseHelp && listed && course.value === OTHER) courseHelp.textContent = 'Describe your degree below, in three quick steps.';
        if (customIntro) {
            customIntro.textContent = isNewDepartment
                ? 'Your department is waiting for approval. Tell us about your degree in three quick steps.'
                : listed ? 'Tell us about your degree in three quick steps.' : 'Tell us about your degree in three quick steps.';
        }
        if (!customGroup.hidden) { updateCustomParts(); if (savedCustom) { applyCustom(savedCustom); updateCustomParts(); } }
        else {
            updateCustomParts();
            const chosenRow = rows.find(row => String(row.id) === course.value);
            if (chosenRow) limitSemesters(semestersOfCourse(chosenRow));
            else limitSemesters(MAX_SEMESTERS);
        }
    }

    function updateDepartment() {
        updateDegreeCourse();
        const isNew = department.value === '__new__'
            || faculty.value === '__new__'
            || university.value === '__new__';
        setCustomField(department, departmentName, isNew, 'Enter the department name');
        const isPending = university.value === '__new__'
            || faculty.value === '__new__'
            || department.value === '__new__';
        status.hidden = !isPending;
        status.textContent = isPending
            ? 'New campus, faculty, or department details are sent to the admin for verification. The learning library is available after approval.'
            : '';
    }

    try {
        const response = await fetch('/api/organization-options', {
            headers: { Accept: 'application/json' },
            cache: 'no-store'
        });
        if (!response.ok) throw new Error('Organization options could not be loaded.');
        data = await response.json();
        university.replaceChildren(new Option('Choose your university / campus', '', true, true));
        university.options[0].disabled = true;
        data.universities.forEach(item => {
            const option = new Option(item.name, item.id);
            // The sign-up e-mail suggestion (signup-email-hint.js) is only for the home university.
            if (item.is_home) option.dataset.home = '1';
            university.add(option);
        });
        university.add(new Option('Not listed — request admin approval', '__new__'));
        faculty.replaceChildren(new Option('Choose your university first', '', true, true));
        department.replaceChildren(new Option('Choose your faculty first', '', true, true));
        university.disabled = false;
        faculty.disabled = true;
        department.disabled = true;
        // Settings page: start with the student's current campus / faculty / department chosen.
        const wantedUniversity = form.dataset.university;
        const wantedDepartment = form.dataset.department;
        if (wantedUniversity && data.universities.some(item => String(item.id) === wantedUniversity)) {
            university.value = wantedUniversity;
            updateUniversity();
            const current = data.departments.find(item => String(item.id) === wantedDepartment);
            if (current) {
                faculty.value = String(current.faculty_id);
                updateFaculty();
                department.value = String(current.id);
                updateDepartment();
                updateDegreeCourse(form.dataset.degreeCourse, savedCustomOf());
            }
        }
        if (course) course.addEventListener('change', () => applyDegreeChoice(null));
        if (award) award.addEventListener('change', updateCustomParts);
        if (awardOther) awardOther.addEventListener('input', updateCustomParts);
        // A new kind of degree starts from its standard length again (Honours 4 years, General 3 years, Other: the person chooses).
        if (mode) mode.addEventListener('change', () => { customLength = false; updateCustomParts(); });
        watchTyped(awardOther, AWARD_EMPTY);
        watchTyped(fieldOther, FIELD_EMPTY);
        if (years) years.addEventListener('change', updateCustomParts);
        if (perYear) perYear.addEventListener('change', updateCustomParts);
        if (field) field.addEventListener('change', updateCustomParts);
        if (fieldOther) fieldOther.addEventListener('input', updateCustomParts);
        university.addEventListener('change', updateUniversity);
        faculty.addEventListener('change', updateFaculty);
        department.addEventListener('change', updateDepartment);
    } catch (error) {
        university.replaceChildren(new Option('Campus list unavailable', '', true, true));
        university.disabled = true;
        faculty.disabled = true;
        department.disabled = true;
        status.hidden = false;
        status.textContent = error.message || 'Campus details could not be loaded. Refresh and try again.';
    }
})();
