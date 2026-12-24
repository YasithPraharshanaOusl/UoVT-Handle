import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { adminReady, adminUsername } from './admin-auth.js';
import { getManagementUser, MANAGEMENT_COOKIE } from './management-auth.js';
import { getModeratorUser, MODERATOR_COOKIE } from './moderator-auth.js';
import { getLecturerUser, LECTURER_COOKIE } from './lecturer-auth.js';
import { workflowActions, chatWorkflowAction, validateReply, workflowDetails, workflowSummaries } from './team-chat-workflow.js';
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
const conversationKeys = new Set(['general', ...roles.map(([role]) => role)]);
const privatePattern = /^d:[A-Za-z0-9_-]{22}$/;
const labelFor = role => roleLabels.get(role) || 'Team';
const hasWorkstream = (user, stream) => user.responsibilities?.some(r => r.workstream === stream && r.active)
    && user.permissions?.some(p => p.capability.startsWith(stream + '.'));

// The existing role channels are operational group discussions, not personal DMs.
// Only unscoped moderators with an assigned workstream may see that whole role channel;
// department-scoped moderators would otherwise see messages from outside their scope.
const wholeStream = (user, stream) => hasWorkstream(user, stream)
    && user.responsibilities.some(r => r.workstream === stream && r.active && !Object.values(r.scope || {}).some(v => Array.isArray(v) && v.length))
    && user.permissions.some(p => p.capability === stream + '.view' && !Object.values(p.scope || {}).some(v => Array.isArray(v) && v.length));

export function visibleConversationKeys(role, user = {}) {
    const visible = new Set(['general']);
    if (role === 'admin') roles.forEach(([key]) => visible.add(key));
    else if (role === 'manager') ['manager','moderator','support','lecturer','representative'].forEach(key => visible.add(key));
    else if (role === 'moderator') {
        visible.add('moderator');
        if (wholeStream(user, 'support')) visible.add('support');
        if (wholeStream(user, 'resources')) { visible.add('lecturer'); visible.add('representative'); }
    } else if (conversationKeys.has(role)) visible.add(role);
    return visible;
}

