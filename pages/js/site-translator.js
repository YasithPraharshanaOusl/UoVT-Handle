// Page translator and language list. Loaded by site-preferences.js only when it is needed: the saved language is not English,
// or the display panel is opened for the first time (to fill its language list). English visitors never download this file.
(function () {
    if (window.ullmsTranslator) return;
    const originalText = new WeakMap();
    const originalAttributes = new WeakMap();
    let languages = [{ code: 'en', name: 'English' }];
    let locales = ['en'];
    let listLoaded = null; // promise of the language list, fetched once
    let listUnavailable = false;
    let activeTranslations = {};
    let normalizedTranslations = new Map();
    const lastText = new WeakMap();
    const lastAttributes = new WeakMap();
    const normalize = value => value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
    const lookup = value => (Object.hasOwn(activeTranslations, value) ? activeTranslations[value] : '') || normalizedTranslations.get(normalize(value)) || '';
    let observer;
    let languageRequest = 0;
    let ui = null; // { select, message } once the display panel exists

    // Study-period words (lib/site-phrases-si.js). "Trimester 3" is not a phrase of its own: the word is translated and the number kept.
    // A sentence with such a word ("Your Trimester 3 library", "Current quarter") is looked up with the word masked as {period} / {term}
    // (a template saved in Admin -> Translator, or the built-in one), and the translated word is put back where the mask was.
    const TERM_WORDS = 'Semester|Sem|Trimester|Quarter|Term|Year|Session|Block|Period';
    // One pass finds both: a word followed by a number is a numbered period, a word alone ("quarter", "trimesters") is a {term}.
    const PERIOD_OR_WORD = new RegExp('\\b(' + TERM_WORDS + ')(?:\\s(\\d{1,2})\\b|(?=s?\\b))', 'gi');
    const CUSTOM_PERIOD = /^(\p{L}[\p{L}\p{M} &'-]*?)\s+(\d{1,2})$/u; // a custom name such as "Phase 2", when the admin translated "Phase"
    const wordTranslation = word => activeTranslations[word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()] || '';

    function translateText(text) {
        const exact = lookup(text) || (/\u2026$/.test(text) ? lookup(text.replace(/\u2026$/, '...')) : /\.\.\.$/.test(text) ? lookup(text.replace(/\.\.\.$/, '\u2026')) : '');
        if (exact) return exact;
        const patterns = [
            [/^(\d+) (days?|subjects?|links?|study links for you|resources? available)$/, m => '{count} ' + m[2], 'count'],
            [/^opened (\d+) (days?) ago$/, m => 'opened {count} ' + m[2] + ' ago', 'count'],
            [/^Since (.+)$/, () => 'Since {date}', 'date'],
            [/^Last time: (.+)$/, () => 'Last time: {date}', 'date']
        ];
        for (const [pattern, key, token] of patterns) {
            const match = pattern.exec(text);
            if (!match) continue;
            const template = lookup(key(match));
            if (template && template.includes('{' + token + '}')) return template.replace('{' + token + '}', () => match[1]);
        }
        // Only explicitly structured dashboard text: never translate arbitrary substrings of names.
        const greeting = /^Hi, (.+)!$/.exec(text);
        if (greeting) { const prefix = lookup('Hi,'); if (prefix) return prefix + ' ' + greeting[1] + '!'; }
        if (text.includes(' · ')) { const parts = text.split(' · '); const translated = parts.map(part => translateText(part) || part); if (translated.some((part, i) => part !== parts[i])) return translated.join(' · '); }
        const decorated = /^([?✓→←•]\s*)(.+?)(\s*[→←])?$/.exec(text) || /^()(.+?)(\s*[→←])$/.exec(text);
        if (decorated) { const translated = translateText(decorated[2]); if (translated) return decorated[1] + translated + (decorated[3] || ''); }
        const queues = { period: [], term: [] };
        const masked = text.replace(PERIOD_OR_WORD, (all, word, number) => {
            const translated = wordTranslation(word);
            if (!translated) return all;
            if (number) {
                queues.period.push(translated + ' ' + number);
                return '{period}';
            }
            queues.term.push(translated);
            return '{term}';
        });
        if (masked === '{period}') return queues.period[0]; // the text is only the numbered period
        const template = masked === text ? '' : lookup(masked);
        if (template) {
            let complete = true;
            const filled = template.replace(/\{(period|term)\}/g, (all, kind) => {
                if (!queues[kind].length) complete = false;
                return queues[kind].shift() || all;
            });
            if (complete) return filled;
        }
        const custom = CUSTOM_PERIOD.exec(text);
        const customWord = custom ? lookup(custom[1]) : '';
        if (customWord) return customWord + ' ' + custom[2];
        // Any other sentence with exactly one number: matched only if that {count} template was saved and translated.
        const numbers = text.match(/\d+(?:[.,]\d+)*/g) || [];
        if (numbers.length !== 1) return '';
        const counted = lookup(text.replace(numbers[0], () => '{count}'));
        return counted.includes('{count}') ? counted.split('{count}').join(numbers[0]) : '';
    }

    function currentText(node) {
        if (node.parentElement?.closest('script, style, textarea, [data-no-translate], [contenteditable]')) return;
        if (!originalText.has(node) || (lastText.has(node) && node.nodeValue !== lastText.get(node))) originalText.set(node, node.nodeValue);
        const source = originalText.get(node);
        const trimmed = source.trim();
        if (!trimmed) return;
        const translated = translateText(trimmed);
        const value = translated ? source.replace(trimmed, translated) : source;
        lastText.set(node, value);
        if (node.nodeValue !== value) node.nodeValue = value;
    }

    function translateAttribute(element, attribute) {
        if (element.closest('script, style, textarea, [data-no-translate], [contenteditable]')) return;
        if (attribute === 'value' && !element.matches('input[type="submit"], input[type="button"]')) return;
        if (!lastAttributes.has(element)) lastAttributes.set(element, {});
        const last = lastAttributes.get(element);
        if (!originalAttributes.has(element)) originalAttributes.set(element, {});
        const attributes = originalAttributes.get(element);
        if (!(attribute in attributes) || (attribute in last && element.getAttribute(attribute) !== last[attribute])) attributes[attribute] = element.getAttribute(attribute);
        const source = attributes[attribute];
        if (!source) return;
        const translated = translateText(source.trim());
        const value = translated ? source.replace(source.trim(), translated) : source;
        last[attribute] = value;
        if (element.getAttribute(attribute) !== value) element.setAttribute(attribute, value);
    }

    function translateNode(node) {
        if (node.nodeType === Node.TEXT_NODE) {
            currentText(node);
            return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return;
        const element = node;
        if (element.closest('script, style, textarea, [data-no-translate]')) return;
        ['placeholder', 'title', 'aria-label', 'alt'].forEach(attribute => {
            if (element.hasAttribute(attribute)) translateAttribute(element, attribute);
        });
        if (element.matches('input[type="submit"], input[type="button"]') && element.hasAttribute('value')) {
            translateAttribute(element, 'value');
        }
        element.childNodes.forEach(translateNode);
    }

    function showMessage(text) {
        if (!ui) return;
        ui.message.textContent = text;
        ui.message.hidden = false;
    }

    function fillSelect(value) {
        if (!ui) return;
        ui.select.length = 0;
        languages.forEach(item => ui.select.add(new Option(item.name, item.code)));
        ui.select.value = locales.includes(value) ? value : 'en';
        if (listUnavailable) {
            showMessage('Additional languages are temporarily unavailable. The site remains in English.');
            ui.select.setAttribute('aria-invalid', 'true');
        }
    }

    // The language list is fetched once, even if several callers ask.
    function loadLanguages() {
        if (listLoaded) return listLoaded;
        listLoaded = (async () => {
            try {
                const response = await fetch('/api/site-languages', { headers: { Accept: 'application/json' } });
                if (!response.ok) throw new Error('Enabled site languages could not be loaded.');
                const payload = await response.json();
                if (!Array.isArray(payload.languages) || !payload.languages.some(item => item.code === 'en')) {
                    throw new Error('The site language list is invalid.');
                }
                languages = payload.languages;
                locales = languages.map(item => item.code);
            } catch (error) {
                console.error('Site language list error:', error);
                listUnavailable = true;
            }
        })();
        return listLoaded;
    }

    // `options`: { save(locale) remembers the choice, disabledOnPage: true on the translator admin page }.
    async function setLocale(locale, options) {
        const save = options.save || (() => {});
        await loadLanguages();
        if (!locales.includes(locale)) locale = 'en';
        const requestId = ++languageRequest;
        if (ui) ui.select.value = locale;
        save(locale);
        if (options.disabledOnPage) {
            document.documentElement.lang = 'en';
            activeTranslations = {};
            normalizedTranslations.clear();
            if (observer) observer.disconnect();
            return;
        }
        document.documentElement.lang = locale;
        try {
            const response = await fetch('/api/translations?locale=' + encodeURIComponent(locale), {
                headers: { Accept: 'application/json' }, cache: 'no-cache'
            });
            if (!response.ok) throw new Error('Language translations could not be loaded.');
            const payload = await response.json();
            if (requestId !== languageRequest) return;
            if (typeof payload.locale === 'string' && locales.includes(payload.locale)) {
                locale = payload.locale;
                if (ui) ui.select.value = locale;
                save(locale);
                document.documentElement.lang = locale;
            }
            activeTranslations = Object.fromEntries(Object.entries(payload.translations || {}).filter(([, value]) => String(value).trim()));
            normalizedTranslations = new Map(Object.entries(activeTranslations).filter(([, value]) => typeof value === 'string' && value.trim()).map(([key, value]) => [normalize(key), value]));
            if (ui) {
                ui.select.removeAttribute('aria-invalid');
                if (!listUnavailable) ui.message.hidden = true;
            }
            if (observer) observer.disconnect();
            translateNode(document.body);
            observer = new MutationObserver(records => records.forEach(record => {
                record.addedNodes.forEach(translateNode);
                if (record.type === 'characterData') currentText(record.target);
                if (record.type === 'attributes') translateAttribute(record.target, record.attributeName);
            }));
            observer.observe(document.body, {
                childList: true,
                subtree: true,
                characterData: true,
                attributes: true,
                attributeFilter: ['placeholder', 'title', 'aria-label', 'alt', 'value']
            });
        } catch (error) {
            if (requestId !== languageRequest) return;
            console.error('Language preference error:', error);
            showMessage('Translations for the selected language could not be loaded.');
            if (ui) ui.select.setAttribute('aria-invalid', 'true');
            if (locale !== 'en') {
                await setLocale('en', options);
                showMessage('The selected language could not be loaded. The site has switched to English.');
            }
        }
    }

    // The display panel was built after this file arrived: give the translator its language select and message line.
    function attachPanel(select, message, currentLocale) {
        ui = { select, message };
        fillSelect(currentLocale);
    }

    window.ullmsTranslator = { loadLanguages, setLocale, attachPanel };
})();
