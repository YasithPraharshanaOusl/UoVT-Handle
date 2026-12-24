import { readFile } from 'node:fs/promises';
import { adminReady, adminUsername } from './admin-auth.js';
import { getManagementUser, MANAGEMENT_COOKIE } from './management-auth.js';
import { getModeratorUser, MODERATOR_COOKIE } from './moderator-auth.js';
import { getLecturerUser, LECTURER_COOKIE } from './lecturer-auth.js';
import { getTranslatorUser, TRANSLATOR_COOKIE } from './translator-auth.js';

const room = '/team/chat';
const roles = [
    ['admin', 'Admin', '/team/admin', 'adminSessionToken'],
    ['developer', 'Developer', '/team/develop', 'devSessionToken'],
    ['manager', 'Manager', '/team/management', MANAGEMENT_COOKIE],
    ['moderator', 'Moderator', '/team/moderator', MODERATOR_COOKIE],
    ['support', 'Support', '/team/support', 'staffSessionToken'],
    ['lecturer', 'Lecturer', '/team/lecturer', LECTURER_COOKIE],
    ['translator', 'Translator', '/team/translator', TRANSLATOR_COOKIE],
    ['representative', 'Representative', '/team/representative', 'sessionToken']
];

const roleLabels = new Map(roles.map(([key, label]) => [key, label]));
const conversationHierarchy = [
    { key: 'general', label: 'General conversation', children: [] },
    {
        key: 'admin',
        label: 'Admin',
        children: [
            { key: 'developer', label: 'Developer', children: [] },
            {
                key: 'manager',
                label: 'Manager',
                children: [
                    {
                        key: 'moderator',
                        label: 'Moderator',
                        children: [
                            { key: 'support', label: 'Support', children: [] },
                            { key: 'lecturer', label: 'Lecturer', children: [] },
                            { key: 'translator', label: 'Translator', children: [] },
                            { key: 'representative', label: 'Representative', children: [] }
                        ]
                    }
                ]
            }
        ]
    }
];

const conversationKeys = new Set(['general', ...roles.map(([role]) => role)]);

function visibleConversationKeys(role) {
    const visible = new Set(['general']);
    if (role === 'admin') {
        roles.forEach(([key]) => visible.add(key));
    } else if (role === 'developer') {
        visible.add('developer');
    } else if (role === 'manager') {
        ['manager', 'moderator', 'support', 'lecturer', 'translator', 'representative'].forEach(key => visible.add(key));
    } else if (role === 'moderator') {
        ['moderator', 'support', 'lecturer', 'translator', 'representative'].forEach(key => visible.add(key));
    } else if (conversationKeys.has(role)) {
        visible.add(role);
    }
    return visible;
}

function conversationTitle(key) {
    if (key === 'general') return 'General conversation';
    return roleLabels.get(key) || 'Team conversation';
}

function conversationDescription(key) {
    if (key === 'general') return 'A shared conversation for every team role';
    return `Private conversation for ${roleLabels.get(key) || 'the selected team role'}`;
}

function parseId(value) {
    const text = String(value || '');
    if (!/^[1-9]\d{0,14}$/.test(text)) return null;
    const id = Number(text);
    return Number.isSafeInteger(id) ? id : null;
}

function buildConversationSummaries(rows) {
    const summaries = {};
    for (const row of rows) {
        const key = row.conversation_key || 'general';
        if (!summaries[key]) summaries[key] = { count: 0, latest: null };
        summaries[key].count += 1;
        summaries[key].latest = {
            body: row.body,
            created_at: row.created_at,
            sender_name: row.sender_name,
            sender_role: row.sender_role
        };
    }
    return summaries;
}

