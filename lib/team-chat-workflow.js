// All calls are made only after team-chat.js validates the actor and current room.
export const workflowActions = new Set(['read','bookmark','pin']);
export async function chatWorkflowAction(pool, {action, room, account, role, id, enabled}) {
    if (!id) return {status:400,error:'Invalid message.'};
    if (action==='pin' && !['admin','manager'].includes(role)) return {status:403,error:'Only team leads can pin messages.'};
    const found = await pool.query('SELECT id FROM portal_team_chat WHERE id = $1 AND conversation_key = $2 AND deleted_at IS NULL',[id,room]);
    if (!found.rows.length) return {status:404,error:'Message unavailable.'};
    if(action==='read') {
        await pool.query(`INSERT INTO portal_team_chat_reads (account_key, conversation_key, last_read_id) VALUES ($1,$2,$3)
            ON CONFLICT (account_key, conversation_key) DO UPDATE SET last_read_id = GREATEST(portal_team_chat_reads.last_read_id, EXCLUDED.last_read_id)`,[account,room,id]);
    } else if(action==='bookmark') {
        await pool.query(enabled ? 'INSERT INTO portal_team_chat_bookmarks (account_key,message_id) VALUES ($1,$2) ON CONFLICT DO NOTHING'
            : 'DELETE FROM portal_team_chat_bookmarks WHERE account_key=$1 AND message_id=$2',[account,id]);
    } else if(action==='pin') {
        await pool.query(enabled ? `INSERT INTO portal_team_chat_pins (conversation_key,message_id) VALUES ($1,$2)
          ON CONFLICT (conversation_key) DO UPDATE SET message_id=EXCLUDED.message_id`
            : 'DELETE FROM portal_team_chat_pins WHERE conversation_key=$1 AND message_id=$2',[room,id]);
    }
    return {status:200,ok:true};
}

export async function validateReply(pool, id, room) {
    if(!id) return null;
    const r=await pool.query('SELECT id FROM portal_team_chat WHERE id=$1 AND conversation_key=$2 AND deleted_at IS NULL',[id,room]);
    return r.rows[0]?.id ?? null;
}

export async function workflowDetails(pool, messages, account, room) {
    const ids=messages.map(m=>m.id);
    const [saved,replies,pin]=await Promise.all([
        pool.query('SELECT message_id FROM portal_team_chat_bookmarks WHERE account_key=$1 AND message_id = ANY($2::BIGINT[])',[account,ids]),
        pool.query(`SELECT id, sender_name, body FROM portal_team_chat WHERE conversation_key=$1 AND deleted_at IS NULL
            AND id = ANY($2::BIGINT[])`,[room,messages.map(m=>m.reply_to).filter(Boolean)]),
        pool.query(`SELECT m.id,m.sender_name,m.body FROM portal_team_chat_pins p
            JOIN portal_team_chat m ON m.id=p.message_id AND m.conversation_key=p.conversation_key
            WHERE p.conversation_key=$1 AND m.deleted_at IS NULL`,[room])
    ]);
    const savedIds=new Set(saved.rows.map(m=>String(m.message_id))), refs=new Map(replies.rows.map(m=>[String(m.id),m]));
    return {messages:messages.map(m=>{const r=refs.get(String(m.reply_to));return {...m,saved:savedIds.has(String(m.id)),reply:m.reply_to?{id:m.reply_to,sender:r?.sender_name||'Message unavailable',body:r?.body.slice(0,180)||''}:null};}),pin:pin.rows[0]||null};
}

export async function workflowSummaries(pool, keys, account, sender) {
    // No body data here and no data outside the authorized directory.
    const r=await pool.query(`SELECT k.conversation_key, u.unread, b.saved
        FROM unnest($1::VARCHAR[]) k(conversation_key)
        LEFT JOIN portal_team_chat_reads r ON r.account_key=$2 AND r.conversation_key=k.conversation_key
        CROSS JOIN LATERAL (SELECT COUNT(*) AS unread FROM portal_team_chat m
          WHERE m.conversation_key=k.conversation_key AND m.deleted_at IS NULL
          AND m.id>COALESCE(r.last_read_id,0) AND m.sender_key IS DISTINCT FROM $3) u
        CROSS JOIN LATERAL (SELECT COUNT(*) AS saved FROM portal_team_chat_bookmarks mark
          JOIN portal_team_chat m ON m.id=mark.message_id
          WHERE mark.account_key=$2 AND m.conversation_key=k.conversation_key AND m.deleted_at IS NULL) b`,[keys,account,sender]);
    return Object.fromEntries(r.rows.map(m=>[m.conversation_key,{unread:Number(m.unread)||0,saved:Number(m.saved)||0}]));
}
