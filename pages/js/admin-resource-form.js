import { renderStudentCardPreview } from './admin-student-card-preview.js';

(() => {
    const form = document.getElementById('resourceForm');
    if (form) {
        const progress = form.querySelector('[data-form-progress]');
        const steps = [...form.querySelectorAll('.admin-step')];
        const count = progress?.querySelector('[data-progress-count]');
        const title = form.querySelector('#title');
        const category = form.querySelector('#pageClass');
        const periodKind = () => form.querySelector('[name="periodKind"]:checked')?.value || 'semester';
        const selectedAudience = () => form.querySelector('[name="visibilityMode"]:checked')?.value || '';

        function periodLabel() {
            const kind = periodKind();
            if (kind === 'programme') return 'Whole degree programme';
            const select = form.querySelector(kind === 'year' ? '#studyYear' : '#semNumber');
            return select?.selectedOptions[0]?.textContent || (kind === 'year' ? 'Study year' : 'Semester');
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
            text('[data-preview-meta]', `${categoryText} · ${periodLabel()}`);
            text('[data-preview-audience]', summary || 'Choose an audience to see who can access this.');
        }

        function stepReady(index) {
            if (index === 0) {
                const period = periodKind();
                return Boolean(category?.value)
                    && (period === 'programme'
                        || Boolean(form.querySelector(period === 'year' ? '#studyYear' : '#semNumber')?.value));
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
                if (index === complete.findIndex(value => !value)) item.querySelector('a').setAttribute('aria-current', 'step');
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
        }

        const refresh = () => { updatePreview(); updateProgress(); };
        form.addEventListener('input', refresh);
        form.addEventListener('change', refresh);
        refresh();
    }

})();