function decorateMessage(message, scope, currentRole, now = Date.now()) {
    const mine = message.sender_key === scope;
    const createdAt = Date.parse(message.created_at);
    const withinOneHour = Number.isFinite(createdAt) && now - createdAt >= 0 && now - createdAt <= 60 * 60 * 1000;
    const { sender_key, ...safe } = message;
    return {
        ...safe,
        sender_role: roleLabels.get(message.sender_role) || message.sender_role,
        sender_role_key: message.sender_role,
        mine,
        can_edit: mine && withinOneHour,
        can_delete: currentRole === 'admin' || (mine && withinOneHour)
    };
}

export function registerTeamChat(app, { renderPage }) {
    const { portalStore: store, security, developerAuth } = app.locals;
    let ready;

    async function migrate() {
        await store.initialize();
        const pool = store.getPool();
        const exists = (connection, marker) => connection.query(
            'SELECT migration_id FROM portal_migrations WHERE migration_id = $1',
            [marker]
        );

        if (pool.custom) throw new Error('Team chat database migration required.');
        const baseReady = (await exists(pool, 'team-chat-v1')).rows.length > 0;
        const actionsReady = (await exists(pool, 'team-chat-actions-v1')).rows.length > 0;
        if (baseReady && actionsReady) return;

        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SELECT pg_advisory_xact_lock(hashtext('ullms-team-chat-v1'))");
            if (!(await exists(client, 'team-chat-v1')).rows.length) {
                await client.query(await readFile(new URL('../database/install/postgres/006-team-chat.sql', import.meta.url), 'utf8'));
            }
            if (!(await exists(client, 'team-chat-actions-v1')).rows.length) {
                await client.query(await readFile(new URL('../database/install/postgres/007-team-chat-actions.sql', import.meta.url), 'utf8'));
            }
            await client.query('COMMIT');
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    async function member(req, role, token, cookie) {
        if (!/^[A-Za-z0-9_-]{32,128}$/.test(token || '')) return null;
        const support = app.locals.supportStore;
        const scoped = { ...req, headers: { ...req.headers, cookie: cookie + '=' + token } };
        const context = { store, security, support };
        if (role === 'admin') {
            if (await adminReady(scoped, store)) return { username: await adminUsername(store) };
        } else if (role === 'developer') {
            if (developerAuth.configurationProblems().length || await store.staffCredentials?.mustChange('developer')) return null;
            const username = await developerAuth.getSessionUsername(scoped);
            if (username) return { username };
        } else if (role === 'support') {
            const username = await store.getSession(token, 'staff');
            const user = username && await support.findStaff(username);
            if (user?.role === 'support' && user.active && user.approval === 'approved' && !user.removed_at && !user.blocked_permanent
                && !(Date.parse(user.blocked_until) > Date.now())) return { username, name: user.display_name, mustChange: user.must_change_password };
        } else if (role === 'representative') {
            const username = await store.getSession(token, 'student');
            const request = username && (await store.getRepresentativeDashboard(username))?.request;
            if (request?.status === 'approved' && !request.removed_at && !request.blocked_permanent && !(Date.parse(request.blocked_until) > Date.now())) {
                const profile = await store.getStudentProfile(username);
                if (profile?.department_id) return { username, name: profile.display_name };
            }
        } else {
            const lookup = { manager: getManagementUser, moderator: getModeratorUser, lecturer: getLecturerUser, translator: getTranslatorUser };
            return lookup[role](scoped, context);
        }
        return null;
    }

    for (const [role, , panel, cookie] of roles) {
        app.get(panel + '/chat-entry', async (req, res, next) => {
            try {
                res.set('Cache-Control', 'no-store');
                const token = security.parseCookies(req)[cookie];
                const user = await member(req, role, token, cookie);
                if (!user || user.mustChange) return res.redirect(303, panel + '/login');
                security.appendCookie(res, 'teamChatSession=' + role + '.' + token + '; HttpOnly; SameSite=Strict; Path=' + room
                    + '; Max-Age=7200' + (security.isSecureRequest(req) ? '; Secure' : ''));
                return res.redirect(303, room);
            } catch (error) {
                return next(error);
            }
        });
    }

    app.all(room, async (req, res, next) => {
        res.set('Cache-Control', 'no-store');
        try {
            if (!['GET', 'HEAD', 'POST'].includes(req.method)) return res.status(405).send('Method not allowed.');

            const cookies = security.parseCookies(req);
            const [selected, bridged] = String(cookies.teamChatSession || '').split('.');
            let chosen, user;
            const order = [...roles.filter(entry => entry[0] === selected), ...roles.filter(entry => entry[0] !== selected)];
            for (const entry of order) {
                const [role, , , cookie] = entry;
                const found = await member(req, role, role === selected ? bridged : cookies[cookie], cookie);
                if (found && !found.mustChange) {
                    chosen = entry;
                    user = found;
                    break;
                }
            }

            const scope = user && 'team-chat:' + chosen[0] + ':' + user.username;
            const action = req.method === 'POST' ? String(req.body?.action || 'send') : '';
            const feed = req.method === 'GET' && req.query?.view === 'messages';
            const jsonRequest = feed || ['edit', 'delete', 'clear'].includes(action);

            if (feed && !scope) return res.status(401).json({ error: 'Sign in to Team Chat again.' });
            if (feed && !await security.rateLimit(req, res, 'team-chat-read', 20, 60)) return;

            const visible = user ? visibleConversationKeys(chosen[0]) : new Set(['general']);
            const requestedConversation = String(
                req.method === 'POST'
                    ? req.body?.conversation || 'general'
                    : req.query?.conversation || 'general'
            );
            const needsConversation = req.method === 'GET' || (req.method === 'POST' && ['send', 'edit', 'delete'].includes(action));
            if (needsConversation && !conversationKeys.has(requestedConversation)) {
                return jsonRequest
                    ? res.status(400).json({ error: 'Unknown Team Chat conversation.' })
                    : res.status(400).send('Unknown Team Chat conversation.');
            }
            if (needsConversation && !visible.has(requestedConversation)) {
                return jsonRequest
                    ? res.status(403).json({ error: 'You cannot open this Team Chat conversation.' })
                    : res.status(403).send('You cannot open this Team Chat conversation.');
            }
            const activeConversation = needsConversation ? requestedConversation : 'general';

            if (req.method === 'POST') {
                if (!scope || !security.verifyCsrfToken(String(req.body?._csrf || ''), scope)) {
                    return jsonRequest
                        ? res.status(403).json({ error: 'Open Team Chat again before changing messages.' })
                        : res.status(403).send('Open Team Chat again before sending.');
                }

                await (ready ||= migrate().catch(error => { ready = undefined; throw error; }));
                const pool = store.getPool();

                if (action === 'clear') {
                    if (chosen[0] !== 'admin') return res.status(403).json({ error: 'Only Admin can clear all Team Chat messages.' });
                    if (!await security.rateLimit(req, res, 'team-chat-clear', 3, 300)) return;
                    const result = await pool.query('UPDATE portal_team_chat SET deleted_at = NOW() WHERE deleted_at IS NULL');
                    return res.json({ ok: true, removed: Number(result.rowCount) || 0 });
                }

                if (action === 'edit') {
                    if (!await security.rateLimit(req, res, 'team-chat-edit', 20, 60)) return;
                    const id = parseId(req.body?.id);
                    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
                    if (id === null || !body || body.length > 2000 || body.includes('\u0000')) {
                        return res.status(400).json({ error: 'Enter a message of up to 2,000 characters.' });
                    }
                    const result = await pool.query(
                        `UPDATE portal_team_chat SET body = $1, updated_at = NOW()
                         WHERE id = $2 AND conversation_key = $3 AND sender_key = $4
                           AND deleted_at IS NULL AND created_at >= NOW() - INTERVAL '1 hour'
                         RETURNING id, body, updated_at`,
                        [body, id, activeConversation, scope]
                    );
                    if (!result.rows.length) return res.status(409).json({ error: 'This message can no longer be edited.' });
                    return res.json({ ok: true, id, body, updated_at: result.rows[0].updated_at });
                }

                if (action === 'delete') {
                    if (!await security.rateLimit(req, res, 'team-chat-delete', 20, 60)) return;
                    const id = parseId(req.body?.id);
                    if (id === null) return res.status(400).json({ error: 'Invalid message.' });
                    const sql = chosen[0] === 'admin'
                        ? `UPDATE portal_team_chat SET deleted_at = NOW()
                           WHERE id = $1 AND conversation_key = $2 AND deleted_at IS NULL RETURNING id`
                        : `UPDATE portal_team_chat SET deleted_at = NOW()
                           WHERE id = $1 AND conversation_key = $2 AND sender_key = $3
                             AND deleted_at IS NULL AND created_at >= NOW() - INTERVAL '1 hour'
                           RETURNING id`;
                    const params = chosen[0] === 'admin'
                        ? [id, activeConversation]
                        : [id, activeConversation, scope];
                    const result = await pool.query(sql, params);
                    if (!result.rows.length) return res.status(409).json({ error: 'This message can no longer be deleted.' });
                    return res.json({ ok: true, id });
                }

                if (action === 'send') {
                    if (!await security.rateLimit(req, res, 'team-chat-send', 30, 60)) return;
                    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
                    if (!body || body.length > 2000 || body.includes('\u0000')) {
                        return res.status(400).send('Enter a message of up to 2,000 characters.');
                    }
                    await pool.query(
                        `INSERT INTO portal_team_chat (sender_name, sender_role, sender_key, conversation_key, body)
                         VALUES ($1, $2, $3, $4, $5)`,
                        [String(user.name || user.username).slice(0, 120), chosen[0], scope, activeConversation, body]
                    );
                    return res.redirect(303, room + '?conversation=' + encodeURIComponent(activeConversation));
                }

                return res.status(400).json({ error: 'Unknown Team Chat action.' });
            }

            let messages = [];
            let conversationSummaries = {};
            if (user) {
                await (ready ||= migrate().catch(error => { ready = undefined; throw error; }));
                const rows = (await store.getPool().query(
                    `SELECT id, sender_key, sender_name, sender_role, conversation_key, body, created_at, updated_at
                     FROM portal_team_chat
                     WHERE conversation_key = ANY($1::VARCHAR[]) AND deleted_at IS NULL
                     ORDER BY id DESC LIMIT 1000`,
                    [Array.from(visible)]
                )).rows.reverse();
                conversationSummaries = buildConversationSummaries(rows);
                messages = rows
                    .filter(row => row.conversation_key === activeConversation)
                    .map(row => decorateMessage(row, scope, chosen[0]));
            }

            if (feed) {
                return res.json({
                    messages,
                    conversations: conversationSummaries
                });
            }

            req.teamChat = {
                user,
                chosen,
                roles,
                messages,
                csrf: scope ? security.createCsrfToken(scope) : '',
                scope,
                activeConversation,
                conversationTitle: conversationTitle(activeConversation),
                conversationDescription: conversationDescription(activeConversation),
                conversationHierarchy,
                visibleConversationKeys: visible,
                conversationSummaries,
                canClear: chosen?.[0] === 'admin'
            };
            return renderPage('team/chat/index', req, res, next);
        } catch (error) {
            console.error('Team Chat unavailable:', error.message);
            const action = req.method === 'POST' ? String(req.body?.action || 'send') : '';
            const jsonRequest = req.method === 'GET' && req.query?.view === 'messages'
                || ['edit', 'delete', 'clear'].includes(action);
            if (jsonRequest) return res.status(503).json({ error: 'Team Chat is temporarily unavailable.' });
            return res.status(503).send('Team Chat is temporarily unavailable.');
        }
    });
}
