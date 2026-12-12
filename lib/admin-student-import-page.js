// Students > Import CSV: the form, and the preview that shows what the file would change before anything is written.
import { escapeHtml } from './html.js';
import { MAX_IMPORT_CHARS } from './student-import.js';

const HERE = '/team/admin/student-import';
const SHOWN = 100;

export function renderImportForm({ text = '', error = '' } = {}) {
    return `<section class="am-card am-import">
        <h2 class="am-section-title">Update study periods from a CSV file</h2>
        <p class="am-hint">For students who already have an account: move them to their new study period (semester, trimester, quarter…) together. The file needs a <b>username</b> (or <b>index_number</b>) column and a <b>semester</b> (or <b>period</b>) column: use 1–8 or 10–24, write the name with the number, such as “Semester 9” or “Trimester 9”, to distinguish it from Pre-academic, or use Pre-acd. The file from <a href="/team/admin/users?export=csv">Export CSV</a> works as it is, or <a href="/team/admin/student-import?template=csv" download>Download CSV template</a>.</p>
        ${error ? `<p class="auth-error" role="alert">${escapeHtml(error)}</p>` : ''}
        <form class="am-form" method="POST" action="${HERE}">
            <input type="hidden" name="action" value="preview">
            <label class="am-field"><span>CSV file</span><input type="file" id="csvFile" accept=".csv,text/csv"></label>
            <label class="am-field"><span>Or paste the text</span><textarea id="csvText" name="csv" rows="8" maxlength="${MAX_IMPORT_CHARS}" spellcheck="false" placeholder="username,semester&#10;nimal,4&#10;kamal,Pre-acd">${escapeHtml(text)}</textarea></label>
            <p class="am-hint" id="csvNote" aria-live="polite"></p>
            <div><button class="admin-button" type="submit">Check the file</button></div>
        </form>
    </section>
    <script src="/js/student-import.js" defer></script>`;
}

function problemsList(problems) {
    if (!problems.length) return '';
    const items = problems.slice(0, SHOWN).map(item => `<li><b>Line ${item.line}</b> ${escapeHtml(item.message)}</li>`).join('');
    const more = problems.length > SHOWN ? `<li>and ${problems.length - SHOWN} more</li>` : '';
    return `<h3 class="am-section-title">Rows that cannot be used (${problems.length})</h3><ul class="am-import-problems">${items}${more}</ul>`;
}

/** `plan` = { changes, same, problems } from planStudentImport; `fileRows` = rows that named a semester. */
export function renderImportPreview({ plan, text, fileRows, readProblems = [] }) {
    const problems = [...readProblems, ...plan.problems].sort((a, b) => a.line - b.line);
    const changes = plan.changes;
    const rows = changes.slice(0, SHOWN).map(change => `<tr><td>${escapeHtml(change.username)}</td><td>${escapeHtml(change.from || 'none')}</td><td aria-hidden="true">→</td><td><b>${escapeHtml(change.to)}</b></td></tr>`).join('');
    const table = changes.length
        ? `<h3 class="am-section-title">Will change (${changes.length})</h3><div class="am-table-wrap"><table class="am-table"><thead><tr><th>Student</th><th>Now</th><th></th><th>New</th></tr></thead><tbody>${rows}</tbody></table></div>${changes.length > SHOWN ? `<p class="am-hint">Showing the first ${SHOWN} of ${changes.length}. All of them are updated.</p>` : ''}`
        : '<p class="am-empty">Nothing to change: every student in this file is already in that study period, or the rows had problems.</p>';
    const apply = changes.length
        ? `<form method="POST" action="${HERE}" class="am-import-apply"><input type="hidden" name="action" value="apply"><textarea name="csv" hidden>${escapeHtml(text)}</textarea>
            <button class="admin-button" type="submit" data-confirm="Move ${changes.length} student${changes.length === 1 ? '' : 's'} to their new study period?">Update ${changes.length} student${changes.length === 1 ? '' : 's'}</button>
            <a class="admin-secondary-button" href="${HERE}">Start again</a></form>`
        : `<p><a class="admin-secondary-button" href="${HERE}">Start again</a></p>`;
    return `<section class="am-card am-import">
        <h2 class="am-section-title">This is what the file would do</h2>
        <p class="am-import-counts"><span class="am-pill is-ok">${changes.length} will change</span> <span class="am-pill">${plan.same} already correct</span> <span class="am-pill${problems.length ? ' is-warn' : ''}">${problems.length} problem${problems.length === 1 ? '' : 's'}</span> <span class="am-hint">${fileRows} row${fileRows === 1 ? '' : 's'} with a semester</span></p>
        ${table}
        ${problemsList(problems)}
        ${apply}
    </section>`;
}
