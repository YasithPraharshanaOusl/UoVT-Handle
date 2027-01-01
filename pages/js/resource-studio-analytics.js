const form = document.querySelector('.rs-analytics-filters');
if (form) {
    const universityChecks = [...form.querySelectorAll('input[name="university"]')];
    const faculty = form.querySelector('#rs-analytics-faculty');
    const department = form.querySelector('#rs-analytics-department');
    const degree = form.querySelector('#rs-analytics-degree');

    for (const search of form.querySelectorAll('[data-analytics-search]')) {
        const list = document.getElementById(search.dataset.analyticsSearch);
        search.addEventListener('input', () => {
            const query = search.value.trim().toLocaleLowerCase();
            for (const option of list?.querySelectorAll('[data-search-text]') || []) {
                option.hidden = !option.dataset.searchText.toLocaleLowerCase().includes(query);
            }
        });
    }

    for (const search of form.querySelectorAll('[data-analytics-select-search]')) {
        const select = document.getElementById(search.dataset.analyticsSelectSearch);
        search.addEventListener('input', () => {
            const query = search.value.trim().toLocaleLowerCase();
            for (const option of select?.options || []) {
                if (!option.value || option.selected) {
                    option.hidden = false;
                    continue;
                }
                option.hidden = !option.dataset.searchText.toLocaleLowerCase().includes(query);
            }
        });
    }

    const pickedUniversities = () => universityChecks.filter(input => input.checked).map(input => input.value);
    const constrain = (select, isAllowed) => {
        if (!select) return;
        for (const option of select.options) {
            if (!option.value) {
                option.disabled = false;
                continue;
            }
            option.disabled = !isAllowed(option);
        }
        if (select.selectedOptions[0]?.disabled) select.value = '';
    };
    const reconcile = () => {
        const universityIds = pickedUniversities();
        const selectedFaculty = faculty?.value || '';
        const selectedDepartment = department?.value || '';
        constrain(faculty, option => !universityIds.length || universityIds.includes(option.dataset.university));
        constrain(department, option => selectedFaculty
            ? option.dataset.faculty === selectedFaculty
            : !universityIds.length || universityIds.includes(option.dataset.university));
        constrain(degree, option => selectedDepartment
            ? option.dataset.parent === selectedDepartment
            : selectedFaculty
                ? option.dataset.faculty === selectedFaculty
                : !universityIds.length || universityIds.includes(option.dataset.university));
    };
    universityChecks.forEach(input => input.addEventListener('change', reconcile));
    faculty?.addEventListener('change', reconcile);
    department?.addEventListener('change', reconcile);
    reconcile();

    const range = form.querySelector('[data-analytics-range]');
    const customRange = form.querySelector('[data-custom-range]');
    const updateCustomRange = () => {
        const enabled = range?.value === 'custom';
        if (customRange) customRange.hidden = !enabled;
        customRange?.querySelectorAll('input').forEach(input => { input.disabled = !enabled; });
    };
    range?.addEventListener('change', () => {
        updateCustomRange();
    });
    updateCustomRange();
}
