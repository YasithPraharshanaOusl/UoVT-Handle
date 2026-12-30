(() => {
    const bindEditor = () => mount(document.querySelector('[data-toolkit]'));
    document.addEventListener('phrase:mounted', bindEditor);
    document.addEventListener('scratch:mounted', event => mount(event.target));
    bindEditor();
    function mount(root) {
    if (!root) return;
    const target = root.querySelector('[data-toolkit-target]');
    const language = root.querySelector('[data-toolkit-language]');
    const tools = root.querySelector('[data-input-tools]');
    const status = tools.querySelector('[data-input-tool-status]');
    const icon = window.ullmsTranslatorIcon || (() => {});
    const symbols = tools.querySelector('[data-symbols]');
    icon(symbols.querySelector('summary'), 'symbols', 'Special characters');
    icon(tools.querySelector('[data-sinhala-spelling] summary'), 'spell', 'Check Sinhala spelling');
    icon(root.querySelector('[data-toolkit-lookup] button[type=submit]'), 'search');
    icon(root.querySelector('[data-dictionary] button[type=submit]'), 'search');
    // Reuse the same tools when the editor is mounted in the dialog or swapped in place.
    for (const copy of root.querySelectorAll('[data-copy]')) {
        icon(copy, 'copy');
        const editor = copy.parentElement;
        const heading = document.createElement('div');
        heading.className = 'trn-field-head';
        editor.prepend(heading);
        heading.append(...editor.querySelectorAll('.trn-column-label,.trn-toolkit-language,[data-source-count],[data-target-count]'), copy);
    }
    root.querySelector('.trn-target-editor').append(tools);
    function audioButton(button, name, label, active = false) {
        button.textContent = label;
        button.setAttribute('aria-pressed', String(active));
        icon(button, active ? 'stop' : name, label);
    }
    const common = { oya: 'ඔයා', oyata: 'ඔයාට', oyage: 'ඔයාගේ', oyala: 'ඔයාලා', mama: 'මම', api: 'අපි', hari: 'හරි', ayubowan: 'ආයුබෝවන්' };
    const vowels = {
        aee: ['ඈ', 'ෑ'], aa: ['ආ', 'ා'], ae: ['ඇ', 'ැ'], ii: ['ඊ', 'ී'], uu: ['ඌ', 'ූ'],
        ee: ['ඒ', 'ේ'], oo: ['ඕ', 'ෝ'], ai: ['ඓ', 'ෛ'], au: ['ඖ', 'ෞ'],
        a: ['අ', ''], i: ['ඉ', 'ි'], u: ['උ', 'ු'], e: ['එ', 'ෙ'], o: ['ඔ', 'ො']
    };
    const consonants = {
        chh: 'ඡ', kh: 'ඛ', gh: 'ඝ', ng: 'ඞ', ch: 'ච', jh: 'ඣ', ny: 'ඤ', th: 'ත', dh: 'ද',
        ph: 'ඵ', bh: 'භ', sh: 'ශ', zh: 'ළ', k: 'ක', g: 'ග', j: 'ජ', t: 'ට', d: 'ඩ', n: 'න',
        p: 'ප', b: 'බ', m: 'ම', y: 'ය', r: 'ර', l: 'ල', w: 'ව', v: 'ව', s: 'ස', h: 'හ', f: 'ෆ'
    };
    function transliterate(word) {
        let remaining = word.toLowerCase(), text = '';
        if (Object.hasOwn(common, remaining)) return common[remaining];
        while (remaining) {
            const consonant = Object.keys(consonants).find(key => remaining.startsWith(key));
            if (consonant) {
                remaining = remaining.slice(consonant.length);
                const vowel = Object.keys(vowels).find(key => remaining.startsWith(key));
                text += consonants[consonant] + (vowel ? vowels[vowel][1] : '්');
                if (vowel) remaining = remaining.slice(vowel.length);
                continue;
            }
            const vowel = Object.keys(vowels).find(key => remaining.startsWith(key));
            if (!vowel) return word;
            text += vowels[vowel][0]; remaining = remaining.slice(vowel.length);
        }
        return text;
    }
    function replace(value, start = target.selectionStart, end = target.selectionEnd) {
        if (target.readOnly) return;
        if (target.value.length - (end - start) + value.length > 4000) {
            status.textContent = 'This text would exceed 4,000 characters.'; return;
        }
        target.setRangeText(value, start, end, 'end');
        target.dispatchEvent(new Event('input'));
        target.focus();
    }
    for (const button of tools.querySelectorAll('[data-insert-character]')) {
        button.disabled = target.readOnly;
        button.addEventListener('click', () => { symbols.open = false; replace(button.dataset.insertCharacter); });
    }

    const singlish = tools.querySelector('[data-singlish]');
    const owner = root.closest('[data-translator-owner]')?.dataset.translatorOwner;
    const key = 'ullms-phrase-mode:' + owner + ':singlish';
    try { singlish.checked = sessionStorage.getItem(key) === '1'; } catch {}
    singlish.addEventListener('change', () => {
        try { sessionStorage.setItem(key, singlish.checked ? '1' : '0'); } catch {}
    });
    const singlishLabel = tools.querySelector('[data-singlish-control]');
    const showSinglish = () => { singlishLabel.hidden = target.readOnly || language.value !== 'si'; };
    language.addEventListener('change', showSinglish);
    showSinglish();
    target.addEventListener('keydown', event => {
        if (!singlish.checked || language.value !== 'si' || event.isComposing || event.key !== ' ' || target.selectionStart !== target.selectionEnd) return;
        const end = target.selectionStart;
        const previous = target.value.slice(0, end).match(/(?:^|\s)([a-z]+)$/i)?.[1];
        if (!previous) return;
        const converted = transliterate(previous);
        if (converted === previous) return;
        event.preventDefault();
        replace(converted + ' ', end - previous.length, end);
    });

    const spelling = tools.querySelector('[data-sinhala-spelling]');
    const spellingResult = spelling.querySelector('[data-spelling-result]');
    const spellingFile = spelling.querySelector('[data-spelling-file]');
    const words = text => text.normalize('NFC').replace(/[\u200c\u200d]/g, '').match(/[\u0D85-\u0DC6][\u0D82-\u0DDF\u0DF2\u0DF3]*/g) || [];
    const wordListKey = 'ullms-sinhala-word-list';
    let dictionaryWords;
    function showSpelling() { spelling.hidden = language.value !== 'si'; }
    language.addEventListener('change', showSpelling);
    showSpelling();
    spellingFile.addEventListener('change', async () => {
        const file = spellingFile.files[0];
        if (!file) return;
        try {
            if (file.size > 3000000) throw new Error('Choose a word list smaller than 3 MB.');
            const text = await file.text();
            if (file !== spellingFile.files[0]) return;
            const entries = text.split(/\r?\n/).flatMap(line => words(line.split('/')[0]));
            if (!entries.length) throw new Error('No Sinhala words were found in this file.');
            dictionaryWords = new Set(entries);
            try { localStorage.setItem(wordListKey, [...dictionaryWords].join('\n')); } catch { /* The list is still available on this page. */ }
            spellingResult.textContent = `${dictionaryWords.size.toLocaleString()} Sinhala words loaded.`;
        } catch (error) { spellingResult.textContent = error.message || 'The list could not be read.'; }
    });
    spelling.querySelector('[data-check-spelling]').addEventListener('click', () => {
        if (!dictionaryWords) {
            try { dictionaryWords = new Set((localStorage.getItem(wordListKey) || '').split('\n').filter(Boolean)); } catch { /* Ask for the file when storage is disabled. */ }
        }
        const terms = words(target.value);
        if (!dictionaryWords?.size) { spellingResult.textContent = 'Load a Sinhala word list first.'; return; }
        if (!terms.length) { spellingResult.textContent = 'Enter Sinhala text to check.'; return; }
        const unknown = [...new Set(terms.filter(word => !dictionaryWords.has(word)))];
        spellingResult.textContent = unknown.length
            ? 'Words to review: ' + unknown.slice(0, 20).join(', ') + (unknown.length > 20 ? '…' : '') : 'All Sinhala words are in the list.';
    });

    const Voice = window.SpeechRecognition || window.webkitSpeechRecognition;
    const voice = tools.querySelector('[data-voice-type]');
    if (Voice && !target.readOnly) {
        voice.hidden = false;
        audioButton(voice, 'mic', 'Voice typing');
        let recognition;
        if (root.hasAttribute('data-phrase-toolkit')) document.addEventListener('phrase:leaving', () => recognition?.abort(), { once:true });
        root.closest('dialog')?.addEventListener('close', () => recognition?.abort());
        voice.addEventListener('click', () => {
            if (recognition) { recognition.stop(); return; }
            const start = target.selectionStart, end = target.selectionEnd, original = target.value;
            recognition = new Voice();
            recognition.lang = { si: 'si-LK', ta: 'ta-LK' }[language.value] || language.value;
            recognition.onresult = event => {
                if (target.value !== original) { status.textContent = 'The editor changed while listening. Try dictating again.'; return; }
                const text = [...event.results].slice(event.resultIndex).map(result => result[0].transcript).join(' ');
                if (text) { replace(text, start, end); status.textContent = 'Voice text inserted.'; }
            };
            recognition.onerror = () => { status.textContent = 'Voice typing is unavailable for this browser, microphone or language.'; };
            recognition.onend = () => { recognition = null; audioButton(voice, 'mic', 'Voice typing'); };
            try { recognition.start(); audioButton(voice, 'mic', 'Stop listening', true); status.textContent = 'Listening…'; }
            catch { recognition = null; status.textContent = 'Voice typing could not start.'; }
        });
    }

    const read = tools.querySelector('[data-read-aloud]');
    if (window.speechSynthesis && window.SpeechSynthesisUtterance) {
        read.hidden = false;
        audioButton(read, 'sound', 'Read aloud');
        read.addEventListener('click', () => {
            const synth = window.speechSynthesis;
            if (synth.speaking) { synth.cancel(); return; }
            if (!target.value.trim()) { status.textContent = 'Enter text to read aloud.'; return; }
            const spoken = new SpeechSynthesisUtterance(target.value);
            spoken.lang = { si: 'si-LK', ta: 'ta-LK' }[language.value] || language.value;
            const available = synth.getVoices().find(item => item.lang.split('-')[0] === language.value.split('-')[0]);
            if (!available && synth.getVoices().length) { status.textContent = 'No voice is available for this language.'; return; }
            if (available) spoken.voice = available;
            spoken.onstart = () => { audioButton(read, 'sound', 'Stop reading', true); };
            spoken.onend = () => { audioButton(read, 'sound', 'Read aloud'); };
            spoken.onerror = () => { audioButton(read, 'sound', 'Read aloud'); status.textContent = 'This device could not read the translation aloud.'; };
            synth.speak(spoken);
        });
    }

    const dictionary = root.querySelector('[data-dictionary]');
    let lookup;
    dictionary?.addEventListener('submit', async event => {
        event.preventDefault();
        const result = root.querySelector('[data-dictionary-result]');
        lookup?.abort();
        const active = lookup = new AbortController();
        const query = new URLSearchParams({ q: dictionary.elements.q.value.trim(), workspace: root.dataset.workspace || '' });
        result.textContent = 'Looking up the word…';
        try {
            const response = await fetch('/team/translator/dictionary?' + query, { credentials: 'same-origin', signal: active.signal });
            const data = await response.json();
            if (lookup !== active) return;
            if (!response.ok || !data.definitions?.length) { result.textContent = data.error || 'No definition found.'; return; }
            const list = document.createElement('ul');
            for (const definition of data.definitions) {
                const item = document.createElement('li'); item.textContent = `${definition.part} · ${definition.text}`; list.append(item);
            }
            result.replaceChildren(list);
        } catch (error) { if (lookup === active && error.name !== 'AbortError') result.textContent = 'The dictionary is unavailable.'; }
    });
    }
})();
