// Overview numbers, read from the database. A number that cannot be read is left out.
const LIBRARY = '/team/resource-studio/library';

export async function studioStats(store) {
    try {
        const pool = store.getPool();
        const { rows: [n] } = await pool.query(`SELECT COUNT(*)::INT AS total, COUNT(*) FILTER (WHERE NOT active)::INT AS hidden,
            COUNT(*) FILTER (WHERE link_status = 'broken' OR EXISTS (
                SELECT 1 FROM portal_link_reports report WHERE report.resource_id = portal_resources.id
                AND report.status IN ('open', 'reviewing')))::INT AS broken,
            COUNT(*) FILTER (WHERE COALESCE(subject_image_url, '') = '' AND COALESCE(cover_status, 'pending') = 'pending')::INT AS nocover FROM portal_resources`);
        const cards = [['All resources', n.total, ''], ['Hidden', n.hidden, '?resourceStatus=inactive'], ['Broken or reported', n.broken, '?resourceStatus=broken'], ['Missing cover', n.nocover, '?resourceCover=pending']];
        if (process.env.RESOURCE_PLACEMENTS === 'on') try {
            const shared = await pool.query('SELECT COUNT(DISTINCT resource_id)::INT AS total FROM portal_resource_placements');
            cards.push(['With extra places', shared.rows[0].total, '']);
        } catch (error) { if (error.code !== '42P01') console.error('Placement count failed:', error.code || error.message); }
        return `<section class="rs-section"><h2>Right now</h2><div style="display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${cards.map(([label, total, query]) =>
            `<a class="rs-card" href="${LIBRARY}${query}"><strong style="display:block;font-size:1.6rem">${Number(total) || 0}</strong>${label}</a>`).join('')}</div></section>`;
    } catch (error) {
        console.error('Resource numbers failed:', error.code || error.message);
        return '<section class="rs-section"><p role="status">Resource numbers are unavailable right now.</p></section>';
    }
}
