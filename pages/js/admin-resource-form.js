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
            const previewBatch = form.querySelector('[data-preview-batch]');
            const previewLink = form.querySelector('[data-preview-link]');
            const summary = form.querySelector('#resourceSummary')?.textContent.trim() || '';

            text('[data-preview-title]', titleText);
            text('[data-preview-meta]', `${categoryText} · ${periodLabel()}`);
            text('[data-preview-type]', linkType?.selectedOptions[0]?.textContent || 'Resource');
            text('[data-preview-audience]', summary || 'Choose an audience to see who can access this.');
            if (previewBatch) {
                previewBatch.hidden = !batch;
                previewBatch.textContent = batch ? `Batch ${batch}` : '';
            }
            if (previewLink) {
                let host = '';
                try {
                    const parsed = new URL(urlValue);
                    if (parsed.protocol === 'https:') host = parsed.hostname;
                } catch {
                    host = '';
                }
                previewLink.textContent = label || (host ? `Open ${host}` : 'Link button preview');
                previewLink.classList.toggle('is-ready', Boolean(host));
            }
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
            const readyCount = complete.slice(0, 3).filter(Boolean).length;
            if (count) count.textContent = `${readyCount} of 3 steps ready`;
            progress.querySelectorAll('[data-progress-item]').forEach((item, index) => {
                const ready = complete[index];
                item.classList.toggle('is-ready', ready);
                item.querySelector('[data-progress-state]').textContent = ready ? 'Ready' : 'To do';
                if (index === complete.findIndex(value => !value)) item.querySelector('a').setAttribute('aria-current', 'step');
                else item.querySelector('a').removeAttribute('aria-current');
            });
        }

        const refresh = () => { updatePreview(); updateProgress(); };
        form.addEventListener('input', refresh);
        form.addEventListener('change', refresh);
        refresh();
    }

})();
