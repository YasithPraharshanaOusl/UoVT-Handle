(() => {
    const list = document.querySelector('[data-team-chat-messages]');
    if (!list) return;
    const status = document.querySelector('[data-team-chat-status]');
    const count = document.querySelector('[data-team-chat-count]');
    const textarea = document.querySelector('#teamMessage');
    const counter = document.querySelector('[data-team-chat-counter]');
    const csrfToken = document.querySelector('[name="_csrf"]')?.value || '';
    const activeConversation = list.dataset.teamChatConversation || 'general';
    let previous;
    let timer;

    function formatTime(value) {
        const date = new Date(value);
        return Number.isNaN(date.getTime())
            ? ''
            : date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    }

    function resizeComposer() {
        if (!textarea) return;
        textarea.style.height = 'auto';
        textarea.style.height = Math.min(120, Math.max(44, textarea.scrollHeight)) + 'px';
    }

    function updateCounter() {
        if (counter && textarea) counter.textContent = String(textarea.value.length);
        resizeComposer();
    }

    textarea?.addEventListener('input', updateCounter);
    textarea?.addEventListener('keydown', event => {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
            event.preventDefault();
            textarea.form?.requestSubmit();
        }
    });
    updateCounter();
    list.scrollTop = list.scrollHeight;

    function roleClass(role) {
        return String(role).toLowerCase().replace(/[^a-z0-9]+/g, '-');
    }

    function createMessageActions(message) {
        if (!message.can_edit && !message.can_delete) return null;
        const details = document.createElement('details');
        details.className = 'team-chat-message-menu';
        const summary = document.createElement('summary');
        summary.setAttribute('aria-label', 'Message actions');
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        for (const cx of ['5', '12', '19']) {
            const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
            circle.setAttribute('cx', cx);
            circle.setAttribute('cy', '12');
            circle.setAttribute('r', '1');
            svg.append(circle);
        }
        summary.append(svg);
        const actions = document.createElement('div');
        if (message.can_edit) {
            const edit = document.createElement('button');
            edit.type = 'button';
            edit.dataset.teamChatEdit = '';
            edit.textContent = 'Edit';
            actions.append(edit);
        }
        if (message.can_delete) {
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.dataset.teamChatDelete = '';
            remove.textContent = 'Delete';
            actions.append(remove);
        }
        details.append(summary, actions);
        return details;
    }

    function appendMessage(message) {
        const roleKey = message.sender_role_key || message.sender_role;
        const row = document.createElement('li');
        row.className = 'team-chat-message ' + (message.mine ? 'is-mine ' : '') + 'is-' + roleClass(roleKey);
        row.dataset.teamChatMessage = '';
        row.dataset.messageId = String(message.id);
        row.dataset.messageConversation = message.conversation_key || activeConversation;
        row.dataset.messageBody = message.body;
        row.dataset.messageUpdated = message.updated_at || '';

        if (!message.mine) {
            const avatar = document.createElement('span');
            avatar.className = 'team-chat-avatar';
            avatar.setAttribute('aria-hidden', 'true');
            avatar.textContent = String(roleKey || '?').charAt(0).toUpperCase();
            row.append(avatar);
        }

        const card = document.createElement('article');
        card.className = 'team-chat-message-card';
        const header = document.createElement('header');
        const author = document.createElement('span');
        const name = document.createElement('strong');
        name.textContent = message.mine ? 'You' : message.sender_name;
        const role = document.createElement('small');
        role.textContent = message.sender_role;
        author.append(name, role);
        header.append(author);

        const date = new Date(message.created_at);
        if (!Number.isNaN(date.getTime())) {
            const time = document.createElement('time');
            time.dateTime = date.toISOString();
            time.textContent = formatTime(message.created_at);
            header.append(time);
        }

        const body = document.createElement('p');
        body.textContent = message.body;
        card.append(header, body);

        if (message.updated_at) {
            const edited = document.createElement('span');
            edited.className = 'team-chat-message-edited';
            edited.textContent = 'edited';
            card.append(edited);
        }

        const actions = createMessageActions(message);
        if (actions) card.append(actions);
        row.append(card);
        return row;
    }

    function emptyState() {
        const empty = document.createElement('li');
        empty.className = 'team-chat-empty';
        empty.dataset.teamChatEmpty = '';
        const icon = document.createElement('span');
        icon.setAttribute('aria-hidden', 'true');
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', 'M21 11.5a8.5 8.5 0 0 1-9 8.5 9.6 9.6 0 0 1-4-.8L3 21l1.8-4A8.4 8.4 0 0 1 3 11.5 8.5 8.5 0 0 1 12 3a8.5 8.5 0 0 1 9 8.5Z');
        const dots = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        dots.setAttribute('d', 'M8 12h.01M12 12h.01M16 12h.01');
        svg.append(path, dots);
        icon.append(svg);
        const title = document.createElement('strong');
        title.textContent = 'No messages yet';
        const copy = document.createElement('p');
        copy.textContent = 'Start the conversation with an update or question.';
        empty.append(icon, title, copy);
        return empty;
    }

    function showMessageError(card, error) {
        let alert = card.querySelector('[data-team-chat-message-error]');
        if (!alert) {
            alert = document.createElement('p');
            alert.className = 'team-chat-message-error';
            alert.dataset.teamChatMessageError = '';
            alert.setAttribute('role', 'alert');
            card.append(alert);
        }
        alert.textContent = error.message;
    }

    async function fetchAction(payload) {
        const params = new URLSearchParams({ _csrf: csrfToken, conversation: activeConversation, ...payload });
        const response = await fetch('/team/chat', {
            method: 'POST',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { Accept: 'application/json' },
            body: params
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'The message action could not be completed.');
        return data;
    }

    function startEdit(row) {
        const card = row.querySelector('.team-chat-message-card');
        if (!card) return;
        const messageText = card.querySelector('p');
        if (!messageText) return;
        const original = messageText.textContent;
        const form = document.createElement('form');
        form.className = 'team-chat-edit-form';
        form.dataset.teamChatEditForm = '';
        const textarea = document.createElement('textarea');
        textarea.name = 'body';
        textarea.maxLength = 2000;
        textarea.value = original;
        textarea.setAttribute('aria-label', 'Edit message');
        const actions = document.createElement('div');
        actions.className = 'team-chat-edit-form-actions';
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.textContent = 'Cancel';
        const save = document.createElement('button');
        save.type = 'submit';
        save.textContent = 'Save';
        actions.append(cancel, save);
        form.append(textarea, actions);
        messageText.replaceWith(form);
        textarea.focus();
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);

        cancel.addEventListener('click', () => form.replaceWith(messageText));
        textarea.addEventListener('keydown', event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
                event.preventDefault();
                form.requestSubmit();
            }
        });
        form.addEventListener('submit', async event => {
            event.preventDefault();
            const body = textarea.value.trim();
            if (!body) return;
            save.disabled = true;
            try {
                const data = await fetchAction({
                    action: 'edit',
                    id: row.dataset.messageId,
                    body
                });
                messageText.textContent = data.body;
                row.dataset.messageBody = data.body;
                row.dataset.messageUpdated = data.updated_at || '';
                form.replaceWith(messageText);
                let edited = card.querySelector('.team-chat-message-edited');
                if (!edited) {
                    edited = document.createElement('span');
                    edited.className = 'team-chat-message-edited';
                    edited.textContent = 'edited';
                    card.insertBefore(edited, card.querySelector('.team-chat-message-menu'));
                }
            } catch (error) {
                showMessageError(card, error);
            } finally {
                save.disabled = false;
            }
        });
    }

    async function deleteMessage(row) {
        if (!window.confirm('Delete this message?')) return;
        const card = row.querySelector('.team-chat-message-card');
        try {
            await fetchAction({ action: 'delete', id: row.dataset.messageId });
            await refresh();
        } catch (error) {
            showMessageError(card, error);
        }
    }

    async function clearAll() {
        if (!window.confirm('Clear every Team Chat message? This cannot be undone.')) return;
        try {
            await fetchAction({ action: 'clear' });
            await refresh();
        } catch (error) {
            if (status) status.textContent = error.message;
        }
    }

    function updateConversationSummaries(conversations) {
        document.querySelectorAll('[data-team-chat-conversation-key]').forEach(node => {
            const summary = conversations[node.dataset.teamChatConversationKey] || {};
            const preview = node.querySelector('[data-team-chat-preview]');
            const time = node.querySelector('[data-team-chat-preview-time]');
            const conversationCount = node.querySelector('[data-team-chat-conversation-count]');
            if (preview) preview.textContent = summary.latest ? summary.latest.body.replace(/\s+/g, ' ').slice(0, 72) : 'Start the conversation';
            if (time) time.textContent = summary.latest ? formatTime(summary.latest.created_at) : '';
            if (conversationCount) conversationCount.textContent = String(Number(summary.count) || 0);
        });
    }

    async function refresh() {
        if (document.hidden) return;
        try {
            const response = await fetch('/team/chat?view=messages&conversation=' + encodeURIComponent(activeConversation), {
                credentials: 'same-origin',
                cache: 'no-store',
                signal: AbortSignal.timeout(7000)
            });
            if (response.status === 401) {
                clearInterval(timer);
                if (status) status.textContent = 'Sign in again to continue.';
                return;
            }
            if (!response.ok) {
                if (status) status.textContent = 'Unable to refresh. Retrying…';
                return;
            }

            const { messages, conversations } = await response.json();
            const snapshot = JSON.stringify({ messages, conversations });
            if (snapshot === previous) return;
            previous = snapshot;
            const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
            const rows = messages.map(appendMessage);
            list.replaceChildren(...(rows.length ? rows : [emptyState()]));

            if (count) {
                const label = messages.length + (messages.length === 1 ? ' message' : ' messages');
                count.textContent = label;
                count.setAttribute('aria-label', label);
            }
            if (status) status.textContent = 'Live updates on';
            updateConversationSummaries(conversations || {});
            if (atBottom) list.scrollTop = list.scrollHeight;
        } catch {
            if (status) status.textContent = 'Connection interrupted. Retrying…';
        }
    }

    document.addEventListener('click', event => {
        const edit = event.target.closest('[data-team-chat-edit]');
        if (edit) {
            event.preventDefault();
            const row = edit.closest('[data-team-chat-message]');
            if (row) startEdit(row);
            return;
        }
        const remove = event.target.closest('[data-team-chat-delete]');
        if (remove) {
            event.preventDefault();
            const row = remove.closest('[data-team-chat-message]');
            if (row) deleteMessage(row);
            return;
        }
        const clear = event.target.closest('[data-team-chat-clear]');
        if (clear) {
            event.preventDefault();
            clearAll();
        }
    });

    refresh();
    timer = setInterval(refresh, 8000);
})();
