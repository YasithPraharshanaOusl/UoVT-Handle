// Developer console queries: the table export for backups, the read-only SQL console and the table / column names for its
// suggestions. Moved out of portal-store.js unchanged. The store hands in the database pool and the schema check.
import { HIDDEN_TABLES, MAX_ROWS, maskRows, validateQuery } from './dev-console.js';

export function createDeveloperConsoleStore({ getPool, ensurePlatformSchema }) {
    async function exportTable(table, { limit = 10000 } = {}) {
        await ensurePlatformSchema();
        const allowed = new Set([
            'portal_users', 'portal_resources', 'portal_sessions', 'portal_system_settings',
            'portal_security_events', 'portal_resource_clicks', 'portal_notifications',
            'portal_request_limits', 'portal_auth_throttles'
        ]);
        if (!allowed.has(table)) {
            const error = new Error('That table is not available for export.');
            error.code = 'PORTAL_EXPORT_TABLE_REJECTED';
            throw error;
        }
        const result = await getPool().query(`SELECT * FROM ${table} LIMIT $1`, [Math.min(Math.max(Number(limit) || 10000, 1), 10000)]);
        const columns = result.fields.map(field => field.name);
        return { columns, rows: maskRows(columns, result.rows.map(row => Object.fromEntries(columns.map(column => [column, row[column]])))) };
    }

    // ---- Developer console (read-only SQL) -------------------------------------------------------------------
    // Runs one validated statement inside a READ ONLY transaction with a timeout, then always rolls back.
    async function runReadOnlyQuery(input, { limit = 200, timeoutMs = 5000 } = {}) {
        const checked = validateQuery(input);
        if (!checked.ok) {
            const error = new Error(checked.error);
            error.code = 'PORTAL_QUERY_REJECTED';
            throw error;
        }
        const rowLimit = Math.min(Math.max(Number(limit) || 200, 1), MAX_ROWS);
        const text = checked.kind === 'select' || checked.kind === 'with'
            ? `SELECT * FROM (${checked.sql}) AS developer_console_query LIMIT ${rowLimit + 1}`
            : checked.sql;
        const client = await getPool().connect();
        const started = Date.now();
        try {
            await client.query('BEGIN READ ONLY');
            await client.query(`SET LOCAL statement_timeout = ${Math.min(Math.max(Number(timeoutMs) || 5000, 500), 15000)}`);
            const result = await client.query({ text, rowMode: 'array' });
            const columns = result.fields.map(field => field.name);
            const asObjects = result.rows.map(values => Object.fromEntries(columns.map((name, index) => [name, values[index]])));
            const truncated = asObjects.length > rowLimit;
            return {
                columns,
                rows: maskRows(columns, truncated ? asObjects.slice(0, rowLimit) : asObjects),
                truncated,
                rowLimit,
                milliseconds: Date.now() - started
            };
        } finally {
            await client.query('ROLLBACK').catch(() => {});
            client.release();
        }
    }

    // Table and column names for the console's code suggestions (login-secret tables are left out).
    async function getConsoleSchema() {
        const result = await getPool().query(
            `SELECT table_name, column_name
             FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name <> ALL($1::text[])
             ORDER BY table_name, ordinal_position`,
            [HIDDEN_TABLES]
        );
        const schema = {};
        for (const row of result.rows) (schema[row.table_name] ||= []).push(row.column_name);
        return schema;
    }

    return {
        exportTable,
        runReadOnlyQuery,
        getConsoleSchema
    };
}
