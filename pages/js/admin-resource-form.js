import { renderStudentCardPreview } from './admin-student-card-preview.js';

(() => {
    const form = document.getElementById('resourceForm');
    if (form) {
        const progress = form.querySelector('[data-form-progress]');
        const steps = [...form.querySelectorAll('.admin-step')];
        const count = progress?.querySelector('[data-progress-count]');
        const backButton = form.querySelector('[data-wizard-back]');
        const nextButton = form.querySelector('[data-wizard-next]');
        const saveButton = form.querySelector('[data-wizard-save]');
        const reviewReadiness = form.querySelector('[data-review-readiness]');
        const title = form.querySelector('#title');
        const category = form.querySelector('#pageClass');
        const semester = form.querySelector('#semNumber');
        const semesterPicker = form.querySelector('[data-semester-picker]');
        const fixedSemester = form.querySelector('[data-fixed-semester]');
        const semesterCaption = form.querySelector('[data-semester-caption]');
        const selectedScope = () => form.querySelector('[name="periodKind"]:checked')?.value || 'semester';
        const selectedAudience = () => form.querySelector('[name="visibilityMode"]:checked')?.value || '';
        let activeStep = 0;
        form.noValidate = true;

        function periodValue() {
            const scope = selectedScope();
            return scope === 'common' ? '0' : scope === 'pre-academic' ? '9' : semester?.value || '';
        }

        function periodLabel() {
            const scope = selectedScope();
            if (scope === 'common') return 'Common';
            if (scope === 'pre-academic') return 'Pre-academic';
            return semester?.selectedOptions[0]?.textContent || 'Semester';
        }

        function updateScopeSelection() {
            const scope = selectedScope();
            const needsSemester = scope === 'semester';
            if (semesterPicker) semesterPicker.hidden = !needsSemester;
            if (semester) {
                semester.disabled = !needsSemester;
                semester.required = needsSemester;
            }
            if (fixedSemester) {
                fixedSemester.disabled = needsSemester;
                fixedSemester.value = scope === 'common' ? '0' : '9';
            }
        }

        function updateSemesterCaption() {
            if (!semesterCaption) return;
            if (selectedScope() === 'common') {
                semesterCaption.textContent = 'Appears in the Common tab for resources that apply to all semesters.';
            } else if (selectedScope() === 'pre-academic') {
                semesterCaption.textContent = 'Appears in the Pre-academic tab for orientation and foundation resources.';
            } else {
                semesterCaption.textContent = `Appears in the ${semester?.selectedOptions[0]?.textContent || 'Semester 1'} tab for semester-specific subjects and resources.`;
            }
        }

        function updatePreview() {
            const text = (selector, value) => {
                const node = form.querySelector(selector);
                if (node) node.textContent = value;
            };
            const titleText = title?.value.trim() || 'Your resource title';
            const categoryText = category?.selectedOptions[0]?.textContent || 'Category';
            const batch = form.querySelector('#batch')?.value.trim() || '';
            const linkType = form.querySelector('#linkType');
            const label = form.querySelector('#label')?.value.trim() || '';
            const urlValue = form.querySelector('#url')?.value.trim() || '';
            const picture = form.querySelector('#subjectImageUrl')?.value.trim()
                || form.querySelector('#subjectImageSample')?.value || '';
            const summary = form.querySelector('#resourceSummary')?.textContent.trim() || '';

            renderStudentCardPreview(form.querySelector('[data-student-card-preview]'), {
                title: titleText,
                picture,
                linkType: linkType?.value,
                label,
                url: urlValue,
                batch
            });
            text('[data-preview-meta]', `${categoryText} • ${periodLabel()}`);
            text('[data-preview-audience]', summary || 'Choose an audience to see who can access this.');
        }

        function stepReady(index) {
            if (index === 0) {
                return Boolean(category?.value) && Boolean(periodValue());
            }
            if (index === 1) {
                let secureUrl = false;
                try { secureUrl = new URL(form.querySelector('#url')?.value || '').protocol === 'https:'; } catch { secureUrl = false; }
                return Boolean(title?.value.trim())
                    && Boolean(form.querySelector('#label')?.value.trim())
                    && Boolean(form.querySelector('#linkType')?.value)
                    && secureUrl;
            }
            if (index === 2) {
                const mode = selectedAudience();
                if (mode === 'public' || mode === 'admin') return true;
                const wrap = form.querySelector(mode === 'university' ? '.admin-university-choices'
                    : mode === 'faculty' ? '.admin-faculty-choices'
                        : mode === 'course' ? '.admin-course-choices' : '.admin-department-choices');
                return Boolean(mode && wrap && [...wrap.querySelectorAll('input[type="checkbox"]')].some(input => input.checked));
            }
            return steps.slice(0, 3).every((_, stepIndex) => stepReady(stepIndex));
        }

        function updateProgress() {
            if (!progress) return;
            const complete = steps.map((_, index) => stepReady(index));
            const readyCount = complete.filter(Boolean).length;
            if (count) count.textContent = `${readyCount} of ${steps.length} steps ready`;
            progress.querySelectorAll('[data-progress-item]').forEach((item, index) => {
                const ready = complete[index];
                item.classList.toggle('is-ready', ready);
                item.querySelector('[data-progress-state]').textContent = ready ? 'Ready' : 'To do';
                if (index === activeStep) item.querySelector('a').setAttribute('aria-current', 'step');
                else item.querySelector('a').removeAttribute('aria-current');
            });
            const saveSummary = form.querySelector('[data-resource-save-summary]');
            if (saveSummary) {
                const mode = selectedAudience();
                const selector = mode === 'course' ? '[name="degreeCourseIds"]'
                    : mode === 'university' ? '[name="universityIds"]'
                        : mode === 'faculty' ? '[name="facultyIds"]' : '[name="departmentIds"]';
                const selectedCount = form.querySelectorAll(`${selector}:checked`).length;
                const audience = mode === 'public' ? 'Public'
                    : mode === 'admin' ? 'Admin only'
                        : mode === 'university' ? (selectedCount === 1 ? 'Whole university' : `${selectedCount} universities`)
                            : mode === 'faculty' ? (selectedCount === 1 ? 'Whole faculty' : `${selectedCount} faculties`)
                                : mode === 'course' ? `${selectedCount} ${selectedCount === 1 ? 'course' : 'courses'}`
                                    : `${selectedCount} ${selectedCount === 1 ? 'department' : 'departments'}`;
                const ready = complete.slice(0, 3).every(Boolean);
                saveSummary.textContent = `${ready ? 'Ready to save' : 'Complete the required fields to save'} · Audience: ${audience}`;
            }
            if (reviewReadiness) {
                const ready = complete.filter(Boolean).length;
                reviewReadiness.textContent = ready === steps.length
                    ? 'All four steps are ready to save.'
                    : `${ready} of ${steps.length} steps ready. Complete the remaining fields before saving.`;
            }
            if (nextButton) nextButton.disabled = !stepReady(activeStep);
            if (saveButton) saveButton.disabled = !complete.slice(0, 3).every(Boolean);
        }

        function setStep(index, { focus = false } = {}) {
            activeStep = Math.max(0, Math.min(steps.length - 1, Number(index) || 0));
            steps.forEach((step, stepIndex) => { step.hidden = stepIndex !== activeStep; });
            if (backButton) backButton.hidden = activeStep === 0;
            if (nextButton) nextButton.hidden = activeStep === steps.length - 1;
            if (saveButton) saveButton.hidden = activeStep !== steps.length - 1;
            progress?.querySelectorAll('[data-progress-item]').forEach((item, stepIndex) => {
                if (stepIndex === activeStep) item.querySelector('a')?.setAttribute('aria-current', 'step');
                else item.querySelector('a')?.removeAttribute('aria-current');
            });
            updateProgress();
            if (focus) {
                const heading = steps[activeStep]?.querySelector('.admin-step-head h2');
                heading?.setAttribute('tabindex', '-1');
                heading?.focus();
            }
        }

        function validateCurrentStep() {
            if (activeStep === 2 && !stepReady(2)) {
                const mode = selectedAudience();
                if (['selected', 'course'].includes(mode)) form.querySelector('[data-open-audience="' + mode + '"]')?.click();
                else form.querySelector('[name="visibilityMode"]')?.focus();
                return false;
            }
            const invalid = [...steps[activeStep].querySelectorAll(':required')]
                .find(input => !input.disabled && !input.checkValidity());
            if (invalid) {
                invalid.reportValidity();
                invalid.focus();
                return false;
            }
            return stepReady(activeStep);
        }

        const refresh = () => { updateScopeSelection(); updateSemesterCaption(); updatePreview(); updateProgress(); };
        form.querySelectorAll('[data-progress-item] a').forEach((link, index) => link.addEventListener('click', event => {
            event.preventDefault();
            setStep(index, { focus: true });
        }));
        backButton?.addEventListener('click', () => setStep(activeStep - 1, { focus: true }));
        nextButton?.addEventListener('click', () => {
            if (validateCurrentStep()) setStep(activeStep + 1, { focus: true });
        });
        form.addEventListener('admin-resource:set-step', event => setStep(event.detail?.step, { focus: true }));
        form.addEventListener('submit', event => {
            const firstIncomplete = steps.findIndex((_, index) => !stepReady(index));
            if (firstIncomplete >= 0) {
                event.preventDefault();
                setStep(firstIncomplete, { focus: true });
                validateCurrentStep();
            }
        });
        form.addEventListener('input', refresh);
        form.addEventListener('change', refresh);
        setStep(0);
        refresh();
    }

})();
