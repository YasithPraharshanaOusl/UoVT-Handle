/* Admin > Degrees > Add degree: fills the degree parts from the course name the admin types.
 *
 *   "Bachelor of Technology (Honours) in Software Technology"  ->  award B.Tech, kind Honours, 4 years, name "Software Technology"
 *   "BSc Hons in Computer Science"                              ->  award B.Sc,  kind Honours, 4 years, name "Computer Science"
 *   "Bachelor of Education (General)"                           ->  award B.Ed,  kind General, 3 years (no name found)
 *   "Bachelor of Technology in Film Production"                 ->  kind not found: kind Other, years and semesters boxes open
 *
 * The parser (`detectDegree`) is pure: it gets the name and the catalogue the page already carries (data-degree-catalogue =
 * lib/degree-catalogue.js `catalogueForClient()`), so the award and field lists exist in one place only. The same file runs in the
 * browser (it wires the form) and in the tests (it is loaded in a sandbox). It only fills a box the admin has not touched, and it
 * says what it filled; the server still checks everything (lib/degree-catalogue.js `readDegreeDetails`).
 */
(function (root) {
    'use strict';

    var OTHER = '__other__';
    var STANDARD_YEARS = { honours: 4, general: 3 };
    var WORD_NUMBERS = { one: 1, two: 2, three: 3, four: 4 };

    function escapeRegExp(text) { return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
    function tidy(text) { return String(text == null ? '' : text).replace(/\s+/g, ' ').trim(); }
    function sameName(a, b) { return tidy(a).toLowerCase() !== '' && tidy(a).toLowerCase() === tidy(b).toLowerCase(); }
    function number(word) { return WORD_NUMBERS[String(word).toLowerCase()] || Number(word) || null; }
    function trimEnds(text) { return tidy(text).replace(/^[\s\-–—,:;/]+|[\s\-–—,:;/]+$/g, ''); }

    /** Cut the first match of `pattern` out of `text`; group 1 of every pattern is the character before it, which is kept (so "(Hons)" leaves "( )"). */
    function cut(text, pattern) { return tidy(text.replace(pattern, '$1 ')); }

    function findAwardInName(low, awards) {
        var byLength = awards.slice().sort(function (a, b) { return b.name.length - a.name.length; });
        for (var i = 0; i < byLength.length; i++) {
            var full = new RegExp('(^|[^a-z0-9])' + escapeRegExp(byLength[i].name.toLowerCase()) + '(?![a-z0-9])');
            if (full.test(low)) return { award: byLength[i], pattern: new RegExp('\\b' + escapeRegExp(byLength[i].name) + '\\b', 'i') };
        }
        // An abbreviation (B.Tech, BSc, HND ...) counts only at the start of the name, so a word inside a title is never taken for one.
        for (var j = 0; j < awards.length; j++) {
            var abbr = awards[j].abbr.toLowerCase().replace(/\./g, '');
            if (new RegExp('^' + escapeRegExp(abbr) + '(?![a-z0-9])').test(low)) return { award: awards[j], pattern: new RegExp('^' + escapeRegExp(abbr) + '(?![a-z0-9])', 'i') };
        }
        return null;
    }

    /**
     * What the name says. Returns
     *   { award, awardOther, studyMode, years, semestersPerYear, field, fieldOther, found: { award, kind, length, field } }
     * `award` / `field` are a catalogue code, OTHER (then the typed text is in awardOther / fieldOther) or '' (not found).
     * `studyMode` is honours, general or other (the kind is not in the name: the page opens the years and semesters boxes); '' for an empty name.
     * years / semestersPerYear are numbers or null (not found: the page opens the boxes so the admin chooses).
     */
    function detectDegree(name, catalogue) {
        var awards = (catalogue && catalogue.awards) || [];
        var fields = (catalogue && catalogue.fields) || [];
        var limits = (catalogue && catalogue.limits) || { maxYears: 4, maxSemestersPerYear: 4, maxSemesters: 8, defaultSemestersPerYear: 2 };
        var result = { award: '', awardOther: '', studyMode: '', years: null, semestersPerYear: null, field: '', fieldOther: '', found: { award: false, kind: false, length: false, field: false } };
        var clean = tidy(String(name == null ? '' : name).replace(/\./g, ''));
        if (clean.length < 2) return result;
        var rest = clean;
        var low = clean.toLowerCase();

        // 1. the kind: Honours / Hons or General (the one that comes first wins)
        var honours = /(^|[^a-z])(honou?rs?|hons?)(?![a-z])/i.exec(low);
        var general = /(^|[^a-z])(general|gen|pass)(?![a-z])/i.exec(low);
        var mode = honours && (!general || honours.index <= general.index) ? 'honours' : general ? 'general' : '';
        if (mode === 'honours') rest = cut(rest, /(^|[^A-Za-z])(honou?rs?|hons?)(?![A-Za-z])/i);
        if (mode === 'general') rest = cut(rest, /(^|[^A-Za-z])(general|gen|pass)(?![A-Za-z])/i);

        // 2. a length written in the name: "4 year", "three-year", "2 semesters a year"
        var years = null;
        var perYear = null;
        var yearMatch = /(^|[^a-z0-9])(\d|one|two|three|four)[\s-]*(?:years?|yrs?)(?![a-z])/i.exec(rest.toLowerCase());
        if (yearMatch) { years = number(yearMatch[2]); rest = cut(rest, /(^|[^A-Za-z0-9])(\d|one|two|three|four)[\s-]*(?:years?|yrs?)(?![A-Za-z])/i); }
        var perYearMatch = /(^|[^a-z0-9])(\d|one|two|three|four)\s*semesters?\s*(?:a|per|each)\s*(?:year|yr)(?![a-z])/i.exec(rest.toLowerCase());
        if (perYearMatch) { perYear = number(perYearMatch[2]); rest = cut(rest, /(^|[^A-Za-z0-9])(\d|one|two|three|four)\s*semesters?\s*(?:a|per|each)\s*(?:year|yr)(?![A-Za-z])/i); }
        rest = tidy(rest.replace(/\(\s*\)/g, ' '));

        // 3. the award: its full name anywhere, or its short form at the start
        var hit = findAwardInName(rest.toLowerCase(), awards);
        var after = rest;
        if (hit) {
            result.award = hit.award.code;
            result.found.award = true;
            var at = hit.pattern.exec(rest);
            if (at) after = rest.slice(at.index + at[0].length);
        }

        // 4. the name after "in" (or what is left of the name when it has no "in")
        var fieldText = '';
        var inAfter = /(^|\s)in\s+(.+)$/i.exec(after);
        if (hit) {
            fieldText = inAfter ? inAfter[2] : after.replace(/^\s*in\s*$/i, '');
        } else {
            var inWhole = /^(.*?)(?:^|\s)in\s+(.+)$/i.exec(rest);
            if (inWhole && /\b(bachelor|master|doctor|diploma|certificate|degree|postgraduate)\b/i.test(inWhole[1])) {
                var typedAward = trimEnds(inWhole[1].replace(/[()]/g, ' '));
                if (typedAward.length >= 2 && typedAward.length <= 100) { result.award = OTHER; result.awardOther = typedAward; result.found.award = true; }
                fieldText = inWhole[2];
            } else {
                // No award and no Honours / General: a plain course name, nothing to split.
                fieldText = mode ? rest : '';
            }
        }
        fieldText = trimEnds(String(fieldText).replace(/\(\s*\)/g, ' ').replace(/^[()\s]+|[()\s]+$/g, '').replace(/\s*\(([^)]*)$/, '$1'));
        if (fieldText.length >= 2 && fieldText.length <= 100 && !/[<>]/.test(fieldText)) {
            var standard = null;
            for (var k = 0; k < fields.length; k++) if (sameName(fields[k].name, fieldText)) { standard = fields[k]; break; }
            if (standard) { result.field = standard.code; } else { result.field = OTHER; result.fieldOther = fieldText; }
            result.found.field = true;
        }

        // 5. kind and length
        var perYearOk = perYear === null ? limits.defaultSemestersPerYear : perYear;
        if (mode) {
            result.studyMode = mode;
            result.found.kind = true;
            years = years === null ? STANDARD_YEARS[mode] : years;
        } else {
            result.studyMode = 'other';
        }
        var lengthOk = years !== null && years >= 1 && years <= limits.maxYears && perYearOk >= 1 && perYearOk <= limits.maxSemestersPerYear && years * perYearOk <= limits.maxSemesters;
        if (lengthOk) { result.years = years; result.semestersPerYear = perYearOk; result.found.length = true; }
        return result;
    }

    /* ---------- the form ---------- */
    function wire(form) {
        var catalogue;
        try { catalogue = JSON.parse(form.getAttribute('data-degree-catalogue') || 'null'); } catch (error) { catalogue = null; }
        if (!catalogue) return;
        var nameBox = form.querySelector('[name="name"]');
        var note = form.querySelector('[data-degree-detect-note]');
        var parts = {
            award: form.querySelector('[name="award"]'), awardOther: form.querySelector('[name="awardOther"]'), studyMode: form.querySelector('[name="studyMode"]'),
            durationYears: form.querySelector('[name="durationYears"]'), semestersPerYear: form.querySelector('[name="semestersPerYear"]'),
            field: form.querySelector('[name="field"]'), fieldOther: form.querySelector('[name="fieldOther"]')
        };
        var initial = {};
        Object.keys(parts).forEach(function (key) { if (parts[key]) initial[key] = parts[key].value; });
        var lengthBoxes = Array.prototype.slice.call(form.querySelectorAll('[data-degree-length]'));
        if (!nameBox || !parts.award || !parts.studyMode || !parts.durationYears || !parts.semestersPerYear || !parts.field) return;
        var detectOn = form.getAttribute('data-degree-detect') === 'add';

        // Years and semesters stay out of the way while the kind is Honours or General with its standard length.
        function syncLength() {
            var kind = parts.studyMode.value;
            var standard = STANDARD_YEARS[kind];
            var plain = standard && Number(parts.durationYears.value) === standard && Number(parts.semestersPerYear.value) === catalogue.limits.defaultSemestersPerYear;
            lengthBoxes.forEach(function (box) { box.hidden = Boolean(plain); });
        }
        function mark(control, on) { if (control) control.classList.toggle('is-detected', Boolean(on)); }
        function set(control, value) { if (control && !control.dataset.touched && value !== null && value !== undefined) { control.value = String(value); return true; } return false; }

        // A change made by the admin (not by the page) locks that box, so detecting never overwrites a choice.
        Object.keys(parts).forEach(function (key) {
            var control = parts[key];
            if (!control) return;
            var lock = function (event) { if (event.isTrusted) { control.dataset.touched = '1'; mark(control, false); } };
            control.addEventListener('change', lock);
            control.addEventListener('input', lock);
        });
        parts.studyMode.addEventListener('change', function (event) {
            if (event.isTrusted && STANDARD_YEARS[parts.studyMode.value]) {
                parts.durationYears.value = String(STANDARD_YEARS[parts.studyMode.value]);
                parts.semestersPerYear.value = String(catalogue.limits.defaultSemestersPerYear);
                // The length now follows the kind the admin chose, so a later name change leaves it alone.
                parts.durationYears.dataset.touched = '1';
                parts.semestersPerYear.dataset.touched = '1';
                mark(parts.durationYears, false); mark(parts.semestersPerYear, false);
            }
            syncLength();
        });
        parts.durationYears.addEventListener('change', syncLength);
        parts.semestersPerYear.addEventListener('change', syncLength);

        function say(text) { if (note) { note.textContent = text; note.hidden = !text; } }
        function run() {
            var name = tidy(nameBox.value);
            if (!name) { say(''); Object.keys(parts).forEach(function (key) { mark(parts[key], false); }); syncLength(); return; }
            var got = detectDegree(name, catalogue);
            var filled = [];
            // What an earlier try filled is put back first, so a name that changed never leaves an old guess behind.
            Object.keys(parts).forEach(function (key) { if (parts[key] && !parts[key].dataset.touched) { parts[key].value = initial[key]; mark(parts[key], false); } });
            if (set(parts.award, got.award)) { mark(parts.award, got.found.award); if (got.found.award) filled.push('award'); }
            if (got.award === OTHER) set(parts.awardOther, got.awardOther);
            if (set(parts.studyMode, got.studyMode)) { mark(parts.studyMode, got.found.kind); if (got.found.kind) filled.push('kind'); }
            if (got.found.length) {
                var a = set(parts.durationYears, got.years);
                var b = set(parts.semestersPerYear, got.semestersPerYear);
                mark(parts.durationYears, a); mark(parts.semestersPerYear, b);
                if (a || b) filled.push('length');
            }
            if (set(parts.field, got.field)) { mark(parts.field, got.found.field); if (got.found.field) filled.push('name'); }
            if (got.field === OTHER) set(parts.fieldOther, got.fieldOther);
            syncLength();
            var text;
            if (!filled.length) {
                text = 'Nothing could be read from this name, so the kind is Other. Choose the years and semesters below, or the award and degree name.';
            } else {
                text = 'Filled from the name: ' + filled.join(', ') + '. Check them and change anything that is wrong.';
                if (!got.found.kind) text += ' Honours or General is not in the name, so the kind is Other: choose the years and semesters.';
                if (!got.found.award) text += ' The award is not in the name: choose it.';
                if (!got.found.field) text += ' Choose the degree name (the part after "in").';
            }
            say(text);
        }

        syncLength();
        if (!detectOn) return;
        var timer = null;
        nameBox.addEventListener('input', function () { window.clearTimeout(timer); timer = window.setTimeout(run, 250); });
        nameBox.addEventListener('change', run);
    }

    function start() {
        Array.prototype.forEach.call(document.querySelectorAll('form[data-degree-catalogue]'), wire);
    }

    var api = { detectDegree: detectDegree, OTHER: OTHER };
    root.DegreeNameDetect = api;
    if (typeof document !== 'undefined' && document.querySelectorAll) {
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
    }
})(typeof window !== 'undefined' ? window : this);
