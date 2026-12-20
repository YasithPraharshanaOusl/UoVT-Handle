import {managementHead} from '../../../lib/management-layout.js';
import {escapeHtml as e} from '../../../lib/html.js';
const includes=(list,value)=>!Array.isArray(list)||!list.length||list.map(String).includes(String(value??''));
const within=(row,scope)=>includes(scope.universityIds,row.university_id)&&includes(scope.departmentIds,row.department_id)&&includes(scope.degreeCourseIds,row.degree_course_id)&&includes(scope.categories,row.category)&&includes(scope.semesters,row.semester);
export default async function tasks(req,res){
 const u=req.moderator.user,s=req.moderator.store,can=req.moderator.can;
 const streams=u.responsibilities.filter(x=>x.active),scopeFor=w=>streams.find(x=>x.workstream===w)?.scope||{};
 if(req.method==='POST'){
  const b=req.body||{},action=String(b.action||''),actor=u.username;
  if(action==='approve_student'&&can('students.approve','students')){
   const username=String(b.username||''),scope=scopeFor('students');
   const pending=await s.getAdminUsers({scope:'approval-pending',paged:true,page:1,pageSize:100});
   const student=(pending.users||[]).find(x=>x.username===username);
   if(!student||!within(student,scope))return res.status(403).send('This student is outside your assigned scope or is no longer awaiting approval.');
   const result=await s.approveUserAccount(username,actor,{unblockDevice:false});
   if(!result.approved)return res.status(409).send('The student account has already changed.');
   await s.audit(actor,'moderator','student.account.approved','student',username,{});
   await s.recordSecurityEvent({eventType:'moderator_student_approved',actor,subject:username,detail:'Student account approved by assigned moderator.'});
   return res.redirect(303,'/team/moderator/tasks?workstream=students&done=student');
  }
  if(action==='review_resource'&&(can('resources.approve','resources')||can('resources.reject','resources'))){
   const id=Number(b.id),decision=String(b.decision||''),scope=scopeFor('resources');
   if(!Number.isSafeInteger(id)||id<1||!['approve','reject'].includes(decision)||!can('resources.'+decision,'resources'))return res.status(403).send('That resource action is not assigned to your account.');
   const submission=(await s.listAdminRepresentativeSubmissions()).find(x=>Number(x.id)===id);
   if(!submission||!within(submission,scope))return res.status(403).send('This resource is outside your assigned scope or is no longer awaiting review.');
   const changed=await s.reviewRepresentativeSubmission(id,decision==='approve',actor,String(b.note||'').slice(0,500),{audience:'own'});
   if(!changed)return res.status(409).send('The resource submission has already changed.');
   await s.audit(actor,'moderator','resource.'+decision,'resource',id,{});
   await s.recordSecurityEvent({eventType:'moderator_resource_'+decision,actor,subject:String(id),detail:'Representative resource submission '+decision+'d by assigned moderator.'});
   return res.redirect(303,'/team/moderator/tasks?workstream=resources&done=resource');
  }
  return res.status(403).send('That action is not assigned to your account.');
 }
 const requested=String(req.query?.workstream||''),allowed=streams.filter(x=>!requested||x.workstream===requested).map(x=>x.workstream);
 let students=[],resources=[],support=[];
 if(allowed.includes('students')&&can('students.view','students')){const q=await s.getAdminUsers({scope:'approval-pending',paged:true,page:1,pageSize:100});students=(q.users||[]).filter(x=>within(x,scopeFor('students')));}
 if(allowed.includes('resources')&&can('resources.view','resources'))resources=(await s.listAdminRepresentativeSubmissions()).filter(x=>within(x,scopeFor('resources')));
 if(allowed.includes('support')&&can('support.view','support')){
  const scope=scopeFor('support'),params=[],filters=["c.status IN ('waiting_staff','open','waiting_student')"];
  if(Array.isArray(scope.categories)&&scope.categories.length){params.push(scope.categories);filters.push('c.category = ANY($'+params.length+'::text[])');}
  if(Array.isArray(scope.departmentIds)&&scope.departmentIds.length){params.push(scope.departmentIds);filters.push('u.department_id = ANY($'+params.length+'::bigint[])');}
  const q=await s.getPool().query("SELECT c.id,c.category,c.subject,c.status,c.priority,c.last_message_at FROM portal_support_conversations c LEFT JOIN portal_users u ON u.username=c.student_username WHERE "+filters.join(' AND ')+" ORDER BY c.priority DESC,c.last_message_at DESC LIMIT 50",params);support=q.rows;
 }
 const section=(title,rows,render)=>'<section class="mod-panel"><h2>'+title+'</h2>'+(rows.length?rows.map(render).join(''):'<p class="mod-empty">No assigned items are waiting here.</p>')+'</section>';
 const studentRows=students.map(x=>'<article><strong>'+e(x.username)+'</strong><small>'+e([x.university,x.department].filter(Boolean).join(' · '))+'</small>'+(can('students.approve','students')?'<form method="POST"><input type="hidden" name="action" value="approve_student"><input type="hidden" name="username" value="'+e(x.username)+'"><button class="admin-primary-button">Approve account</button></form>':'')+'</article>').join('');
 const resourceRows=resources.map(x=>'<article><strong>'+e(x.title)+'</strong><small>'+e(x.representative_name)+' · '+e(x.department)+' · '+e(x.category)+'</small><a href="'+e(x.link_url)+'" target="_blank" rel="noopener">Preview resource</a><form method="POST"><input type="hidden" name="action" value="review_resource"><input type="hidden" name="id" value="'+Number(x.id)+'">'+(can('resources.approve','resources')?'<button class="admin-primary-button" name="decision" value="approve">Approve to own scope</button>':'')+(can('resources.reject','resources')?'<button class="admin-secondary-button" name="decision" value="reject">Reject</button>':'')+'</form></article>').join('');
 const supportRows=support.map(x=>'<article><strong>#'+Number(x.id)+' · '+e(x.subject||'Support request')+'</strong><small>'+e(x.category)+' · '+e(x.status)+'</small></article>').join('');
 const body=section('Student account applications',students,(_,i)=>studentRows.split('</article>')[i]+'</article>')+section('Academic resource submissions',resources,(_,i)=>resourceRows.split('</article>')[i]+'</article>')+section('Support queue',support,x=>'<article><strong>#'+Number(x.id)+' · '+e(x.subject||'Support request')+'</strong><small>'+e(x.category)+' · '+e(x.status)+'</small></article>');
 const done=req.query?.done?'<p class="mod-alert is-success" role="status">The decision was saved.</p>':'';
 return res.send('<!doctype html><html lang="en"><head>'+managementHead('My tasks')+'<link rel="stylesheet" href="/css/moderator-workspace.css"></head><body><div class="mod-shell"><header class="mod-top"><a href="/team/moderator/dashboard"><b>U</b> ULLMS <small>Moderator workspace</small></a><span>'+e(u.name)+'</span><form method="POST" action="/team/moderator/logout"><button>Sign out</button></form></header><aside class="mod-side"><a href="/team/moderator/dashboard">Overview</a><a class="is-active" href="/team/moderator/tasks">My tasks</a><a href="/team/moderator/escalations">Escalations</a><a href="/team/moderator/activity">My activity</a><a href="/team/moderator/account">Account</a></aside><main class="mod-main"><p class="mod-eyebrow">ASSIGNED QUEUES</p><h1>My tasks</h1><p>Only queues granted to your account are shown. Every decision is checked against your current permission and scope.</p>'+done+body+'</main></div></body></html>');
}
