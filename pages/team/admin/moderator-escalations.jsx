import {escapeHtml as e} from '../../../lib/html.js';
import {adminMay,adminUsername} from '../../../lib/admin-auth.js';
import {adminHead,adminTopbar,adminErrorPage} from '../../../lib/admin-layout.js';
export default async function moderatorEscalations(req,res){
 const store=req.app.locals.portalStore;
 if(!await adminMay(req,store,'admin.dashboard.use'))return res.redirect(302,'/team/admin/login');
 await store.initialize();
 const actor=await adminUsername(store)||'admin';
 if(req.method==='POST'){
  const id=Number(req.body?.id),note=String(req.body?.note||'').trim();
  if(!Number.isSafeInteger(id)||id<1||note.length>2000)return res.redirect(303,'/team/admin/moderator-escalations?error=invalid');
  const ok=await store.resolveAdminEscalation(id,{note,actor});
  if(ok)await store.recordSecurityEvent({eventType:'admin_moderator_escalation_resolved',actor,subject:String(id),detail:'Admin resolved moderator escalation.'});
  return res.redirect(303,'/team/admin/moderator-escalations?'+(ok?'done=1':'error=stale'));
 }
 const rows=await store.listEscalations({status:'forwarded_admin'});
 const items=rows.map(x=>'<article class="am-card" style="margin:14px 0;padding:18px"><div class="am-card-head"><div><h2>#'+Number(x.id)+' · '+e(x.title)+'</h2><p>From '+e(x.display_name||x.username)+' · '+e(x.category)+' · '+e(x.created_at)+'</p></div><span class="am-status-pill">Forwarded by Manager</span></div><p>'+e(x.explanation)+'</p><form method="POST"><input type="hidden" name="id" value="'+Number(x.id)+'"><label>Resolution / guidance<textarea name="note" rows="3" maxlength="2000" required></textarea></label><button class="admin-primary-button" type="submit">Resolve escalation</button></form></article>').join('')||'<section class="am-card"><p>No escalations have been forwarded to Admin.</p></section>';
 return res.send('<!doctype html><html lang="en"><head>'+adminHead('Moderator escalations')+'</head><body>'+adminTopbar('moderator-escalations')+'<main id="admin-main" tabindex="-1" class="admin-container"><header class="admin-page-header"><p class="admin-eyebrow">TEAM GOVERNANCE</p><h1>Moderator escalations</h1><p>Review matters that were forwarded by the System Manager because they require Admin authority.</p></header>'+(req.query?.done?'<p role="status">Escalation resolved.</p>':'')+(req.query?.error?'<p role="alert">This escalation changed or the details were invalid. Refresh and try again.</p>':'')+items+'</main></body></html>');
}
