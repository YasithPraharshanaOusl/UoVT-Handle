// Broken-link reports (N-05): the words and small rules, with no database. A student's "this link does not work" is a ticket:
//   open -> reviewing -> fixed | ignored      (a link check that finds the link working again also closes it as fixed)
// The admin decides on all open reports of one link at once; each decision tells the reporting students once (the bell).

export const REPORT_STATES = Object.freeze(['open', 'reviewing', 'fixed', 'ignored']);

/** The admin's three buttons: the status they set, the label, and what the student reads. */
export const DECISIONS = Object.freeze({
    fixed: Object.freeze({ status: 'fixed', label: 'Fixed', severity: 'success', title: 'The link you reported is fixed', tail: 'It works again. Thank you for telling us.' }),
    reviewing: Object.freeze({ status: 'reviewing', label: 'Reviewing', severity: 'info', title: 'We are checking the link you reported', tail: 'We will tell you when it is done.' }),
    ignored: Object.freeze({ status: 'ignored', label: 'Ignore', severity: 'warning', title: 'The link you reported works', tail: 'We did not find a fault. If it still fails for you, report it again from the library.' })
});

export function isDecision(value) { return typeof value === 'string' && Object.hasOwn(DECISIONS, value); }

/** The admin page tabs: which stored states each one shows. */
export const TICKET_TABS = Object.freeze({
    new: Object.freeze({ id: 'new', label: 'New', states: Object.freeze(['open']), empty: 'No new reports. Students can report a link that does not work from the library.' }),
    reviewing: Object.freeze({ id: 'reviewing', label: 'Reviewing', states: Object.freeze(['reviewing']), empty: 'Nothing is being reviewed right now.' }),
    closed: Object.freeze({ id: 'closed', label: 'Closed', states: Object.freeze(['fixed', 'ignored']), empty: 'No closed reports yet.' })
});

export function tabOf(value) { return Object.hasOwn(TICKET_TABS, value) ? value : 'new'; }

/** A short name for the link, used in the sentences: "Database Systems (Week 3 slides)". */
export function resourceName(resource = {}) {
    const title = String(resource.subject_title || '').trim() || 'A resource';
    const label = String(resource.link_label || '').trim();
    return label ? `${title} (${label})` : title;
}

/** What one student reads in the bell after a decision. `resource` = { subject_title, link_label }. */
export function studentReportNotice(decision, resource) {
    const rule = DECISIONS[decision];
    if (!rule) return null;
    return { severity: rule.severity, title: rule.title, message: `"${resourceName(resource)}". ${rule.tail}` };
}

/**
 * Where the link is set (who can open it), from the labels the store builds ("Department · University → Faculty → Department").
 * Returns [{ level, text }] with the level one of Everyone, University, Faculty, Department, Degree course.
 */
export function placementsOf(row = {}) {
    const items = [];
    if (row.visible_to_all_departments) items.push({ level: 'Everyone', text: 'All registered students' });
    for (const label of Array.isArray(row.placements) ? row.placements : []) {
        const [level, ...rest] = String(label).split(' · ');
        const text = rest.join(' · ').trim();
        if (level && text) items.push({ level: level.trim(), text });
    }
    return items;
}

/** "ab12, cd34 and 3 more" for the reporters of one ticket. */
export function reportersText(reporters = [], shown = 3) {
    const names = (Array.isArray(reporters) ? reporters : []).map(item => String(item?.name || item?.username || '').trim() || String(item?.username || '')).filter(Boolean);
    if (names.length <= shown) return names.join(', ');
    return `${names.slice(0, shown).join(', ')} and ${names.length - shown} more`;
}
