// Students > Import CSV: move students that already exist to their new semester. A first step only shows what the file would do;
// the second step (Update) reads the same text again against the database as it is then, writes it, and records it in the audit log.
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { pageHeader, sectionTabs, flash } from '../../../lib/admin-sections.js';
import { readStudentImport, planStudentImport } from '../../../lib/student-import.js';
import { renderImportForm, renderImportPreview } from '../../../lib/admin-student-import-page.js';

const HERE = '/team/admin/student-import';

export default async function(req, res) {
    try {
        const store = req.app.locals.portalStore;
        if (!await adminMay(req, store, 'admin.students.manage')) return res.redirect(302, '/team/admin/login');
        if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).send('Method not allowed.');
        if (req.method === 'GET' && req.query?.template === 'csv') {
            res.setHeader('Content-Type', 'text/csv; charset=utf-8');
            res.setHeader('Content-Disposition', 'attachment; filename="student-semester-import-template.csv"');
            res.setHeader('Cache-Control', 'no-store');
            return res.send('\uFEFFusername,index_number,semester\r\nsample_student,BST/20/B1/01,2\r\nsample_preacd,BST/21/B1/02,Pre-acd\r\n');
        }
        await store.initialize();
        let body = '';
        if (req.method === 'POST') {
            const text = typeof req.body?.csv === 'string' ? req.body.csv : '';
            const action = String(req.body?.action || '');
            const read = readStudentImport(text);
            if (read.error) { body = renderImportForm({ text, error: read.error }); }
            else if (action !== 'preview' && action !== 'apply') return res.redirect(303, HERE);
            else {
                const plan = planStudentImport(read.rows, await store.findStudentsForImport(read.rows));
                if (action === 'apply') {
                    const result = await store.applyStudentSemesters(plan.changes, (await adminUsername(store)) || 'admin', read.rows.length);
                    return res.redirect(303, `${HERE}?done=${result.applied}`);
                }
                body = renderImportPreview({ plan, text, fileRows: read.rows.length, readProblems: read.problems });
            }
        } else {
            const done = /^\d{1,6}$/.test(String(req.query.done ?? '')) ? Number(req.query.done) : null;
            body = (done === null ? '' : flash(done === 0 ? 'Nothing was changed: those students were already in that study period.' : `${done} student${done === 1 ? '' : 's'} moved to their new study period.`)) + renderImportForm();
        }
        return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
${adminHead('Import students')}
</head>
<body>
    ${adminTopbar('users')}
    <main id="admin-main" tabindex="-1" class="admin-container admin-student-import">
        ${pageHeader({ title: 'Students', intro: 'Search student accounts, correct their details, or move a whole group to a new study period with a CSV file.' })}
        ${sectionTabs('students', 'student-import')}
        ${body}
    </main>
</body>
</html>`);
    } catch (error) {
        console.error('Student import page failed:', error);
        if (!res.headersSent) return res.status(500).send(adminErrorPage({ active: 'users', requestId: req.id, message: 'The student import is unavailable. Please try again in a moment.' }));
        return undefined;
    }
}
