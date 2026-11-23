    (() => {
        const screens = [...document.querySelectorAll('[data-screen]')];
        // One saved draft per form on this device. It lives out here because the submit handler clears it after a send.
        const draftKey = form => 'rep-draft-' + form.dataset.form;
        // The screens are one page, so the browser says nothing when one changes. A person who chose a screen lands on its heading, and a
        // screen reader hears its name; the page title follows too. (A screen opened by a reload or a shared link keeps focus where it is.)
        const navLabel = name => {
            const link = document.querySelector(`.rep-nav [data-view="${name}"]`);
            return link ? [...link.childNodes].filter(node => node.nodeType === 3).map(node => node.textContent).join('').trim() : '';
        };
        const announceScreen = (target, name) => {
            const label = navLabel(name);
            if (label) {
                const tail = document.title.split(' · ').slice(1).join(' · ');
                document.title = tail ? `${label} · ${tail}` : label;
                const live = document.querySelector('[data-screen-announce]');
                if (live) live.textContent = label;
            }
            const heading = target.querySelector('h1');
            if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
        };
        const show = (name, { scroll = true, focus = scroll } = {}) => {
            const target = screens.find(screen => screen.dataset.screen === name);
            if (!target) return;
            screens.forEach(screen => screen.classList.toggle('is-active', screen === target));
            // A new screen starts at the top, and its name is kept in the address so a reload or a shared link opens the same screen.
            if (scroll) window.scrollTo(0, 0);
            try { history.replaceState(null, '', name === 'dashboard' ? location.pathname + location.search : '#' + name); } catch { /* a locked-down browser: the screen still changes */ }
            const bell = document.querySelector('.rep-notification-button'), panel = document.querySelector('.rep-notifications');
            if (bell && panel) { bell.setAttribute('aria-expanded', 'false'); panel.hidden = true; }
            if (name === 'chat') markChatRead();
            if (focus) announceScreen(target, name);
            document.querySelectorAll('[data-view]').forEach(link => {
                if (link.matches('.rep-nav a, .rep-mobile-tabs a')) {
                    const selected = link.dataset.view === name;
                    link.classList.toggle('active', selected);
                    if (selected) link.setAttribute('aria-current', 'page');
                    else link.removeAttribute('aria-current');
                }
            });
        };
        // The Add resources screen has three tabs: One link, Many links, and the list of what was already sent.
        const setMode = name => {
            document.querySelectorAll('[data-send-mode]').forEach(tab => {
                const selected = tab.dataset.sendMode === name;
                tab.classList.toggle('active', selected);
                tab.setAttribute('aria-selected', String(selected));
            });
            document.querySelectorAll('[data-form="single"], [data-form="bulk"]').forEach(form => form.classList.toggle('is-hidden', form.dataset.form !== name));
            document.querySelector('[data-mine]')?.classList.toggle('is-hidden', name !== 'mine');
            // "Sending for <department>" describes where a new link goes; the list of old links does not need it.
            const scope = document.querySelector('.rep-dept-note');
            if (scope) scope.hidden = name === 'mine';
        };
        // The list script (representative-submissions.js) loads the list when it is told that the tab was opened.
        const openMine = (filter = 'all') => { setMode('mine'); document.dispatchEvent(new CustomEvent('rep:open-mine', { detail: { filter } })); };
        document.addEventListener('click', event => {
            const view = event.target.closest('[data-view]');
            if (view) { event.preventDefault(); show(view.dataset.view); if (view.dataset.sendOpen === 'mine') openMine(view.dataset.mineStart || 'all'); }
            const requestAccess = event.target.closest('[data-request-access]');
            if (requestAccess) submitRepresentativeRequest(requestAccess);
            const mode = event.target.closest('[data-send-mode]');
            if (mode) { if (mode.dataset.sendMode === 'mine') openMine('all'); else setMode(mode.dataset.sendMode); }
        });
        // The degree-course list belongs to the "selected degree courses" choice only: it is shown, and its boxes are sent, just then.
        function syncAudience(form) {
            const list = form.querySelector('[data-course-choices]');
            if (!list) return;
            const on = form.querySelector('input[name="audienceMode"]:checked')?.value === 'courses';
            list.hidden = !on;
            list.querySelectorAll('input').forEach(box => { box.disabled = !on; });
        }
        document.querySelectorAll('.rep-form').forEach(form => {
            syncAudience(form);
            form.addEventListener('change', event => { if (event.target.name === 'audienceMode') syncAudience(form); });
        });
        document.querySelectorAll('.rep-form').forEach(form => form.addEventListener('submit', async event => {
            event.preventDefault();
            const notice = form.querySelector('[data-form-notice]');
            const submit = form.querySelector('[type="submit"]');
            const formData = new FormData(form);
            const data = Object.fromEntries(formData.entries());
            data.degreeCourseIds = formData.getAll('degreeCourseIds');
            const body = form.dataset.form === 'bulk' ? { ...data, mode: 'bulk' } : data;
            if (form.dataset.resendOf) body.resendOf = Number(form.dataset.resendOf);
            submit.disabled = true;
            notice.textContent = 'Sending for review…';
            notice.classList.add('visible');
            let sent = false;
            try {
                await apiRequest('/api/representative/submissions', { method: 'POST', body: JSON.stringify(body) });
                sent = true;
                form.querySelector('[data-success-state]').hidden = false;
                notice.textContent = '';
                try { localStorage.removeItem(draftKey(form)); } catch { /* storage blocked: nothing was saved either */ }
                launchCelebration();
                // A link sent again comes back to the list, so the old one visibly moves to "Sent again" (the reload fetches fresh counts).
                if (body.resendOf) { try { sessionStorage.setItem('rep-after-send', 'mine'); } catch { /* the page then reopens the form */ } }
                window.setTimeout(() => window.location.reload(), 1800);
            } catch (error) {
                notice.textContent = error.message;
            } finally {
                // After a successful send the button stays off until the page reloads: a second tap would send the same links again.
                if (!sent) submit.disabled = false;
            }
        }));
        const bulkInput = document.querySelector('[data-bulk-input]');
        bulkInput?.addEventListener('input', () => {
            const links = bulkInput.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
            document.querySelector('[data-bulk-count]').textContent = String(links.length);
        });
        document.querySelector('[data-chat-form]')?.addEventListener('submit', async event => {
            event.preventDefault();
            const input = event.currentTarget.elements.message, text = input.value.trim();
            if (!text) return;
            const submit = event.currentTarget.querySelector('[type="submit"]');
            const typing = document.querySelector('[data-typing]');
            submit.disabled = true;
            if (typing) typing.hidden = false;
            try {
                const data = await apiRequest('/api/representative/messages', {
                    method: 'POST',
                    body: JSON.stringify({ message: text })
                });
                appendMessage(data.message);
                input.value = '';
            } catch (error) {
                const notice = document.querySelector('[data-chat-notice]');
                notice.textContent = error.message;
                notice.classList.add('visible');
            } finally {
                submit.disabled = false;
                if (typing) typing.hidden = true;
            }
        });
        document.querySelectorAll('[data-chat-form] textarea').forEach(input => input.addEventListener('keydown', event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); input.form.requestSubmit(); }
        }));

        async function apiRequest(url, options = {}) {
            const response = await fetch(url, {
                credentials: 'same-origin',
                cache: 'no-store',
                headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
                ...options
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.error || 'The request could not be completed.');
            return data;
        }

        async function submitRepresentativeRequest(button) {
            const notice = document.querySelector('[data-form-notice]');
            button.disabled = true;
            notice.textContent = 'Sending your request to the admin team…';
            notice.classList.add('visible');
            try {
                await apiRequest('/api/representative/request', { method: 'POST', body: '{}' });
                notice.textContent = 'Your request was sent. This page will refresh with its status.';
                window.setTimeout(() => window.location.reload(), 900);
            } catch (error) {
                notice.textContent = error.message;
                button.disabled = false;
            }
        }

        // One calm note a day. It does not change by itself: text that moves on its own is hard to read and cannot be paused.
        const quotes = [
            'Small steps every day lead to lovely things.',
            'Your kindness makes learning feel more connected.',
            'A little knowledge shared can go a long way.',
            'You are helping someone feel a little less alone in learning.'
        ];
        const quoteElement = document.querySelector('[data-quote]');
        if (quoteElement) quoteElement.textContent = quotes[Math.floor(Date.now() / 86400000) % quotes.length];
        // A button with data-jump scrolls to a block on the same screen (for example the list of submissions).
        document.addEventListener('click', event => {
            const jump = event.target.closest('[data-jump]');
            const target = jump && document.getElementById(jump.dataset.jump);
            if (!target) return;
            target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
            target.focus({ preventScroll: true });
        });
        const now = new Date();
        const hour = now.getHours();
        const greeting = document.querySelector('[data-greeting]');
        const today = document.querySelector('[data-today]');
        if (greeting) greeting.textContent = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
        if (today) today.textContent = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(now).toUpperCase();

        const counters = document.querySelectorAll('[data-count]');
        if (matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
            counters.forEach(counter => { counter.textContent = Number(counter.dataset.count).toLocaleString(); });
        } else {
            const observer = new IntersectionObserver(entries => entries.forEach(entry => {
                if (!entry.isIntersecting) return;
                const element = entry.target, target = Number(element.dataset.count), start = performance.now(), duration = 950;
                const tick = time => {
                    const progress = Math.min(1, (time - start) / duration);
                    element.textContent = Math.round(target * (1 - Math.pow(1 - progress, 3))).toLocaleString();
                    if (progress < 1) requestAnimationFrame(tick);
                };
                requestAnimationFrame(tick);
                observer.unobserve(element);
            }), { threshold: .35 });
            counters.forEach(counter => observer.observe(counter));
        }

        const notificationButton = document.querySelector('.rep-notification-button');
        const notifications = document.querySelector('.rep-notifications');
        notificationButton?.addEventListener('click', () => {
            const open = notificationButton.getAttribute('aria-expanded') !== 'true';
            notificationButton.setAttribute('aria-expanded', String(open));
            notifications.hidden = !open;
        });
        document.querySelector('.rep-notifications-close')?.addEventListener('click', () => {
            notificationButton.setAttribute('aria-expanded', 'false');
            notifications.hidden = true;
            notificationButton.focus();
        });
        // "Mark all read" is saved on the account, so the count is gone on every device, not just in this tab.
        const readButton = document.querySelector('[data-bell-read]');
        readButton?.addEventListener('click', async () => {
            const status = document.querySelector('[data-bell-status]');
            readButton.disabled = true;
            try {
                await fetch('/api/representative/updates/read', { method: 'POST', cache: 'no-store', credentials: 'same-origin', headers: { Accept: 'application/json' } })
                    .then(response => { if (!response.ok) throw new Error(); });
            } catch {
                readButton.disabled = false;
                if (status) status.textContent = 'The updates could not be marked as read. Please try again.';
                return;
            }
            notifications.querySelectorAll('.rep-update.is-unread').forEach(item => {
                item.classList.remove('is-unread');
                item.querySelectorAll('.rep-update-dot, .sr-only').forEach(node => node.remove());
            });
            const count = document.querySelector('[data-bell-count]');
            if (count) count.hidden = true;
            notificationButton.setAttribute('aria-label', 'Notifications');
            readButton.hidden = true;
            readButton.disabled = false;
            if (status) status.textContent = 'All updates are marked as read.';
            notifications.querySelector('.rep-notifications-close')?.focus();
        });
        document.addEventListener('keydown', event => {
            if (event.key !== 'Escape' || !notificationButton || notifications.hidden) return;
            notificationButton.setAttribute('aria-expanded', 'false');
            notifications.hidden = true;
            notificationButton.focus();
        });
        document.addEventListener('click', event => {
            if (notificationButton && !event.target.closest('.rep-notification-wrap')) {
                notificationButton.setAttribute('aria-expanded', 'false');
                notifications.hidden = true;
            }
        });

        const isSupportedUrl = value => {
            try { return new URL(value).protocol === 'https:'; } catch { return false; }
        };
        // The link type that fits an address (only a suggestion: the representative can change it).
        const guessType = value => {
            try {
                const host = new URL(value).hostname.toLowerCase();
                if (host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com')) return 'yt';
                if (host === 't.me' || host === 'telegram.me' || host.endsWith('.t.me')) return 'telegram';
                if (host === 'chat.whatsapp.com' || host === 'wa.me' || host === 'whatsapp.com') return 'whatsapp';
                if (host === 'drive.google.com' || host === 'docs.google.com') return 'drive';
            } catch { /* not a link yet */ }
            return null;
        };
        // Bulk lines are "https://link" or "Button label | https://link": the link is the part after the bar.
        const lineUrl = line => { const bar = line.indexOf('|'); return bar > 0 && !/^https?:/i.test(line.slice(0, bar).trim()) ? line.slice(bar + 1).trim() : line; };
        const singleForm = document.querySelector('[data-form="single"]');
        if (singleForm) {
        const videoUrl = singleForm.elements.url;
        const videoTitle = singleForm.elements.title;
        const preview = document.querySelector('[data-video-preview]');
        const feedback = document.querySelector('[data-url-feedback]');
        const youtubeId = value => {
            try {
                const parsed = new URL(value), host = parsed.hostname.toLowerCase();
                if (host === 'youtu.be') return parsed.pathname.slice(1).split('/')[0];
                if (host.endsWith('youtube.com') || host === 'youtube.com') {
                    if (parsed.pathname === '/watch') return parsed.searchParams.get('v');
                    const parts = parsed.pathname.split('/').filter(Boolean);
                    return ['embed', 'shorts', 'live'].includes(parts[0]) ? parts[1] : null;
                }
            } catch { return null; }
            return null;
        };
        const updateVideoPreview = () => {
            const value = videoUrl.value.trim();
            videoUrl.setCustomValidity(value && !isSupportedUrl(value) ? 'Add a full link that starts with https://' : '');
            if (!value) {
                feedback.textContent = '';
                feedback.className = 'rep-url-feedback';
                preview.hidden = true;
                return;
            }
            if (!isSupportedUrl(value)) {
                feedback.textContent = 'The link must start with https://';
                feedback.className = 'rep-url-feedback invalid';
                preview.hidden = true;
                return;
            }
            feedback.textContent = 'That link looks good.';
            feedback.className = 'rep-url-feedback valid';
            preview.hidden = false;
            const id = youtubeId(value);
            const image = preview.querySelector('[data-video-thumbnail]');
            const thumb = preview.querySelector('.rep-video-thumb');
            if (id) {
                thumb.classList.add('is-loading');
                image.onload = () => thumb.classList.remove('is-loading');
                image.onerror = () => {
                    thumb.classList.remove('is-loading');
                    image.hidden = true;
                };
                image.src = 'https://img.youtube.com/vi/' + encodeURIComponent(id) + '/hqdefault.jpg';
                if (image.complete) thumb.classList.remove('is-loading');
                image.alt = 'Thumbnail for ' + (videoTitle.value.trim() || 'your YouTube video');
                image.hidden = false;
                thumb.classList.remove('is-drive');
                preview.querySelector('[data-video-host]').textContent = 'YouTube';
            } else {
                image.removeAttribute('src');
                image.alt = '';
                image.hidden = true;
                thumb.classList.add('is-drive');
                preview.querySelector('[data-video-host]').textContent = new URL(value).hostname;
            }
            preview.querySelector('[data-video-title]').textContent = videoTitle.value.trim() || 'Your link';
        };
        const typeSelect = singleForm.elements.linkType;
        let typeTouched = false;
        typeSelect?.addEventListener('change', () => { typeTouched = true; hintLabel(); });
        const hints = { yt: 'YouTube Playlist 1', telegram: 'Telegram group', drive: 'Notes (Google Drive)', whatsapp: 'WhatsApp group', default: 'Open the link' };
        const hintLabel = () => { if (videoTitle && typeSelect) videoTitle.placeholder = hints[typeSelect.value] || ''; };
        videoUrl.addEventListener('input', () => {
            const guess = guessType(videoUrl.value.trim());
            if (guess && typeSelect && !typeTouched) { typeSelect.value = guess; hintLabel(); }
            updateVideoPreview();
        });
        videoTitle.addEventListener('input', updateVideoPreview);
        hintLabel();

        document.querySelectorAll('[data-form="single"], [data-form="bulk"]').forEach(form => {
            const saved = localStorage.getItem(draftKey(form));
            if (saved) {
                try {
                    const values = JSON.parse(saved);
                    if (values && typeof values === 'object' && !Array.isArray(values)) {
                        for (const field of form.elements) {
                            if (!field.name || !Object.hasOwn(values, field.name)) continue;
                            if (field.type === 'radio' || field.type === 'checkbox') field.checked = [].concat(values[field.name]).includes(field.value);
                            else field.value = values[field.name];
                        }
                        syncAudience(form);
                    }
                } catch (error) {
                    console.error('Could not restore the saved representative draft:', error);
                    localStorage.removeItem(draftKey(form));
                }
            }
            form.addEventListener('input', () => {
                const draft = {};
                for (const field of form.elements) {
                    if (!field.name) continue;
                    if (field.type === 'radio' || field.type === 'checkbox') { if (field.checked) draft[field.name] = [...(draft[field.name] || []), field.value]; }
                    else draft[field.name] = field.value;
                }
                localStorage.setItem(draftKey(form), JSON.stringify(draft));
            });
            form.addEventListener('reset', () => {
                localStorage.removeItem(draftKey(form));
                clearResend();
                setTimeout(() => {
                    form.querySelectorAll('[data-success-state]').forEach(item => { item.hidden = true; });
                    form.querySelectorAll('[data-form-notice]').forEach(item => { item.textContent = ''; item.classList.remove('visible'); });
                    syncAudience(form);
                    if (form === singleForm) updateVideoPreview();
                }, 0);
            });
        });
        updateVideoPreview();

        // "Send again" on a link that needed changes: the One link form opens with everything the representative sent before, and the
        // link is the first thing to look at. Only the form's data attribute remembers which link this replaces (a saved draft must not).
        const resendBox = singleForm.querySelector('[data-resend]');
        function clearResend() {
            delete singleForm.dataset.resendOf;
            if (resendBox) resendBox.hidden = true;
        }
        document.addEventListener('rep:send-again', event => {
            const item = event.detail || {};
            setMode('single');
            singleForm.reset();
            const set = (name, value) => { const field = singleForm.elements[name]; if (field && value !== undefined && value !== null) field.value = String(value); };
            set('category', item.category); set('semester', item.semester); set('course', item.course);
            set('title', item.title); set('note', item.note); set('batch', item.batch);
            videoUrl.value = item.url || '';
            videoUrl.dispatchEvent(new Event('input', { bubbles: true }));
            if (item.linkType && typeSelect) { typeSelect.value = item.linkType; typeSelect.dispatchEvent(new Event('change', { bubbles: true })); }
            const mode = ['own', 'courses', 'public'].includes(item.audienceMode) ? item.audienceMode : 'own';
            singleForm.querySelectorAll('input[name="audienceMode"]').forEach(radio => { radio.checked = radio.value === mode; });
            singleForm.querySelectorAll('input[name="degreeCourseIds"]').forEach(box => { box.checked = (item.degreeCourseIds || []).includes(Number(box.value)); });
            syncAudience(singleForm);
            singleForm.dispatchEvent(new Event('input', { bubbles: true }));
            singleForm.dataset.resendOf = String(item.id);
            if (resendBox) {
                resendBox.hidden = false;
                resendBox.querySelector('[data-resend-title]').textContent = item.title || 'your link';
                resendBox.querySelector('[data-resend-note]').textContent = item.adminNote ? 'Admin note: ' + item.adminNote : 'Check the link, then send it again.';
            }
            (resendBox || singleForm).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
            videoUrl.focus({ preventScroll: true });
        });
        singleForm.querySelector('[data-resend-cancel]')?.addEventListener('click', () => singleForm.reset());
        }

        const bulkResults = document.querySelector('[data-bulk-results]');
        const updateBulkValidation = () => {
            const lines = bulkInput.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
            const results = lines.map(line => ({ line, valid: isSupportedUrl(lineUrl(line)) }));
            document.querySelector('[data-bulk-count]').textContent = String(lines.length);
            document.querySelector('[data-bulk-valid]').textContent = String(results.filter(item => item.valid).length);
            document.querySelector('[data-bulk-invalid]').textContent = String(results.filter(item => !item.valid).length);
            bulkResults.replaceChildren();
            results.slice(0, 50).forEach(item => {
                const row = document.createElement('div'), label = document.createElement('span'), status = document.createElement('strong');
                row.className = 'rep-bulk-result ' + (item.valid ? 'is-valid' : 'is-invalid');
                label.textContent = item.line;
                status.textContent = item.valid ? 'Looks good' : 'Check link';
                row.append(label, status);
                bulkResults.append(row);
            });
        };
        if (bulkInput) {
            bulkInput.addEventListener('input', updateBulkValidation);
            updateBulkValidation();
        }

        function launchCelebration() {
            const layer = document.querySelector('[data-confetti]');
            layer.replaceChildren();
            const colors = ['#C084FC', '#F472B6', '#FFB88C', '#8FE3C6', '#A5D8FF'];
            for (let index = 0; index < 28; index++) {
                const piece = document.createElement('i');
                piece.style.setProperty('--piece-x', Math.round(Math.random() * 100) + 'vw');
                piece.style.setProperty('--piece-delay', Math.round(Math.random() * 450) + 'ms');
                piece.style.setProperty('--piece-color', colors[index % colors.length]);
                piece.className = index % 4 === 0 ? 'is-heart' : '';
                layer.append(piece);
            }
            layer.classList.remove('is-celebrating');
            void layer.offsetWidth;
            layer.classList.add('is-celebrating');
            setTimeout(() => layer.classList.remove('is-celebrating'), 2200);
        }

        function appendMessage(messageData) {
            const messages = document.querySelector('[data-messages]');
            messages.querySelector('.rep-empty-state')?.remove();
            const row = document.createElement('div'), bubble = document.createElement('div');
            const mine = messageData.sender_role === 'representative';
            row.className = 'rep-message-row' + (mine ? ' mine' : '');
            if (messageData.id) row.dataset.messageId = String(messageData.id);
            if (!mine) {
                const avatar = document.createElement('span');
                avatar.className = 'rep-chat-avatar tiny';
                avatar.textContent = 'U';
                row.append(avatar);
            }
            bubble.className = 'rep-message ' + (mine ? 'sent' : 'received');
            const meta = document.createElement('small'), message = document.createElement('p');
            meta.textContent = (mine ? 'You' : messageData.sender_name) + ' ';
            const time = document.createElement('time');
            time.textContent = new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' }).format(new Date(messageData.created_at));
            meta.append(time);
            message.textContent = messageData.body;
            bubble.append(meta, message);
            row.append(bubble);
            if (mine) {
                const seen = document.createElement('span');
                seen.className = 'rep-message-seen';
                const checks = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                checks.setAttribute('viewBox', '0 0 24 24');
                checks.setAttribute('aria-hidden', 'true');
                const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                path.setAttribute('d', 'm3 12 4 4L17 6m-7 4 4 4 7-8');
                checks.append(path);
                seen.append(checks, document.createTextNode(messageData.admin_read_at ? 'Seen by admin' : 'Sent'));
                row.append(seen);
            }
            // Older messages that arrive late (a long conversation) are placed by their number, so the order always stays right.
            const id = Number(messageData.id) || 0;
            const later = id ? [...messages.querySelectorAll('.rep-message-row[data-message-id]')].find(item => Number(item.dataset.messageId) > id) : null;
            if (later) later.before(row); else messages.append(row);
            messages.scrollTop = messages.scrollHeight;
        }
        document.querySelectorAll('[data-quick-reply]').forEach(button => button.addEventListener('click', () => {
            const form = document.querySelector('[data-chat-form]');
            form.elements.message.value = button.dataset.quickReply;
            form.requestSubmit();
        }));

        const submissionTable = document.querySelector('.rep-table');
        const emptySubmissions = document.querySelector('.rep-empty-state');
        if (submissionTable && emptySubmissions) {
            const hasSubmissions = submissionTable.querySelectorAll('tbody tr').length > 0;
            submissionTable.hidden = !hasSubmissions;
            emptySubmissions.hidden = hasSubmissions;
            document.querySelector('.rep-mobile-viewall').hidden = !hasSubmissions;
        }
        const chatMessages = document.querySelector('[data-messages]');
        const chatOnScreen = () => document.querySelector('[data-screen="chat"]')?.classList.contains('is-active') === true;
        // Add the messages that are not on the page yet and refresh the "Seen by admin" line of the ones that are.
        function syncMessages(list) {
            (Array.isArray(list) ? list : []).forEach(message => {
                const existing = chatMessages.querySelector(`[data-message-id="${Number(message.id)}"]`);
                if (!existing) return appendMessage(message);
                const seen = existing.querySelector('.rep-message-seen');
                if (seen) seen.lastChild.textContent = message.admin_read_at ? 'Seen by admin' : 'Sent';
            });
        }
        // Admin messages count as read only when the chat is really open (not while the representative is on another screen).
        let markingRead = false;
        async function markChatRead() {
            if (markingRead || !chatMessages) return;
            markingRead = true;
            try {
                syncMessages((await apiRequest('/api/representative/messages?after=0&read=1')).messages);
                document.querySelectorAll('.rep-nav a[data-view="chat"] > i').forEach(dot => dot.remove());
                document.querySelectorAll('[data-unread-count]').forEach(count => { count.dataset.count = '0'; count.textContent = '0'; });
            } catch (error) {
                console.error('Could not mark the admin messages as read:', error);
            } finally {
                markingRead = false;
            }
        }
        if (chatMessages) {
            const pollMessages = async () => {
                if (document.hidden) return;
                try {
                    if (chatOnScreen()) await markChatRead();
                    else syncMessages((await apiRequest('/api/representative/messages?after=0')).messages);
                } catch (error) {
                    console.error('Could not refresh representative chat:', error);
                    const notice = document.querySelector('[data-chat-notice]');
                    notice.textContent = error.message;
                    notice.classList.add('visible');
                }
            };
            window.setInterval(pollMessages, 15000);
        }
        // A reload, or a link ending in #send or #chat, opens that screen.
        const startScreen = decodeURIComponent(location.hash.slice(1));
        if (startScreen && startScreen !== 'dashboard') show(startScreen, { scroll: false });
        try {
            if (sessionStorage.getItem('rep-after-send') === 'mine') { sessionStorage.removeItem('rep-after-send'); show('send', { scroll: false }); openMine('all'); }
        } catch { /* no session storage: the form simply opens as usual */ }
    })();
