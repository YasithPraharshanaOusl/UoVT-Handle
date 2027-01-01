// Enhance the native selects on demand. If this script fails, the original controls still work.
window.ullmsDisplayPanel = (() => {
    function prepare() {
        if (document.querySelector('link[data-display-panel]')) return;
        const link = document.createElement('link');
        link.dataset.displayPanel = '';
        link.rel = 'stylesheet';
        link.href = '/css/display-panel.css?v=' + encodeURIComponent(document.documentElement.dataset.appVersion || 'dev');
        link.addEventListener('error', () => link.remove());
        document.head.append(link);
    }
    function buildChoiceControls(panel, themeSelect, sizeSelect, setThemeMenu, syncChoiceControls) {
        const themeRow = themeSelect.closest('label');
        const sizeRow = sizeSelect.closest('label');
        // Keep the existing selects as the source of truth. Move the labels and selects
        // into accessible groups before creating buttons; never nest buttons in labels.
        function asGroup(row, name) {
            const group = document.createElement('div');
            group.className = row.className;
            group.setAttribute('role', 'group');
            group.setAttribute('aria-label', name);
            group.append(...row.childNodes);
            row.replaceWith(group);
            return group;
        }
        const themeGroup = asGroup(themeRow, 'Theme');
        const sizeGroup = asGroup(sizeRow, 'Text size');
        themeGroup.classList.add('site-pref-theme-row');
        panel.querySelector('.site-pref-style-row').before(themeGroup);
        const menu = document.createElement('div');
        menu.className = 'site-pref-theme-menu';
        menu.id = 'sitePrefThemeMenu';
        menu.setAttribute('role', 'group');
        menu.setAttribute('aria-label', 'Choose theme');
        menu.hidden = true;
        const themeButton = document.createElement('button');
        themeButton.type = 'button';
        themeButton.className = 'site-pref-theme-trigger';
        themeButton.setAttribute('aria-label', 'Choose theme');
        themeButton.setAttribute('aria-expanded', 'false');
        themeButton.setAttribute('aria-controls', menu.id);
        themeButton.innerHTML = '<span class="site-pref-swatch" aria-hidden="true"></span><span data-pref-theme-label></span><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m6 9 6 6 6-6"></path></svg>';
        for (const option of themeSelect.options) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'site-pref-theme-choice';
            button.dataset.prefTheme = option.value;
            const swatch = document.createElement('span');
            swatch.className = 'site-pref-swatch';
            swatch.dataset.swatch = option.value;
            swatch.setAttribute('aria-hidden', 'true');
            const label = document.createElement('span');
            label.textContent = option.textContent.split(' (')[0];
            button.append(swatch, label);
            button.setAttribute('aria-label', option.textContent);
            button.addEventListener('click', () => {
                themeSelect.value = option.value;
                themeSelect.dispatchEvent(new Event('change', { bubbles: true }));
                setThemeMenu(false);
                themeButton.focus();
            });
            menu.append(button);
        }
        themeButton.addEventListener('click', () => setThemeMenu(menu.hidden));
        themeGroup.append(themeButton);
        themeGroup.after(menu);
        themeSelect.hidden = true;
        const sizes = document.createElement('div');
        sizes.className = 'site-pref-sizes';
        for (const option of sizeSelect.options) {
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset.prefSize = option.value;
            button.setAttribute('aria-label', option.textContent);
            const sample = document.createElement('span');
            sample.className = 'site-pref-size-sample';
            sample.textContent = 'Aa';
            sample.setAttribute('aria-hidden', 'true');
            sample.setAttribute('data-no-translate', '');
            const label = document.createElement('span');
            label.textContent = option.value === 'xlarge' ? 'XL' : option.textContent;
            button.append(sample, label);
            button.addEventListener('click', () => {
                sizeSelect.value = option.value;
                sizeSelect.dispatchEvent(new Event('change', { bubbles: true }));
            });
            sizes.append(button);
        }
        sizeGroup.append(sizes);
        sizeSelect.hidden = true;
        syncChoiceControls();
    }

    function syncSeasonSettings(panel, activeOccasions, syncMusicControls) {
        const signature = activeOccasions.join(' ');
        const previous = panel.querySelector('.site-special-theme-settings');
        if (previous && previous.dataset.occasions === signature) {
            const effects = previous.querySelector('[data-festive-effects]');
            if (effects) effects.checked = !document.documentElement.classList.contains('festive-effects-off');
            syncMusicControls();
            return;
        }
        if (previous) previous.remove();
        if (activeOccasions.length) {
            const section = document.createElement('section');
            section.className = 'site-special-theme-settings';
            section.dataset.occasions = signature;
            section.setAttribute('aria-label', 'Special theme settings');
            section.innerHTML = '<p class="site-preference-title"></p><label class="site-special-theme-option site-pref-switch"><span>Visual effects</span><input type="checkbox" role="switch" data-festive-effects checked><span class="site-pref-switch-track" aria-hidden="true"></span></label>';
            section.querySelector('.site-preference-title').textContent = activeOccasions.includes('new-year') ? 'New Year' : 'Special theme';
            const effectsInput = section.querySelector('[data-festive-effects]');
            effectsInput.checked = !document.documentElement.classList.contains('festive-effects-off');
            effectsInput.addEventListener('change', () => {
                const enabled = effectsInput.checked;
                document.documentElement.classList.toggle('festive-effects-off', !enabled);
                try { localStorage.setItem('ullms-festive-effects', enabled ? 'on' : 'off'); } catch {}
                window.dispatchEvent(new CustomEvent('ullms:special-theme-effects', { detail: { enabled } }));
            });
            if (activeOccasions.includes('new-year')) {
                const music = document.createElement('div');
                music.className = 'site-pref-music-controls';
                music.innerHTML = '<label class="site-pref-switch"><span>New Year music</span><input type="checkbox" role="switch" data-pref-music disabled><span class="site-pref-switch-track" aria-hidden="true"></span></label><label class="site-pref-volume" hidden><span>Volume</span><input type="range" min="0" max="100" step="1" data-pref-volume aria-label="Music volume"><output data-no-translate></output></label><p class="site-pref-music-status" data-pref-music-status role="status"></p>';
                music.querySelector('[data-pref-music]').addEventListener('change', event => {
                    window.dispatchEvent(new CustomEvent('ullms:special-theme-music', { detail: { enabled: event.target.checked } }));
                    syncMusicControls();
                });
                music.querySelector('[data-pref-volume]').addEventListener('input', event => {
                    window.ullmsNewYearExperience?.setMusicVolume?.(Number(event.target.value) / 100);
                    syncMusicControls();
                });
                section.append(music);
            }
            panel.querySelector('.site-pref-footer').before(section);
            syncMusicControls();
        }
    }

    function watchSeasons(panel, sync) {
        const refresh = () => { if (!panel.hidden) sync(); };
        window.addEventListener('ullms:special-theme-effects', refresh);
        if (typeof MutationObserver === 'function') {
            new MutationObserver(refresh).observe(document.documentElement, { attributes: true, attributeFilter: ['data-special-day'] });
        }
    }
    function watchSize(controls, fitPreferencesSoon) {
        window.addEventListener('resize', fitPreferencesSoon, { passive: true });
        window.addEventListener('orientationchange', fitPreferencesSoon, { passive: true });
        window.addEventListener('scroll', fitPreferencesSoon, { passive: true });
        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', fitPreferencesSoon);
            window.visualViewport.addEventListener('scroll', fitPreferencesSoon);
        }
        if (typeof ResizeObserver === 'function') new ResizeObserver(fitPreferencesSoon).observe(controls);
    }
    function watchDismissal(panel, controls, trigger, closePanel, setThemeMenu) {
        document.addEventListener('pointerdown', event => {
            if (panel && !controls.contains(event.target) && !panel.hidden) closePanel();
        });
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && panel && !panel.hidden) {
                if (panel.querySelector('.site-pref-theme-trigger')?.getAttribute('aria-expanded') === 'true') {
                    setThemeMenu(false);
                    panel.querySelector('.site-pref-theme-trigger').focus();
                } else {
                    closePanel();
                    trigger.focus();
                }
            }
        });
    }
    return { watchDismissal, prepare, buildChoiceControls, syncSeasonSettings, watchSeasons, watchSize };
})();
