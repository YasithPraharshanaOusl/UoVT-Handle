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
        const reviewStatus = form.querySelector('[data-review-status]');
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

        function audienceSummary() {
            const mode = selectedAudience();
            if (mode === 'public') return 'Public (all registered students)';
            if (mode === 'admin') return 'Only admin';
            const selector = mode === 'course' ? '[name="degreeCourseIds"]'
                : mode === 'university' ? '[name="universityIds"]'
                    : mode === 'faculty' ? '[name="facultyIds"]' : '[name="departmentIds"]';
            const selectedCount = form.querySelectorAll(`${selector}:checked`).length;
            if (mode === 'university') return selectedCount === 1 ? 'Whole university' : `${selectedCount} universities`;
            if (mode === 'faculty') return selectedCount === 1 ? 'Whole faculty' : `${selectedCount} faculties`;
            if (mode === 'course') return `${selectedCount} ${selectedCount === 1 ? 'degree course' : 'degree courses'}`;
            if (mode === 'selected') return `${selectedCount} ${selectedCount === 1 ? 'department' : 'departments'}`;
            return 'Choose an audience';
        }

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

            renderStudentCardPreview(form.querySelector('[data-student-card-preview]'), {
                title: titleText,
                picture,
                category: category?.value,
                linkType: linkType?.value,
                label,
                url: urlValue,
                batch
            });
            text('[data-preview-meta]', `${categoryText} • ${periodLabel()}`);
            text('[data-preview-audience]', `Will appear under ${categoryText} · ${periodLabel()} · Audience: ${audienceSummary()}`);
        }

        function stepReady(index) {
            if (index === 1) {
                return Boolean(category?.value) && Boolean(periodValue());
            }
            if (index === 2) {
                let secureUrl = false;
                try { secureUrl = new URL(form.querySelector('#url')?.value || '').protocol === 'https:'; } catch { secureUrl = false; }
                return Boolean(title?.value.trim())
                    && Boolean(form.querySelector('#label')?.value.trim())
                    && Boolean(form.querySelector('#linkType')?.value)
                    && secureUrl;
            }
            if (index === 0) {
                const mode = selectedAudience();
                if (mode === 'public' || mode === 'admin') return true;
                const wrap = form.querySelector(mode === 'university' ? '.admin-university-choices'
                    : mode === 'faculty' ? '.admin-faculty-choices'
                        : mode === 'course' ? '.admin-course-choices' : '.admin-department-choices');
                return Boolean(mode && wrap && [...wrap.querySelectorAll('input[type="checkbox"]')].some(input => input.checked));
            }
            return activeStep === 3;
        }

        function updateProgress() {
            if (!progress) return;
            const complete = steps.map((_, index) => stepReady(index));
            const locked = !complete[0];
            if (locked) complete[1] = false;
            complete[3] = activeStep === 3 && complete.slice(0, 3).every(Boolean);
            const readyCount = complete.filter(Boolean).length;
            const hint = form.querySelector('[data-audience-first]');
            if (hint) hint.hidden = !locked;
            form.querySelectorAll('[data-resource-scope-picker]').forEach(box => { box.disabled = locked; });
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
                const ready = complete.slice(0, 3).every(Boolean);
                saveSummary.textContent = `${ready ? 'Ready to save' : 'Complete the required fields to save'} · Audience: ${audienceSummary()}`;
            }
            const reviewDetails = [
                audienceSummary(),
                `${category?.selectedOptions[0]?.textContent || 'Choose a category'} · ${periodLabel()}`,
                `${title?.value.trim() || 'Add a title'} · ${form.querySelector('#label')?.value.trim() || 'Add a button label'}`,
                'Review the student card before saving.'
            ];
            form.querySelectorAll('[data-review-item]').forEach((item, index) => {
                const ready = Boolean(complete[index]);
                item.classList.toggle('is-ready', ready);
                const detail = item.querySelector('[data-review-detail]');
                const state = item.querySelector('[data-review-state]');
                if (detail) detail.textContent = reviewDetails[index];
                if (state) state.textContent = ready ? 'Ready' : 'To do';
            });
            if (reviewStatus) {
                const ready = complete.slice(0, 3).every(Boolean);
                reviewStatus.classList.toggle('is-ready', ready);
                reviewStatus.classList.toggle('is-warning', !ready);
                reviewStatus.textContent = ready
                    ? 'Ready to save · All required information is complete.'
                    : `Missing information · ${!complete[0] ? 'Choose an audience before saving.' : !complete[1] ? 'Choose a category and scope before saving.' : 'Add a resource title, button label, and secure URL.'}`;
            }
            if (nextButton) nextButton.disabled = !complete[activeStep];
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
                heading?.focus({ preventScroll: true });
                window.scrollTo({ top: 0, behavior: "auto" });
            }
        }

        function validateCurrentStep() {
            if (activeStep === 0 && !stepReady(0)) {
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
        form.querySelectorAll('[data-review-edit]').forEach(link => link.addEventListener('click', event => {
            event.preventDefault();
            setStep(Number(link.dataset.reviewEdit), { focus: true });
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
