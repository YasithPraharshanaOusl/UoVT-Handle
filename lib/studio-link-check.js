// Preserve signed links and video timestamps as submitted. Only the duplicate key is normalised.
export function youtubeId(value) {
    try {
        const { hostname, pathname, searchParams } = new URL(value);
        const id = ['youtu.be', 'www.youtu.be'].includes(hostname)
            ? pathname.slice(1).split('/')[0]
            : /(^|\.)(youtube\.com|youtube-nocookie\.com)$/.test(hostname)
              ? pathname === '/watch'
                  ? searchParams.get('v')
                  : pathname.match(/^\/(?:shorts|embed|live|v)\/([^/]+)/)?.[1]
              : null;
        return /^[a-zA-Z0-9_-]{11}$/.test(id || '') ? id : '';
    } catch {
        return '';
    }
}

export async function existingResource(client, url, id = youtubeId(url)) {
    if (!id) return (await client.query('SELECT id FROM portal_resources WHERE link_url = $1 LIMIT 1', [url])).rows[0];
    const result = await client.query('SELECT id, link_url FROM portal_resources WHERE position($1 in link_url) > 0', [
        id
    ]);
    return result.rows.find((row) => youtubeId(row.link_url) === id);
}
