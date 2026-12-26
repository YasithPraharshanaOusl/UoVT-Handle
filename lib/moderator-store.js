// Relational data access for the independent Moderator Workspace.
const WORKSTREAMS = new Set(['students', 'resources', 'support']);
const CAPABILITIES = new Set([
  'students.view', 'students.approve',
  'resources.view', 'resources.approve', 'resources.reject',
  'support.view', 'support.reply', 'support.resolve'
]);
const json = value => {
  if (value && typeof value === 'object') return value;
  try { return JSON.parse(String(value || '{}')); } catch { return {}; }
};
const safeScope = value => {
  const scope = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const out = {};
  for (const key of ['universityIds','facultyIds','departmentIds','degreeCourseIds','categories','semesters']) {
    if (Array.isArray(scope[key])) out[key] = scope[key].slice(0,100).map(x => typeof x === 'number' ? x : String(x).slice(0,80));
  }
  return out;
};

export function createModeratorStore({ getPool }) {
  async function listTypes({ includeInactive = true } = {}) {
    const result = await getPool().query(`SELECT t.*, COUNT(a.moderator_id) AS assigned_count
      FROM portal_moderator_types t LEFT JOIN portal_moderator_type_assignments a ON a.type_id=t.id
      ${includeInactive ? '' : 'WHERE t.active = TRUE'}
      GROUP BY t.id ORDER BY t.active DESC, LOWER(t.name)`);
    return result.rows;
  }
  async function createType({ name, description, actor }) {
    const result = await getPool().query(`INSERT INTO portal_moderator_types (name,description,created_by)
      VALUES ($1,$2,$3) RETURNING *`, [name,description,actor]);
    return result.rows[0] || null;
  }
  async function updateType(id, { name, description, active }) {
    const result = await getPool().query(`UPDATE portal_moderator_types SET name=$2,description=$3,active=$4,updated_at=NOW()
      WHERE id=$1 RETURNING *`, [id,name,description,active]);
    return result.rows[0] || null;
  }
  async function listModerators() {
    const [base, typeRows, responsibilityRows, permissionRows] = await Promise.all([
      getPool().query(`SELECT id,username,display_name,email,status,must_change_password,last_login_at,created_at
        FROM portal_moderators ORDER BY created_at DESC`),
      getPool().query(`SELECT a.moderator_id,t.id,t.name FROM portal_moderator_type_assignments a
        JOIN portal_moderator_types t ON t.id=a.type_id ORDER BY LOWER(t.name)`),
      getPool().query(`SELECT moderator_id,workstream,scope_json,active FROM portal_moderator_responsibilities`),
      getPool().query(`SELECT moderator_id,capability FROM portal_moderator_permissions`)
    ]);
    return base.rows.map(row => ({
      ...row,
      types:typeRows.rows.filter(item=>String(item.moderator_id)===String(row.id)).map(item=>({id:item.id,name:item.name})),
      responsibilities:responsibilityRows.rows.filter(item=>String(item.moderator_id)===String(row.id)).map(item=>({workstream:item.workstream,scope:json(item.scope_json),active:Boolean(item.active)})),
      permissions:permissionRows.rows.filter(item=>String(item.moderator_id)===String(row.id)).map(item=>item.capability)
    }));
  }
  async function findModerator(username) {
    const result = await getPool().query('SELECT * FROM portal_moderators WHERE LOWER(username)=LOWER($1) LIMIT 1',[username]);
    return result.rows[0] || null;
  }
  async function findModeratorById(id) {
    const result = await getPool().query('SELECT * FROM portal_moderators WHERE id=$1 LIMIT 1',[id]);
    return result.rows[0] || null;
  }
  async function createModerator({username,displayName,email,passwordSalt,passwordHash,actor,typeIds=[]}) {
    const client=await getPool().connect();
    try {
      await client.query('BEGIN');
      const result=await client.query(`INSERT INTO portal_moderators
        (username,display_name,email,password_salt,password_hash,created_by)
        VALUES ($1,$2,$3,$4,$5,$6) RETURNING id,username`,
        [username,displayName,email||null,passwordSalt,passwordHash,actor]);
      const id=result.rows[0].id;
      for (const typeId of [...new Set(typeIds.map(Number))]) {
        await client.query(`INSERT INTO portal_moderator_type_assignments (moderator_id,type_id,assigned_by)
          SELECT $1,id,$3 FROM portal_moderator_types WHERE id=$2 AND active=TRUE ON CONFLICT DO NOTHING`,[id,typeId,actor]);
      }
      await client.query('COMMIT');
      return result.rows[0];
    } catch(error) { await client.query('ROLLBACK').catch(()=>{}); throw error; }
    finally { client.release(); }
  }
  async function setModeratorStatus(id,status,actor) {
    if(!['active','suspended','deactivated'].includes(status)) return false;
    const result=await getPool().query(`UPDATE portal_moderators SET status=$2,
      deactivated_at=CASE WHEN $2='deactivated' THEN NOW() ELSE NULL END,updated_at=NOW() WHERE id=$1`,[id,status]);
    if(result.rowCount && status!=='active') await getPool().query("DELETE FROM portal_sessions WHERE username=(SELECT username FROM portal_moderators WHERE id=$1) AND session_type='moderator'",[id]);
    await audit(actor,'manager','moderator.status_changed','moderator',id,{status});
    return result.rowCount===1;
  }
  async function setModeratorAssignments(id,{typeIds=[],responsibilities=[],permissions=[]},actor) {
    const client=await getPool().connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM portal_moderator_type_assignments WHERE moderator_id=$1',[id]);
      for(const typeId of [...new Set(typeIds.map(Number))]) await client.query(
        `INSERT INTO portal_moderator_type_assignments(moderator_id,type_id,assigned_by)
         SELECT $1,id,$3 FROM portal_moderator_types WHERE id=$2 AND active=TRUE ON CONFLICT DO NOTHING`,[id,typeId,actor]);
      await client.query('DELETE FROM portal_moderator_responsibilities WHERE moderator_id=$1',[id]);
      for(const item of responsibilities) if(WORKSTREAMS.has(item.workstream)) await client.query(
        `INSERT INTO portal_moderator_responsibilities(moderator_id,workstream,scope_json,assigned_by)
         VALUES($1,$2,$3,$4)`,[id,item.workstream,JSON.stringify(safeScope(item.scope)),actor]);
      await client.query('DELETE FROM portal_moderator_permissions WHERE moderator_id=$1',[id]);
      for(const item of permissions) if(CAPABILITIES.has(item.capability)) await client.query(
        `INSERT INTO portal_moderator_permissions(moderator_id,capability,scope_json,granted_by)
         VALUES($1,$2,$3,$4)`,[id,item.capability,JSON.stringify(safeScope(item.scope)),actor]);
      await client.query('COMMIT');
    } catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}
    finally{client.release();}
    await audit(actor,'manager','moderator.assignments_changed','moderator',id,{typeIds,responsibilities,permissions});
    return true;
  }
  async function getModeratorAccess(id) {
    const [moderator,grants,responsibilities]=await Promise.all([
      findModeratorById(id),
      getPool().query('SELECT capability,scope_json FROM portal_moderator_permissions WHERE moderator_id=$1',[id]),
      getPool().query('SELECT workstream,scope_json,active FROM portal_moderator_responsibilities WHERE moderator_id=$1',[id])
    ]);
    return {moderator,permissions:grants.rows.map(row=>({capability:row.capability,scope:json(row.scope_json)})),
      responsibilities:responsibilities.rows.map(row=>({workstream:row.workstream,scope:json(row.scope_json),active:Boolean(row.active)}))};
  }
  async function authenticateModerator(username) { return findModerator(username); }
  async function touchModeratorLogin(id) {
    await getPool().query('UPDATE portal_moderators SET last_login_at=NOW() WHERE id=$1',[id]);
  }
  async function changeModeratorPassword(id,salt,hash) {
    await getPool().query('UPDATE portal_moderators SET password_salt=$2,password_hash=$3,must_change_password=FALSE,updated_at=NOW() WHERE id=$1',[id,salt,hash]);
    const row=await findModeratorById(id);
    if(row) await getPool().query("DELETE FROM portal_sessions WHERE username=$1 AND session_type='moderator'",[row.username]);
  }
  async function createEscalation({moderatorId,category,relatedId,title,explanation}) {
    const result=await getPool().query(`INSERT INTO portal_moderator_escalations
      (moderator_id,category,related_id,title,explanation) VALUES($1,$2,$3,$4,$5) RETURNING *`,
      [moderatorId,category,relatedId||null,title,explanation]);
    return result.rows[0]||null;
  }
  async function listEscalations({moderatorId=null,status=null,adminResolved=false}={}) {
    const result=await getPool().query(`SELECT e.*,m.username,m.display_name FROM portal_moderator_escalations e
      JOIN portal_moderators m ON m.id=e.moderator_id
      WHERE ($1::bigint IS NULL OR e.moderator_id=$1) AND ($2::text IS NULL OR e.status=$2)
      ${adminResolved === true ? "AND e.status='resolved' AND EXISTS (SELECT 1 FROM portal_moderator_audit AS a WHERE a.target_type='escalation' AND a.target_id=e.id::TEXT AND a.actor_role='admin' AND a.action='escalation.admin_resolved')" : ""}
      ORDER BY e.created_at DESC LIMIT 200`,[moderatorId,status]);
    return result.rows;
  }
  async function updateEscalation(id,{status,note,actor}) {
    if(!['returned','forwarded_admin','resolved'].includes(status)) return false;
    const result=await getPool().query(`UPDATE portal_moderator_escalations SET status=$2,manager_note=$3,manager_by=$4,updated_at=NOW()
      WHERE id=$1 AND status IN ('open','returned')`,[id,status,note,actor]);
    if(result.rowCount) await audit(actor,'manager','escalation.'+status,'escalation',id,{note});
    return result.rowCount===1;
  }
  async function resolveAdminEscalation(id,{note,actor}) {
    const result=await getPool().query(`UPDATE portal_moderator_escalations SET status='resolved',manager_note=$2,manager_by=$3,updated_at=NOW()
      WHERE id=$1 AND status='forwarded_admin'`,[id,note,actor]);
    if(result.rowCount) await audit(actor,'admin','escalation.admin_resolved','escalation',id,{note});
    return result.rowCount===1;
  }
  async function audit(actor,role,action,targetType,targetId,details={}) {
    await getPool().query(`INSERT INTO portal_moderator_audit(actor,actor_role,action,target_type,target_id,details_json)
      VALUES($1,$2,$3,$4,$5,$6)`,[actor,role,action,targetType,String(targetId??''),JSON.stringify(details)]);
  }
  async function listAudit({moderatorId=null,actor=null,limit=100}={}) {
    const result=await getPool().query(`SELECT * FROM portal_moderator_audit
      WHERE ($1::text IS NULL OR target_id=$1) AND ($2::text IS NULL OR actor=$2) ORDER BY created_at DESC LIMIT $3`,[moderatorId===null?null:String(moderatorId),actor,Math.min(200,Math.max(1,Number(limit)||100))]);
    return result.rows;
  }
  return {listTypes,createType,updateType,listModerators,findModerator,findModeratorById,authenticateModerator,createModerator,setModeratorStatus,
    setModeratorAssignments,getModeratorAccess,touchModeratorLogin,changeModeratorPassword,createEscalation,listEscalations,updateEscalation,resolveAdminEscalation,audit,listAudit};
}
