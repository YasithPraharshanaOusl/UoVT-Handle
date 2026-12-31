// Library rows: how many extra places a resource has, and whether the same link is saved more than once.
export async function addExtras(store, resources) {
    if (!resources.length || !store.getPool) return resources;
    const count = async (sql, values) => {
        try {
            const { rows } = await store.getPool().query(sql, [values]);
            return new Map(rows.map(row => [String(row.key), Number(row.total)]));
        } catch (error) {
            if (error.code !== '42P01') console.error('Library extras failed:', error.code || error.message);
            return new Map();
        }
    };
    const [places, links] = await Promise.all([
        process.env.RESOURCE_PLACEMENTS !== 'on' ? new Map() : count('SELECT resource_id AS key, COUNT(*) AS total FROM portal_resource_placements WHERE resource_id = ANY($1) GROUP BY resource_id', resources.map(r => r.id)),
        count('SELECT link_url AS key, COUNT(*) AS total FROM portal_resources WHERE link_url = ANY($1) GROUP BY link_url', resources.map(r => r.link_url))
    ]);
    return resources.map(r => ({ ...r, placement_count: places.get(String(r.id)) || 0, same_link: links.get(String(r.link_url)) || 0 }));
}

export function extraBadges(resource) {
    const same = resource.same_link > 1 ? `<span class="am-pill is-bad">Same link ×${Number(resource.same_link)}</span>` : '';
    return `${same}<a class="am-chip-link" href="/team/resource-studio/access?resource=${Number(resource.id)}">Places${resource.placement_count ? ` (+${Number(resource.placement_count)})` : ''}</a>`;
}
