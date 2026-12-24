(() => {
    const workspace = document.getElementById('management-workspace');
    const apiBase = workspace ? '/team/management/api/representatives' : '/team/admin/api/representatives';
    const csrfToken = workspace?.dataset.csrfToken || '';
    const notice = document.querySelector('[data-admin-rep-notice]');
    const sections = [...document.querySelectorAll('.rep-admin-section')];
    const tabs = [...document.querySelectorAll('[data-rep-admin-tab]')];

    function selectSection(id, { focusTab = false, updateHistory = false, scroll = false } = {}) {
        const section = sections.find(item => item.id === id);
        if (!section) return false;
        sections.forEach(item => { item.hidden = item !== section; });
        tabs.forEach(tab => {
            const selected = tab.getAttribute('aria-controls') === id;
            tab.setAttribute('aria-selected', String(selected));
            tab.tabIndex = selected ? 0 : -1;
            if (selected) {
                if (focusTab) tab.focus();
                if (updateHistory) history.pushState(null, '', '#' + id);
            }
        });
        if (scroll) document.querySelector('.rep-admin-section-nav').scrollIntoView({ block: 'start', behavior: 'smooth' });
        return true;
    }

    function sectionFromHash() {
        const id = window.location.hash.slice(1);
        if (sections.some(section => section.id === id)) selectSection(id);
    }

    sectionFromHash();
    window.addEventListener('popstate', sectionFromHash);
    window.addEventListener('hashchange', sectionFromHash);

    document.querySelector('.rep-admin-section-nav')?.addEventListener('keydown', event => {
        const current = tabs.indexOf(event.target.closest('[data-rep-admin-tab]'));
        if (current < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === 'Home' ? 0
            : event.key === 'End' ? tabs.length - 1
                : (current + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
        selectSection(tabs[next].getAttribute('aria-controls'), { focusTab: true, updateHistory: true });
    });

    async function request(url, options = {}) {
        const response = await fetch(url, {
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}) },
            ...options
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'The request could not be completed.');
        return data;
    }

    function showNotice(message, isError = false) {
        if (!notice) return;
        notice.hidden = false;
        notice.textContent = message;
        notice.classList.toggle('error', isError);
    }

    async function review(url, decision, payload = {}, button = null) {
        if (button) button.disabled = true;
        try {
            await request(url, { method: 'POST', body: JSON.stringify({ ...payload, decision }) });
            window.location.reload();
        } catch (error) {
            showNotice(error.message, true);
            if (button) button.disabled = false;
        }
    }

    document.addEventListener('click', event => {
        const sectionLink = event.target.closest('a[href^="#representative-"]');
        if (sectionLink) {
            const id = sectionLink.getAttribute('href').slice(1);
            if (selectSection(id, { updateHistory: true, scroll: !sectionLink.matches('[data-rep-admin-tab]') })) {
                event.preventDefault();
                if (sectionLink.matches('[data-rep-admin-tab]')) sectionLink.focus();
            }
            if (!event.target.closest('[data-rep-admin-tab]')) return;
        }
        const requestButton = event.target.closest('[data-request-decision]');
        if (requestButton) {
            const card = requestButton.closest('.rep-admin-request-card');
            const name = card?.querySelector('.rep-admin-request-person h3')?.textContent || requestButton.dataset.username;
            const approving = requestButton.dataset.requestDecision === 'approve';
            const confirmation = approving
                ? `Grant ${name} representative access? They will be able to submit department videos and use Team Chat.`
                : `Decline ${name}'s representative access request? They will not be able to use the representative workspace.`;
            if (!window.confirm(confirmation)) return;
            review(apiBase + '/' + encodeURIComponent(requestButton.dataset.username) + '/request', requestButton.dataset.requestDecision, {}, requestButton);
            return;
        }
        const submissionButton = event.target.closest('[data-submission-decision]');
        if (submissionButton) {
            const approving = submissionButton.dataset.submissionDecision === 'approve';
            const title = submissionButton.closest('.rep-admin-video-card')?.querySelector('.rep-admin-video-main h3')?.textContent || 'this link';
            if (!window.confirm(approving
                ? `Approve and publish "${title}" to the learning library?`
                : `Request changes for "${title}"? The representative will receive your note.`)) return;
            const note = document.querySelector(`[data-review-note="${CSS.escape(submissionButton.dataset.id)}"]`);
            const audience = document.querySelector(`[data-review-audience="${CSS.escape(submissionButton.dataset.id)}"]`);
            review(apiBase + '/submissions/' + encodeURIComponent(submissionButton.dataset.id), submissionButton.dataset.submissionDecision, { note: note?.value || '', audience: audience?.value || 'requested' }, submissionButton);
        }
    });
})();
