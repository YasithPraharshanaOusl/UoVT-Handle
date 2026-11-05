// Small helpers shared by the API modules (and the few server.js routes that need them).

// Public lists that change rarely: browsers and the server both keep them for a minute.
export const PUBLIC_CACHE = 'public, max-age=60, stale-while-revalidate=300';

export function deploymentInfo() {
    return {
        provider: process.env.VERCEL ? 'Vercel' : 'self-hosted',
        status: 'running',
        deploymentId: process.env.VERCEL_DEPLOYMENT_ID || null,
        commit: process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || process.env.BUILD_ID || null,
        branch: process.env.VERCEL_GIT_COMMIT_REF || process.env.GITHUB_REF_NAME || null,
        builtAt: process.env.VERCEL_GIT_COMMIT_AUTHOR_LOGIN ? null : (process.env.BUILD_TIME || null)
    };
}

export function toCsv(columns, rows) {
    const cell = value => {
        if (value === null || value === undefined) return '';
        let text = typeof value === 'object' ? JSON.stringify(value) : String(value);
        if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
        return `"${text.replace(/"/g, '""')}"`;
    };
    return [columns.map(cell).join(','), ...rows.map(row => columns.map(column => cell(row[column])).join(','))].join('\r\n');
}
