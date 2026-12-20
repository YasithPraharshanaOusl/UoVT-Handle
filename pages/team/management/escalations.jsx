import {managementHead,managementTopbar,managementEnd,managementPage} from '../../../lib/management-layout.js';
import {escapeHtml as e} from '../../../lib/html.js';
import {managementCan} from '../../../lib/management-auth.js';
export default async function escalationsPage(req,res){
 const {manager,store}=req.management;
 if(!manager||!managementCan(manager,'management.moderators.manage'))return res.redirect(302,'/team/management/login');
 if(req.method==='POST'){
  const b=req.body||{},id=Number(b.id),status=String(b.status||''),note=String(b.note||'').trim();
  if(!Number.isSafeInteger(id)||id<1||!['returned','forwarded_admin','resolved'].includes(status)||note.length>2000)return res.status(400).send('Choose a valid decision and note.');
  const ok=await store.updateEscalation(id,{status,note,actor:manager.username});
  await store.recordSecurityEvent({eventType:'moderator_escalation_'+status,actor:manager.username,subject:String(id),detail:'Manager updated moderator escalation.'});
  return res.redirect(303,'/team/management/escalations?'+(ok?'saved=1':'stale=1'));
 }
 const [openRows,returnedRows]=await Promise.all([store.listEscalations({status:'open'}),store.listEscalations({status:'returned'})]); const rows=[...openRows,...returnedRows].sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
 const items=rows.map(x=>'<article class="mod-panel"><div class="mod-escalation-head"><strong>#'+Number(x.id)+' · '+e(x.title)+'</strong><span>'+e(x.status)+'</span></div><p>'+e(x.explanation)+'</p><small>From '+e(x.display_name||x.username)+' · '+e(x.category)+' · '+e(x.created_at)+'</small><form method="POST"><input type="hidden" name="id" value="'+Number(x.id)+'"><label>Manager decision note<textarea name="note" rows="2" maxlength="2000">'+e(x.manager_note||'')+'</textarea></label><div class="mod-decision-row"><button class="admin-secondary-button" name="status" value="returned">Return with guidance</button><button class="admin-secondary-button" name="status" value="forwarded_admin">Forward to Admin</button><button class="admin-primary-button" name="status" value="resolved">Resolve</button></div></form></article>').join('')||'<section class="mw-content-card"><p>No escalations are waiting.</p></section>';
 const body='<header class="mgmt-page-head"><div><p class="mgmt-eyebrow">MODERATOR OPERATIONS</p><h1>Escalations</h1><p>Review issues moderators cannot resolve within their assigned authority. Forward Admin-only decisions to the Admin Workspace.</p></div></header>'+(req.query?.saved?'<p class="mw-inline-notice is-success">Escalation updated.</p>':'')+(req.query?.stale?'<p class="mw-inline-notice is-error">This escalation has already changed. Refresh the list.</p>':'')+'<section class="mgmt-section">'+items+'</section>';
 return res.send('<!doctype html><html lang="en"><head>'+managementHead('Moderator escalations')+'<link rel="stylesheet" href="/css/moderator-workspace.css"></head><body>'+managementTopbar('escalations',manager,req.management.csrfToken)+managementPage(body)+managementEnd()+'</body></html>');
}
