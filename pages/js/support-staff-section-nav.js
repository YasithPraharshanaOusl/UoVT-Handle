/* Keeps the section navigator in sync with the visible support-staff section.
   Shared top navigation is not touched; this only controls in-page links. */
(() => {
    const navs = document.querySelectorAll('[data-section-nav]');
    if (!navs.length) return;

    navs.forEach(nav => {
        const links = Array.from(nav.querySelectorAll('a[href^="#"]'));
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
