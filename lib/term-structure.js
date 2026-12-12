// How a university names its study periods (Semester, Trimester, Quarter ...). Only the NAME changes: the stored period codes
// (lib/library-period.js) are the same for every system, so old records keep working and a missing name means "Semester".
export const DEFAULT_TERM_LABEL = 'Semester';
export const CUSTOM_TERM = '__custom__';
export const TERM_LABEL_MAX = 30;
export const TERM_PRESETS = Object.freeze([
    { value: 'Semester', text: 'Semester', perYear: 2 },
    { value: 'Trimester', text: 'Trimester', perYear: 3 },
    { value: 'Quarter', text: 'Quarter', perYear: 4 },
    { value: 'Term', text: 'Term', perYear: 3 },
    { value: 'Year', text: 'Year / Level', perYear: 1 },
    { value: 'Session', text: 'Session', perYear: 2 },
    { value: 'Block', text: 'Block / Module', perYear: 4 }
]);

const findPreset = text => TERM_PRESETS.find(item => [item.value, item.text].some(name => name.toLowerCase() === text.toLowerCase()));

/** Empty -> "Semester"; a preset in its own spelling; a short plain custom name; anything else -> null. */
export function readTermLabel(value) {
    const text = String(value ?? '').replace(/\s+/g, ' ').trim();
    if (!text) return DEFAULT_TERM_LABEL;
    const preset = findPreset(text);
    if (preset) return preset.value;
    return text.length <= TERM_LABEL_MAX && /^\p{L}[\p{L}\p{M}\p{N} &'-]*$/u.test(text) ? text : null;
}

export const termLabelOf = value => readTermLabel(value) ?? DEFAULT_TERM_LABEL;

/** The two form fields: the menu, and the text box used with "Custom...". */
export function termFromForm(choice, custom) {
    if (choice !== CUSTOM_TERM) return readTermLabel(choice);
    return String(custom ?? '').trim() ? readTermLabel(custom) : null;
}

/** One period in running text: "semester", "trimester" ...; a mixed (null) or empty label is "period". */
export const termWord = label => (label ? termLabelOf(label).toLowerCase() : 'period');

/** The same word with a capital for headings and field labels: "Trimester", "Quarter", "Period". */
export const termTitle = label => {
    const word = termWord(label);
    return word.charAt(0).toUpperCase() + word.slice(1);
};

/** The one name every active degree course uses ("Trimester"), or null when they differ; no courses at all -> "Semester". Used where a
 *  page is not about one degree (the admin's link list, announcements), so a mixed site says "Period" instead of a wrong word. */
export function siteTermLabel(courseRows) {
    const rows = (Array.isArray(courseRows) ? courseRows : []).filter(row => row && row.active !== false && row.active !== 0 && row.active !== '0');
    if (!rows.length) return DEFAULT_TERM_LABEL;
    const labels = [...new Set(rows.map(row => termLabelOf(row.term_label)))];
    return labels.length === 1 ? labels[0] : null;
}

export const presetPerYear = label => findPreset(String(label))?.perYear ?? 2;

export function termLabelOfProfile(profile) {
    let custom = profile?.degree_custom;
    if (typeof custom === 'string') { try { custom = JSON.parse(custom); } catch { custom = null; } }
    return termLabelOf(profile?.degree_course_id ? profile.term_label : custom?.termLabel);
}

/** The words of the admin's "one period" choice for the labels of the chosen degrees. */
export function periodScopeText(labels) {
    const found = [...new Set((labels || []).map(termLabelOf))];
    if (found.length > 1) return 'A semester / period';
    const label = found[0] || DEFAULT_TERM_LABEL;
    return ['Semester', 'Trimester', 'Quarter'].includes(label) ? `A ${label.toLowerCase()}` : 'A period';
}

/** The menu and the custom-name box for a form. `escape` must escape HTML. */
export function termLabelFields(selected, { escape, prefix = '' }) {
    const label = termLabelOf(selected);
    const custom = !TERM_PRESETS.some(item => item.value === label);
    const options = TERM_PRESETS.map(item => `<option value="${item.value}" data-per-year="${item.perYear}"${item.value === label ? ' selected' : ''}>${item.text}</option>`).join('');
    return `<label for="${prefix}term">Academic period type<select id="${prefix}term" name="termLabel" data-term-label>${options}<option value="${CUSTOM_TERM}"${custom ? ' selected' : ''}>Custom...</option></select></label>
            <label for="${prefix}termCustom" data-term-custom-row${custom ? '' : ' hidden'}>Custom period name<input id="${prefix}termCustom" name="termLabelCustom" maxlength="${TERM_LABEL_MAX}" placeholder="Phase, Stage, Cycle" value="${custom ? escape(label) : ''}"></label>`;
}

/** The values an edit panel fills into the two fields of termLabelFields. */
export function termFill(value) {
    const label = termLabelOf(value);
    const custom = !TERM_PRESETS.some(item => item.value === label);
    return { termLabel: custom ? CUSTOM_TERM : label, termLabelCustom: custom ? label : '' };
}
