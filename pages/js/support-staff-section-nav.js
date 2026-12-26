/* Support-staff page navigation.
   On /team/support/staff each section is a separate in-shell view: switching views
   updates the URL and browser history without requesting the page again.
   Admin support uses the same view navigation. */
(() => {
    const navs = document.querySelectorAll('[data-section-nav]');
    if (!navs.length) return;

    navs.forEach(nav => {
        const links = Array.from(nav.querySelectorAll('a[href^="#"]'));
        const viewRoot = document.querySelector('[data-section-views]');

        if (viewRoot) {
            const views = Array.from(viewRoot.querySelectorAll('[data-staff-view][id]'));
            const viewsById = new Map(views.map(view => [view.id, view]));
            const linksById = new Map(
                links.map(link => [link.getAttribute('href').slice(1), link])
            );
            const defaultView = views.find(view => view.classList.contains('is-active')) || views[0];
            if (!defaultView) return;

            let activeId = '';

            const setActiveView = (id, options = {}) => {
                const target = viewsById.get(id) || defaultView;
                const nextId = target.id;
                const changed = activeId !== nextId;

                views.forEach(view => {
                    const active = view === target;
                    view.hidden = !active;
                    view.classList.toggle('is-active', active);
                });

                linksById.forEach((link, linkId) => {
                    const active = linkId === nextId;
                    link.classList.toggle('is-current', active);
                    if (active) link.setAttribute('aria-current', 'page');
                    else link.removeAttribute('aria-current');
                });

                activeId = nextId;

                if (options.updateUrl && window.location.hash !== '#' + nextId) {
                    const nextUrl = window.location.pathname + window.location.search + '#' + nextId;
                    window.history.pushState({ supportStaffView: nextId }, '', nextUrl);
                }

                if (changed && options.scrollToTop !== false) {
                    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
                }
            };

            const readHash = () => {
                let id;
                try { id = decodeURIComponent(window.location.hash.slice(1)); } catch { id = ''; }
                if (viewsById.has(id)) {
                    setActiveView(id, { scrollToTop: true });
                    return;
                }

                setActiveView(defaultView.id, { scrollToTop: false });
                if (window.location.hash) {
                    const cleanUrl = window.location.pathname + window.location.search + '#' + defaultView.id;
                    window.history.replaceState({ supportStaffView: defaultView.id }, '', cleanUrl);
                }
            };

            // Intercept only links that point to one of the five page views.
            // Other anchors (for example, "View All" inside Approval) keep normal behaviour.
            document.addEventListener('click', event => {
                const link = event.target.closest('a[href^="#"]');
                if (!link) return;
                const id = link.getAttribute('href').slice(1);
                if (!viewsById.has(id)) return;

                event.preventDefault();
                setActiveView(id, { updateUrl: true, scrollToTop: true });
            });

            window.addEventListener('popstate', readHash);
            window.addEventListener('hashchange', readHash);
            readHash();
            return;
        }

        // Other pages that reuse this script retain their original anchor-scroll tabs.
        const sections = links.map(link => {
            const id = link.getAttribute('href').slice(1);
            return { link, section: id ? document.getElementById(id) : null };
        }).filter(item => item.section);

        if (!sections.length) return;

        const activate = current => {
            sections.forEach(item => {
                const selected = item === current;
                item.link.classList.toggle('is-current', selected);
                if (selected) item.link.setAttribute('aria-current', 'page');
                else item.link.removeAttribute('aria-current');
            });
        };

        let framePending = false;
        const updateFromScroll = () => {
            const topbar = document.querySelector('.admin-topbar');
            const topbarHeight = topbar ? topbar.getBoundingClientRect().height : 0;
            const marker = window.scrollY + Math.max(104, topbarHeight + 30);
            let current = sections[0];

            for (const item of sections) {
                if (item.section.getBoundingClientRect().top + window.scrollY <= marker) current = item;
                else break;
            }

            if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 8) {
                current = sections[sections.length - 1];
            }
            activate(current);
        };

        const scheduleUpdate = () => {
            if (framePending) return;
            framePending = true;
            window.requestAnimationFrame(() => {
                framePending = false;
                updateFromScroll();
            });
        };

        sections.forEach(item => {
            item.link.addEventListener('click', () => activate(item));
        });
        window.addEventListener('scroll', scheduleUpdate, { passive: true });
        window.addEventListener('resize', scheduleUpdate);
        window.addEventListener('hashchange', scheduleUpdate);
        updateFromScroll();
    });
})();
