(() => {
    const workspace = document.getElementById('management-workspace');
    const apiBase = workspace ? '/team/management/api/representatives' : '/team/admin/api/representatives';
    const csrfToken = workspace?.dataset.csrfToken || '';
    const notice = document.querySelector('[data-admin-rep-notice]');
    const thread = document.querySelector('[data-admin-thread]');
    const form = document.querySelector('[data-admin-chat-form]');
    const messageInput = form.elements.message;
    const messageLength = document.querySelector('[data-message-length]');
    const sections = [...document.querySelectorAll('.rep-admin-section')];
    const tabs = [...document.querySelectorAll('[data-rep-admin-tab]')];
    let activeUsername = '';
    let conversationLoad = 0;
    const clearChatButton = document.querySelector('[data-clear-chat]');
    if (clearChatButton) clearChatButton.disabled = true;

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

    document.querySelector('.rep-admin-section-nav').addEventListener('keydown', event => {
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
                ? `Grant ${name} representative access? They will be able to submit department videos and message the admin team.`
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
            return;
        }
        const conversation = event.target.closest('[data-conversation]');
        if (conversation) {
            document.querySelectorAll('[data-conversation]').forEach(item => item.setAttribute('aria-pressed', String(item === conversation)));
            const title = document.querySelector('[data-thread-title]');
            const subtitle = document.querySelector('[data-thread-subtitle]');
            const avatar = document.querySelector('[data-thread-avatar]');
            if (title) title.textContent = conversation.querySelector('strong')?.textContent || 'Representative conversation';
            if (subtitle) subtitle.textContent = conversation.querySelector('small')?.textContent || '';
            if (avatar) avatar.textContent = conversation.querySelector('.rep-admin-avatar')?.textContent || '?';
            if (clearChatButton) clearChatButton.disabled = false;
            loadConversation(conversation.dataset.conversation);
        }
    });

    async function loadConversation(username) {
        const loadId = ++conversationLoad;
        activeUsername = username;
        messageInput.disabled = false;
        form.querySelector('button').disabled = false;
        thread.classList.add('is-loading');
        thread.innerHTML = '<div class="rep-admin-message-skeleton" aria-label="Loading messages"><i></i><i></i><i></i></div>';
        try {
            const data = await request(apiBase + '/' + encodeURIComponent(username) + '/messages');
            if (loadId !== conversationLoad) return;
            thread.replaceChildren();
            thread.classList.remove('is-loading');
            if (!data.messages.length) {
                const empty = document.createElement('div');
                empty.className = 'rep-admin-thread-welcome is-empty';
                const symbol = document.createElement('span');
                symbol.setAttribute('aria-hidden', 'true');
                symbol.textContent = '♡';
                const title = document.createElement('strong');
                title.textContent = 'Start a helpful conversation';
                const description = document.createElement('p');
                description.textContent = 'Send a note or check in with this representative.';
                empty.append(symbol, title, description);
                thread.append(empty);
                return;
            }
            data.messages.forEach(message => {
                const row = document.createElement('article');
                row.className = 'rep-admin-message ' + (message.sender_role === 'admin' ? 'is-admin' : '');
                const avatar = document.createElement('span');
                avatar.className = 'rep-admin-message-avatar';
                avatar.setAttribute('aria-hidden', 'true');
                avatar.textContent = String(message.sender_name || '?').trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase();
                const bubble = document.createElement('div');
                bubble.className = 'rep-admin-message-bubble';
                const meta = document.createElement('div');
                meta.className = 'rep-admin-message-meta';
                const author = document.createElement('strong');
                author.textContent = message.sender_name;
                const body = document.createElement('p');
                body.textContent = message.body;
                const time = document.createElement('time');
                time.textContent = new Date(message.created_at).toLocaleString();
                meta.append(author, time);
                bubble.append(meta, body);
                if (message.sender_role === 'admin') row.append(bubble);
                else row.append(avatar, bubble);
                thread.append(row);
            });
            thread.scrollTop = thread.scrollHeight;
        } catch (error) {
            if (loadId !== conversationLoad) return;
            thread.textContent = error.message;
            thread.classList.remove('is-loading');
            const subtitle = document.querySelector('[data-thread-subtitle]');
            if (subtitle) subtitle.textContent = 'Could not load messages';
        }
    }

    messageInput.addEventListener('input', () => {
        if (messageLength) messageLength.textContent = messageInput.value.length.toLocaleString() + ' / 1,000';
    });
    messageInput.addEventListener('keydown', event => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) form.requestSubmit();
    });

    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (!activeUsername) return showNotice('Select a representative before replying.', true);
        const message = messageInput.value.trim();
        if (!message) return;
        try {
            await request(apiBase + '/' + encodeURIComponent(activeUsername) + '/messages', {
                method: 'POST',
                body: JSON.stringify({ message })
            });
            messageInput.value = '';
            await loadConversation(activeUsername);
            showNotice('Reply sent.');
        } catch (error) {
            showNotice(error.message, true);
        }
    });

    // Admin-only: delete this representative's whole conversation.
    document.querySelector('[data-clear-chat]')?.addEventListener('click', async () => {
        if (!activeUsername) return showNotice('Select a representative first.', true);
        if (!window.confirm('Delete every message in this conversation? This cannot be undone.')) return;
        try {
            const data = await request(apiBase + '/' + encodeURIComponent(activeUsername) + '/messages', { method: 'DELETE' });
            await loadConversation(activeUsername);
            showNotice('Chat cleared (' + data.removed + ' messages removed).');
        } catch (error) {
            showNotice(error.message, true);
        }
    });
})();
