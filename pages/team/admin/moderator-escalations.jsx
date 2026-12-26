import { drawer } from '../../../lib/admin-sections.js';
import { localListControls } from '../../../lib/admin-list-controls.js';
import {escapeHtml as e} from '../../../lib/html.js';
import {adminMay,adminUsername} from '../../../lib/admin-auth.js';
import {adminHead,adminTopbar,adminErrorPage} from '../../../lib/admin-layout.js';
export default async function moderatorEscalations(req,res){
 const store=req.app.locals.portalStore;
 if(!await adminMay(req,store,'admin.dashboard.use'))return res.redirect(302,'/team/admin/login');
 await store.initialize();
 const actor=await adminUsername(store)||'admin';
 if(!['GET','POST'].includes(req.method))return res.status(405).send('Method not allowed.');
 if(req.method==='POST'){
  const id=Number(req.body?.id),note=String(req.body?.note||'').trim();
  if(!Number.isSafeInteger(id)||id<1||!note||note.length>2000)return res.redirect(303,'/team/admin/moderator-escalations?error=invalid');
  const ok=await store.resolveAdminEscalation(id,{note,actor});
  if(ok)await store.recordSecurityEvent({eventType:'admin_moderator_escalation_resolved',actor,subject:String(id),detail:'Admin resolved moderator escalation.'});
  return res.redirect(303,'/team/admin/moderator-escalations?'+(ok?'done=1':'error=stale'));
 }
 const history=req.query?.view==='history';
 const rows=await store.listEscalations(history ? {status:'resolved',adminResolved:true} : {status:'forwarded_admin'});
 const items=rows.map(x=>{
    const id=Number(x.id), drawerId='escalation-'+id;
    return `<article class="p2-compact-row" data-p2-filter-row="${e(x.category)}"><div><strong>${e(x.title)}</strong><p class="am-row-sub">#${id} · ${e(x.display_name||x.username)} · ${e(x.category)}</p></div><span class="am-pill ${history?"is-ok":"is-warn"}">${history?"Resolved":"Forwarded by Manager"}</span><button type="button" data-drawer-open="${drawerId}" class="admin-secondary-button">Review</button></article>${drawer({id:drawerId,title:x.title,subtitle:'Escalation #'+id,body:`<dl><dt>Originating moderator</dt><dd>${e(x.display_name||x.username)}</dd><dt>${history?"Resolved by":"Forwarded by"}</dt><dd>${e(x.manager_by||'Manager')}</dd><dt>Related record</dt><dd>${e(x.related_id||'Not specified')}</dd><dt>Reason</dt><dd>${e(x.explanation)}</dd><dt>${history?"Resolution":"Manager guidance"}</dt><dd>${e(x.manager_note||'No note')}</dd></dl>${history?"":`<form method="POST" class="am-form"><input type="hidden" name="id" value="${id}"><label>Resolution / guidance<textarea name="note" rows="3" maxlength="2000" required></textarea></label><button class="admin-button" type="submit" data-confirm="Resolve this escalation?">Resolve escalation</button></form>`}`})}`;
 }).join('');
 const list=`<nav class="am-chips" aria-label="Escalation state"><a class="am-chip-link" href="/team/admin/moderator-escalations"${!history?' aria-current="true"':""}>Awaiting review</a><a class="am-chip-link" href="/team/admin/moderator-escalations?view=history"${history?' aria-current="true"':""}>Admin-resolved history</a></nav><section data-p2-list><h2>${history?"Admin-resolved history":"Awaiting Admin review"}</h2>${localListControls({label:history?'Search resolved escalations':'Search forwarded escalations',options:[...new Set(rows.map(row=>row.category))].map(value=>[value,value]),count:rows.length,bounded:true})}${items}<p class="am-empty" data-p2-empty hidden>${history?"No matching Admin-resolved escalations.":"No matching forwarded escalations. New matters appear here after a Manager forwards them."}</p></section>`;

 return res.send('<!doctype html><html lang="en"><head>'+adminHead('Moderator escalations')+'</head><body>'+adminTopbar('moderator-escalations')+'<main id="admin-main" tabindex="-1" class="admin-container"><header class="admin-page-header"><p class="admin-eyebrow">TEAM GOVERNANCE</p><h1>Moderator escalations</h1><p>Review matters that were forwarded by the System Manager because they require Admin authority.</p></header>'+(req.query?.done?'<p role="status">Escalation resolved.</p>':'')+(req.query?.error?'<p role="alert">This escalation changed or the details were invalid. Refresh and try again.</p>':'')+list+'</main></body></html>');
}
