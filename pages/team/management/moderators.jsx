import { escapeHtml as e } from '../../../lib/html.js';
import { hashPassword } from '../../../lib/password-hash.js';
import { managementCan, } from '../../../lib/management-auth.js';
import { managementHead, managementTopbar, managementEnd, managementPage } from '../../../lib/management-layout.js';

const HERE='/team/management/moderators';
const WORKSTREAMS=['students','resources','support'];
const CAPABILITIES=['students.view','students.approve','resources.view','resources.approve','resources.reject','support.view','support.reply','support.resolve'];
const id=value=>/^\d{1,12}$/.test(String(value||''))?Number(value):0;
const checked=(value,expected)=>Array.isArray(value)&&value.includes(expected)?' checked':'';
const notice=req=>req.query?.ok?'<p class="mw-inline-notice is-success" role="status">'+e(req.query.ok)+'</p>':req.query?.err?'<p class="mw-inline-notice is-error" role="alert">'+e(req.query.err)+'</p>':'';

export default async function moderatorsPage(req,res) {
 const {manager,store}=req.management;
 if(!manager||!managementCan(manager,'management.moderators.manage')) return res.redirect(302,'/team/management/login');
 const go=(message,error=false)=>res.redirect(303,HERE+'?'+(error?'err':'ok')+'='+encodeURIComponent(message));
 try {
  if(req.method==='POST') {
   const b=req.body||{}, action=String(b.action||''), actor=manager.username;
   if(action==='type_create') {
    const name=String(b.name||'').trim(),description=String(b.description||'').trim();
    if(name.length<2||name.length>80||description.length>300)return go('Enter a type name (2–80 characters) and a description under 300 characters.',true);
    await store.createType({name,description,actor}); await store.audit(actor,manager.isAdmin?'admin':'manager','moderator_type.created','moderator_type',name,{description}); await store.recordSecurityEvent({eventType:'moderator_type_created',actor,subject:name,detail:'Moderator type created.'});
    return go('Moderator type created.');
   }
   if(action==='type_update') {
    const typeId=id(b.typeId),name=String(b.name||'').trim(),description=String(b.description||'').trim();
    if(!typeId||name.length<2||name.length>80||description.length>300)return go('Check the moderator type details.',true);
    await store.updateType(typeId,{name,description,active:b.active==='on'}); await store.audit(actor,manager.isAdmin?'admin':'manager','moderator_type.updated','moderator_type',typeId,{name,description,active:b.active==='on'}); await store.recordSecurityEvent({eventType:'moderator_type_updated',actor,subject:String(typeId),detail:'Moderator type updated.'});
    return go('Moderator type updated.');
   }
   if(action==='moderator_create') {
    const username=String(b.username||'').trim().toLowerCase(),displayName=String(b.displayName||'').trim(),email=String(b.email||'').trim(),password=String(b.password||'');
    if(!/^[A-Za-z0-9._@-]{4,40}$/.test(username)||displayName.length<2||displayName.length>100||password.length<12||password.length>128)return go('Use a valid username, display name and temporary password (12+ characters).',true);
    if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return go('Enter a valid email address.',true);
    const existing=await store.findModerator(username); if(existing)return go('That moderator username is already in use.',true);
    const {salt,hash}=await hashPassword(password);
    const row=await store.createModerator({username,displayName,email,passwordSalt:salt,passwordHash:hash,actor,typeIds:(Array.isArray(b.typeIds)?b.typeIds:[b.typeIds].filter(Boolean)).map(Number)}); await store.audit(actor,manager.isAdmin?'admin':'manager','moderator.created','moderator',row.id,{username,displayName});
    await store.recordSecurityEvent({eventType:'moderator_created',actor,subject:username,detail:'Moderator account created by Manager.'});
    return go('Moderator account created. They must change the temporary password after signing in.');
   }
   if(action==='moderator_status') {
    const moderatorId=id(b.moderatorId),status=String(b.status||'');
    if(!moderatorId||!['active','suspended','deactivated'].includes(status))return go('Choose a valid account status.',true);
    await store.setModeratorStatus(moderatorId,status,actor);
    await store.recordSecurityEvent({eventType:'moderator_status_changed',actor,subject:String(moderatorId),detail:'Moderator status changed to '+status+'.'});
    return go('Moderator account status updated. Existing sessions were revoked when access was reduced.');
   }
   if(action==='assign') {
    const moderatorId=id(b.moderatorId); if(!moderatorId||!await store.findModeratorById(moderatorId))return go('Choose a valid moderator.',true);
    let assignmentScope={}; try { assignmentScope=JSON.parse(String(b.scopeJson||'{}')); } catch { return go('Scope must be valid JSON.',true); } if(!assignmentScope||typeof assignmentScope!=='object'||Array.isArray(assignmentScope)) return go('Scope must be a JSON object.',true); const responsibilities=WORKSTREAMS.filter(w=>(Array.isArray(b.workstreams)?b.workstreams:[b.workstreams]).includes(w)).map(workstream=>({workstream,scope:assignmentScope}));
    const permissions=CAPABILITIES.filter(cap=>(Array.isArray(b.permissions)?b.permissions:[b.permissions]).includes(cap)).map(capability=>({capability,scope:assignmentScope}));
    await store.setModeratorAssignments(moderatorId,{typeIds:(Array.isArray(b.typeIds)?b.typeIds:[b.typeIds].filter(Boolean)).map(Number),responsibilities,permissions},actor);
    await store.deleteSessionsFor?.((await store.findModeratorById(moderatorId)).username,'moderator');
    return go('Responsibilities and explicit permissions saved.');
   }
   return go('Unsupported action.',true);
  }
  const [types,moderators,escalations]=await Promise.all([store.listTypes(),store.listModerators(),store.listEscalations({status:'open'})]);
  const typeOptions=types.filter(t=>t.active).map(t=>'<option value="'+Number(t.id)+'">'+e(t.name)+'</option>').join('');
  const typeChoices=types.filter(t=>t.active).map(t=>'<label><input type="checkbox" name="typeIds" value="'+Number(t.id)+'"><span>'+e(t.name)+'</span></label>').join('');
  const typeRows=types.map(t=>'<form method="POST" class="mod-type-row"><input type="hidden" name="action" value="type_update"><input type="hidden" name="typeId" value="'+Number(t.id)+'"><div><strong>'+e(t.name)+'</strong><small>'+Number(t.assigned_count||0)+' assigned</small></div><label>Type name<input name="name" maxlength="80" value="'+e(t.name)+'" required></label><label>Description<input name="description" maxlength="300" value="'+e(t.description||'')+'"></label><label class="mod-check"><input type="checkbox" name="active"'+(t.active?' checked':'')+'> Active</label><button class="admin-secondary-button" type="submit">Save type</button></form>').join('');
  const accountRows=moderators.map(m=>'<article class="mod-account"><div class="mod-account-main"><span class="mod-avatar">'+e((m.display_name||m.username).slice(0,1).toUpperCase())+'</span><div><strong>'+e(m.display_name)+'</strong><small>@'+e(m.username)+' · '+e(m.email||'No email')+'</small><small>'+e(m.types.map(t=>t.name).join(', ')||'No type assigned')+'</small></div><span class="mod-status is-'+e(m.status)+'">'+e(m.status)+'</span></div><details><summary>Manage responsibilities &amp; permissions</summary><form method="POST" class="mod-assign-form"><input type="hidden" name="action" value="assign"><input type="hidden" name="moderatorId" value="'+Number(m.id)+'"><fieldset><legend>Moderator types</legend><div class="mod-choice-grid">'+types.filter(t=>t.active).map(t=>'<label><input type="checkbox" name="typeIds" value="'+Number(t.id)+'"'+checked(m.types.map(x=>String(x.id)),String(t.id))+'>'+e(t.name)+'</label>').join('')+'</div></fieldset><fieldset><legend>Work responsibilities</legend><div class="mod-choice-grid">'+WORKSTREAMS.map(w=>'<label><input type="checkbox" name="workstreams" value="'+w+'"'+checked(m.responsibilities.filter(x=>x.active).map(x=>x.workstream),w)+'>'+({students:'Student accounts',resources:'Academic resources',support:'Support operations'}[w])+'</label>').join('')+'</div></fieldset><label>Assignment scope (JSON)<textarea name="scopeJson" rows="3" maxlength="4000" placeholder="{}">'+e(JSON.stringify(m.responsibilities[0]?.scope||{}))+'</textarea><small>Optional filters: departmentIds, universityIds, facultyIds, degreeCourseIds, categories, semesters. Empty object means no additional scope restriction.</small></label><fieldset><legend>Explicit permissions</legend><p>Type labels do not grant access. Select each action this moderator may perform.</p><div class="mod-choice-grid">'+CAPABILITIES.map(cap=>'<label><input type="checkbox" name="permissions" value="'+cap+'"'+checked(m.permissions,cap)+'>'+e(cap)+'</label>').join('')+'</div></fieldset><button class="admin-primary-button" type="submit">Save access</button></form><form method="POST" class="mod-status-form"><input type="hidden" name="action" value="moderator_status"><input type="hidden" name="moderatorId" value="'+Number(m.id)+'"><label>Account status<select name="status"><option value="active"'+(m.status==='active'?' selected':'')+'>Active</option><option value="suspended"'+(m.status==='suspended'?' selected':'')+'>Suspended</option><option value="deactivated"'+(m.status==='deactivated'?' selected':'')+'>Deactivated</option></select></label><button class="admin-secondary-button" type="submit">Update status</button></form></details></article>').join('');
  const body='<header class="mgmt-page-head"><div><p class="mgmt-eyebrow">TEAM GOVERNANCE</p><h1>Moderator management</h1><p>Create moderator types, accounts and specific access assignments. Type names are labels only; permissions are always granted individually.</p></div></header>'+notice(req)+
   '<section class="mw-content-card mod-create-grid"><div><h2>Create moderator type</h2><p>Types are flexible labels. You can add as many as your operation needs.</p><form method="POST" class="mod-form"><input type="hidden" name="action" value="type_create"><label>Type name<input name="name" required minlength="2" maxlength="80" placeholder="e.g. Student Account Reviewer"></label><label>Description<textarea name="description" maxlength="300" rows="2"></textarea></label><button class="admin-primary-button" type="submit">Create type</button></form></div><div><h2>Create moderator account</h2><p>Each moderator gets an individual sign-in. A password change is required on first access.</p><form method="POST" class="mod-form"><input type="hidden" name="action" value="moderator_create"><label>Username<input name="username" required minlength="4" maxlength="40" autocomplete="off"></label><label>Display name<input name="displayName" required maxlength="100"></label><label>Email (optional)<input name="email" type="email" maxlength="254"></label><label>Temporary password<input name="password" type="password" required minlength="12" maxlength="128" autocomplete="new-password"></label><fieldset class="mod-initial-types"><legend>Initial moderator types</legend><div class="mod-type-options">'+(typeChoices||'<p class="mod-no-types">Create a moderator type first, or leave this blank.</p>')+'</div><small>These are organisational labels only. They do not grant permissions.</small></fieldset><button class="admin-primary-button" type="submit">Create moderator</button></form></div></section>'+
   '<section class="mgmt-section"><div class="mgmt-section-heading"><div><h2>Moderator types</h2><p>'+types.length+' types · '+types.filter(t=>t.active).length+' active</p></div></div><div class="mod-type-list">'+(typeRows||'<p>No moderator types yet.</p>')+'</div></section>'+
   '<section class="mgmt-section"><div class="mgmt-section-heading"><div><h2>Moderator accounts</h2><p>'+moderators.length+' accounts · '+moderators.filter(m=>m.status==='active').length+' active · '+escalations.length+' open escalations</p></div><a class="admin-secondary-button" href="/team/management/escalations">Review escalations</a></div><div class="mod-account-list">'+(accountRows||'<p>No moderators have been created yet.</p>')+'</div></section>';
  return res.send('<!doctype html><html lang="en"><head>'+managementHead('Moderator management')+'<link rel="stylesheet" href="/css/moderator-workspace.css"></head><body>'+managementTopbar('moderators',manager,req.management.csrfToken)+managementPage(body)+managementEnd()+'</body></html>');
 } catch(error) { console.error('Moderator management failed:',error); return res.status(503).send('Moderator management is temporarily unavailable.'); }
}