// 24 chars fit the existing indexed conversation_key column; this is an identifier, never an authorization credential.
export function directConversationKey(scope) {
    return 'd:' + createHash('sha256').update(scope).digest('base64url').slice(0,22);
}
function channel(key) {
    return { key, label: key === 'general' ? 'General' : labelFor(key) + ' team',
        description: ({general:'Shared updates · All authorized staff',support:'Support · Manager · Admin · Authorized moderators',lecturer:'Lecturers · Manager · Admin · Authorized moderators',representative:'Representatives · Manager · Admin · Authorized moderators',translator:'Translation team · Admin',developer:'Development team · Admin',manager:'Management · Admin',moderator:'Moderators · Manager · Admin',admin:'Administration only'})[key] || 'Team channel',
        kind: 'channel' };
}
function privateChannel(key, label, role) {
    return { key, label, description: 'Private · administration and this account only', kind:'direct', role };
}
function parseId(value) {
    const text = String(value || '');
    if (!/^[1-9]\d{0,14}$/.test(text)) return null;
    const id = Number(text);
    return Number.isSafeInteger(id) ? id : null;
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

        const baseReady = (await exists(pool, 'team-chat-v1')).rows.length > 0;
        const actionsReady = (await exists(pool, 'team-chat-actions-v1')).rows.length > 0;
        const workflowReady = (await exists(pool, 'team-chat-workflow')).rows.length > 0;
        if (baseReady && actionsReady && workflowReady) return;
        if (pool.custom) throw new Error('Team chat database migration required.');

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
            if (!(await exists(client, 'team-chat-workflow')).rows.length) {
                await client.query(await readFile(new URL('../database/install/postgres/008-team-chat-workflow.sql', import.meta.url), 'utf8'));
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
                && !(Date.parse(user.blocked_until) > Date.now())) return { username, id:user.id, name: user.display_name, mustChange: user.must_change_password };
        } else if (role === 'representative') {
            const username = await store.getSession(token, 'student');
            const request = username && await store.getRepresentativeRequest(username);
            if (request?.status === 'approved' && !request.removed_at && !request.blocked_permanent && !(Date.parse(request.blocked_until) > Date.now())) {
                const [profile, account] = await Promise.all([store.getStudentProfile(username), store.findUser(username)]);
                if (profile?.department_id && account?.account_active && account.accountApproved && !account.accountLocked && !account.removedAt && !account.selfDeactivatedAt && !account.blockedPermanent && !(Date.parse(account.blockedUntil) > Date.now())) return { username, id:request.requested_at ? new Date(request.requested_at).toISOString() : null, name: profile.display_name };
            }
        } else {
            const lookup = { manager: getManagementUser, moderator: getModeratorUser, lecturer: getLecturerUser, translator: getTranslatorUser };
            return lookup[role](scoped, context);
        }
        return null;
    }

    // Dedicated per-role endpoints use only that role's session cookie. A second tab cannot silently change the sender.
    for (const entry of roles) {
        const [role, , panel, cookie] = entry;
        app.get(panel + '/chat-entry', (req, res) => res.redirect(303, panel + '/chat'));
        app.all(panel + '/chat', (req,res,next) => handle(req,res,next,entry));
    }
    app.all(room, (req,res,next) => handle(req,res,next,null));

    async function handle(req, res, next, fixedRole) {
        res.set('Cache-Control', 'no-store');
        try {
            if (!['GET', 'HEAD', 'POST'].includes(req.method)) return res.status(405).send('Method not allowed.');
            const cookies = security.parseCookies(req);
            // Legacy URL accepts only the explicitly bridged role, never searches unrelated cookies.
            const [selected, bridged] = String(cookies.teamChatSession || '').split('.');
            const chosen = fixedRole || roles.find(entry => entry[0] === selected);
            const token = chosen && (fixedRole ? cookies[chosen[3]] : bridged);
            const user = chosen && await member(req, chosen[0], token, chosen[3]);
            const authorized = user && !user.mustChange;
            const endpoint = fixedRole ? fixedRole[2] + '/chat' : room;
            const workspace = chosen?.[2] || '/team';
            if (!authorized) {
                if (req.query?.view === 'messages' || req.method === 'POST') return res.status(401).json({error:'Sign in again from your workspace.'});
                return res.redirect(303, fixedRole ? workspace + '/login' : '/team');
            }
            if (!fixedRole && req.method !== 'POST' && req.query?.view !== 'messages') return res.redirect(303, workspace + '/chat');
            const scope = user && 'team-chat:' + chosen[0] + ':' + user.username;
            const account = createHash('sha256').update(scope + ':' + (user.id ?? user.username)).digest('base64url');
            const viewer=account;
            const action = req.method === 'POST' ? String(req.body?.action || 'send') : '';
            const feed = req.method === 'GET' && req.query?.view === 'messages';
            const jsonRequest = feed || String(req.headers.accept || '').includes('application/json') || ['edit', 'delete', 'clear'].includes(action) || workflowActions.has(action);

            if (feed && !await security.rateLimit(req,res,'team-chat-read',30,60)) return;
            const role = chosen[0];
            const visible = visibleConversationKeys(role,user);
            const ownDirect = role === 'admin' ? null : directConversationKey(role + ':' + (role === 'representative' ? user.username + ':' + user.id : (user.id ?? user.username)));
            if (ownDirect) visible.add(ownDirect);
            const requestedConversation = String(req.method === 'POST' ? req.body?.conversation || (role === 'admin' ? 'general' : role) : req.query?.conversation || (role === 'admin' ? 'general' : role));
            const needsConversation = req.method !== 'POST' || (['send','edit','delete'].includes(action) || workflowActions.has(action));
            if (needsConversation && !conversationKeys.has(requestedConversation) && !privatePattern.test(requestedConversation)) {
                return jsonRequest ? res.status(400).json({error:'Unknown conversation.'}) : res.status(400).send('Unknown conversation.');
            }
            // Never query a private conversation on behalf of another member, even if its ID is known.
            if (needsConversation && !visible.has(requestedConversation) && !(role === 'admin' && privatePattern.test(requestedConversation))) {
                return jsonRequest ? res.status(403).json({error:'Conversation unavailable.'}) : res.status(403).send('Conversation unavailable.');
            }
            const activeConversation = needsConversation ? requestedConversation : role;
            if (req.method === 'POST' && (!scope || !security.verifyCsrfToken(String(req.body?._csrf || ''), scope))) {
                return jsonRequest ? res.status(403).json({error:'Open Team Chat again before changing messages.'}) : res.status(403).send('Open Team Chat again before sending.');
            }
            await (ready ||= migrate().catch(error => { ready = undefined; throw error; }));
            const pool = store.getPool();
            const directory = [...visible].filter(k => conversationKeys.has(k)).map(channel);
            if (ownDirect) directory.unshift(privateChannel(ownDirect, 'Contact administration', role));
            if (role === 'admin') {
                // One row per personal conversation, independent of current messages. An Admin can only reply to an existing private thread.
                const directs = (await pool.query(
                    `SELECT conversation_key, MAX(sender_name) AS sender_name, MAX(sender_role) AS sender_role
                       FROM portal_team_chat WHERE conversation_key LIKE 'd:%' AND sender_role <> 'admin'
                       GROUP BY conversation_key ORDER BY MAX(id) DESC`
                )).rows;
                for (const row of directs) {
                    if (!privatePattern.test(row.conversation_key)) continue;
                    visible.add(row.conversation_key);
                    directory.push(privateChannel(row.conversation_key, row.sender_name + ' · ' + labelFor(row.sender_role), row.sender_role));
                }
                if (needsConversation && !visible.has(activeConversation)) {
                    return jsonRequest ? res.status(404).json({error:'Conversation unavailable.'}) : res.status(404).send('Conversation unavailable.');
                }
            }
            if (req.method === 'POST') {
                if (workflowActions.has(action)) {
                    if (!await security.rateLimit(req,res,'team-chat-workflow',90,60)) return;
                    const result=await chatWorkflowAction(pool,{action,room:activeConversation,account,role,id:parseId(req.body?.id),enabled:req.body?.enabled==='true'});
                    return res.status(result.status).json(result.ok?{ok:true}:{error:result.error});
                }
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
                        return jsonRequest ? res.status(400).json({error:'Enter a message of up to 2,000 characters.'}) : res.status(400).send('Enter a message of up to 2,000 characters.');
                    }
                    const requestedReply=req.body?.reply_to;
                    const replyTo=await validateReply(pool,parseId(requestedReply),activeConversation);
                    if(requestedReply&&!replyTo) return res.status(400).json({error:'Reply target unavailable.'});
                    await pool.query(
                        `INSERT INTO portal_team_chat (sender_name, sender_role, sender_key, conversation_key, body, reply_to)
                         VALUES ($1, $2, $3, $4, $5, $6)`,
                        [String(user.name || user.username).slice(0, 120), chosen[0], scope, activeConversation, body, replyTo]
                    );
                    return jsonRequest ? res.json({ok:true}) : res.redirect(303, endpoint + '?conversation=' + encodeURIComponent(activeConversation));
                }

                return res.status(400).json({ error: 'Unknown Team Chat action.' });
            }

            // Fetch only the current thread, not 1,000 message bodies from every authorized room.
            const before = parseId(req.query?.before);
            const search=typeof req.query?.q==='string'?req.query.q.trim().slice(0,120):'';
            const savedOnly=req.query?.saved==='1';
            const params=before?[activeConversation,before]:[activeConversation];
            const filters=[];
            if(search){params.push('%'+search.replace(/[\\%_]/g,'\\$&')+'%');filters.push('body ILIKE $'+params.length);}
            if(savedOnly){params.push(account);filters.push('id IN (SELECT message_id FROM portal_team_chat_bookmarks WHERE account_key=$'+params.length+')');}
            const extra=filters.length?' AND '+filters.join(' AND '):'';
            const rows = (await pool.query(
                `SELECT id, sender_key, sender_name, sender_role, conversation_key, body, created_at, updated_at, reply_to
                   FROM portal_team_chat WHERE conversation_key = $1 AND deleted_at IS NULL ${before ? 'AND id < $2' : ''}${extra}
                   ORDER BY id DESC LIMIT 101`, params
            )).rows;
            const hasOlder = rows.length > 100;
            const baseMessages = rows.slice(0,100).reverse().map(row => decorateMessage(row, scope, role));
            const {messages,pin}=await workflowDetails(pool,baseMessages,account,activeConversation);
            const summaries = (await pool.query(
                `SELECT DISTINCT ON (conversation_key) conversation_key, body, created_at, sender_name, sender_role
                   FROM portal_team_chat WHERE conversation_key = ANY($1::VARCHAR[]) AND deleted_at IS NULL
                   ORDER BY conversation_key, id DESC`, [Array.from(visible)]
            )).rows;
            const conversationSummaries = Object.fromEntries(summaries.map(row => [row.conversation_key, {
                latest:{body:row.body,created_at:row.created_at,sender_name:row.sender_name,sender_role:row.sender_role}
            }]));
            const unread = await workflowSummaries(pool,Array.from(visible),account,scope);
            for(const [key,stats] of Object.entries(unread)) conversationSummaries[key]={...conversationSummaries[key],...stats};
            const active = directory.find(item => item.key === activeConversation);
            if (feed) return res.json({messages, conversations:conversationSummaries, directory, active, hasOlder, viewer,pin,canPin:['admin','manager'].includes(role)});
            req.teamChat = {user,chosen,messages,csrf:security.createCsrfToken(scope),scope,viewer,endpoint,workspace,
                activeConversation,conversationTitle:active.label,conversationDescription:active.description,
                directory,conversationSummaries,hasOlder,pin,canPin:['admin','manager'].includes(role),canClear:role === 'admin'};
            return renderPage('team/chat/index', req, res, next);
        } catch (error) {
            console.error('Team Chat unavailable:', error.message);
            const action = req.method === 'POST' ? String(req.body?.action || 'send') : '';
            const jsonRequest = req.method === 'GET' && req.query?.view === 'messages'
                || String(req.headers.accept || '').includes('application/json') || ['edit', 'delete', 'clear'].includes(action) || workflowActions.has(action);
            if (jsonRequest) return res.status(503).json({ error: 'Team Chat is temporarily unavailable.' });
            return res.status(503).send('Team Chat is temporarily unavailable.');
        }
    }
}
