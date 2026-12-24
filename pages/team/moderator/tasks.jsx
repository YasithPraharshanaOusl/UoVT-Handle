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
  if(action==='review_lecturer_resource'&&(can('resources.approve','resources')||can('resources.reject','resources'))){
   const id=Number(b.id),decision=String(b.decision||''),scope=scopeFor('resources');
   if(!Number.isSafeInteger(id)||id<1||!['approve','reject'].includes(decision)||!can('resources.'+decision,'resources'))return res.status(403).send('That Lecturer resource action is not assigned to your account.');
   const summary=(await s.listPendingLecturerLinkSets()).find(x=>Number(x.id)===id);
   if(!summary||!within(summary,scope))return res.status(403).send('This Lecturer Link Set is outside your assigned scope or is no longer awaiting review.');
   const note=String(b.note||'').trim().slice(0,500);
   if(decision==='reject'&&!note)return res.status(400).send('Add a review note when requesting changes.');
   const changed=await s.reviewLecturerLinkSet(id,decision==='approve',actor,note);
   if(!changed)return res.status(409).send('The Lecturer Link Set has already changed.');
   await s.audit(actor,'moderator','lecturer_resource.'+decision,'lecturer_link_set',id,{});
   await s.recordSecurityEvent({eventType:'moderator_lecturer_resource_'+(decision==='approve'?'approved':'changes_requested'),actor,subject:String(id),detail:'Lecturer Link Set reviewed by assigned moderator.'});
   return res.redirect(303,'/team/moderator/tasks?workstream=resources&done=lecturer-resource');
  }
  if((action==='support_reply'||action==='support_resolve')&&can(action==='support_reply'?'support.reply':'support.resolve','support')){
   const id=Number(b.id),caseRow=await req.moderator.support?.getConversation(id),scope=scopeFor('support');
   if(!caseRow||caseRow.status==='closed'||!includes(scope.categories,caseRow.category))return res.status(403).send('This support case is outside your assigned scope or is no longer active.');
   if(Array.isArray(scope.departmentIds)&&scope.departmentIds.length){
    if(!caseRow.student_username)return res.status(403).send('Guest cases are outside this department-scoped assignment.');
    const owner=await s.getPool().query('SELECT department_id FROM portal_users WHERE username=$1',[caseRow.student_username]);
    if(!owner.rows[0]||!includes(scope.departmentIds,owner.rows[0].department_id))return res.status(403).send('This support case is outside your assigned department scope.');
   }
   if(action==='support_reply'){
    const message=String(b.message||'').trim();
    if(!message||message.length>2000)return res.status(400).send('Write a reply of 1–2,000 characters.');
    const saved=await req.moderator.support.addMessage(id,{senderType:'staff',senderName:u.name,body:message});
    if(!saved)return res.status(409).send('The reply could not be saved.');
    await req.moderator.support.setStatus(id,'waiting_student',{firstResponse:true});
    await s.audit(actor,'moderator','support.reply','support_case',id,{});
   }else{
    await req.moderator.support.setStatus(id,'closed',{assignTo:null});
    await s.audit(actor,'moderator','support.resolve','support_case',id,{});
   }
   await s.recordSecurityEvent({eventType:'moderator_support_'+(action==='support_reply'?'reply':'resolved'),actor,subject:String(id),detail:'Support case handled by assigned moderator.'});
   return res.redirect(303,'/team/moderator/tasks?workstream=support&done=support');
  }
  return res.status(403).send('That action is not assigned to your account.');
 }
 const requested=String(req.query?.workstream||''),allowed=streams.filter(x=>!requested||x.workstream===requested).map(x=>x.workstream);
 let students=[],resources=[],lecturerResources=[],support=[];
 if(allowed.includes('students')&&can('students.view','students')){const q=await s.getAdminUsers({scope:'approval-pending',paged:true,page:1,pageSize:100});students=(q.users||[]).filter(x=>within(x,scopeFor('students')));}
 if(allowed.includes('resources')&&can('resources.view','resources')){
  const scope=scopeFor('resources');
  resources=(await s.listAdminRepresentativeSubmissions()).filter(x=>within(x,scope));
  const pendingSets=(await s.listPendingLecturerLinkSets()).filter(x=>within(x,scope)).slice(0,50);
  lecturerResources=(await Promise.all(pendingSets.map(x=>s.getPendingLecturerLinkSetReview(x.id)))).filter(Boolean);
 }
 if(allowed.includes('support')&&can('support.view','support')){
  const scope=scopeFor('support');
  const q=await s.getPool().query("SELECT c.id,c.category,c.subject,c.status,c.priority,c.last_message_at,u.department_id FROM portal_support_conversations c LEFT JOIN portal_users u ON u.username=c.student_username WHERE c.status IN ('waiting_staff','open','waiting_student') ORDER BY c.priority DESC,c.last_message_at DESC LIMIT 200");
  support=q.rows.filter(x=>includes(scope.categories,x.category)&&includes(scope.departmentIds,x.department_id));
 }
 const studentRows=students.map(x=>'<article><strong>'+e(x.username)+'</strong><small>'+e([x.university,x.department].filter(Boolean).join(' · '))+'</small>'+(can('students.approve','students')?'<form method="POST"><input type="hidden" name="action" value="approve_student"><input type="hidden" name="username" value="'+e(x.username)+'"><button class="admin-primary-button">Approve account</button></form>':'')+'</article>').join('');
 const resourceRows=resources.map(x=>'<article><strong>'+e(x.title)+'</strong><small>'+e(x.representative_name)+' · '+e(x.department)+' · '+e(x.category)+'</small><a href="'+e(x.link_url)+'" target="_blank" rel="noopener">Preview resource</a><form method="POST"><input type="hidden" name="action" value="review_resource"><input type="hidden" name="id" value="'+Number(x.id)+'">'+(can('resources.approve','resources')?'<button class="admin-primary-button" name="decision" value="approve">Approve to own scope</button>':'')+(can('resources.reject','resources')?'<button class="admin-secondary-button" name="decision" value="reject">Reject</button>':'')+'</form></article>').join('');
 const lecturerResourceRows=lecturerResources.map(x=>'<article class="mod-lecturer-resource"><div><strong>'+e(x.title)+'</strong><small>'+e(x.lecturer_name)+' · '+e(x.department)+(x.degree_course?' · '+e(x.degree_course):'')+' · '+e(x.category)+' · Period '+Number(x.semester)+'</small><p>'+e(x.description||x.subject_title)+'</p><ol>'+x.items.map((item,index)=>'<li>'+e(item.label)+' <a href="'+e(item.url)+'" target="_blank" rel="noopener">Open ↗</a></li>').join('')+'</ol></div><form method="POST"><input type="hidden" name="action" value="review_lecturer_resource"><input type="hidden" name="id" value="'+Number(x.id)+'"><label>Review note<textarea name="note" rows="2" maxlength="500" placeholder="Required when requesting changes"></textarea></label>'+(can('resources.approve','resources')?'<button class="admin-primary-button" name="decision" value="approve">Approve &amp; publish one Resource</button>':'')+(can('resources.reject','resources')?'<button class="admin-secondary-button" name="decision" value="reject">Request changes</button>':'')+'</form></article>').join('');
 const supportRows=support.map(x=>'<article><strong>#'+Number(x.id)+' · '+e(x.subject||'Support request')+'</strong><small>'+e(x.category)+' · '+e(x.status)+'</small>'+(can('support.reply','support')?'<form method="POST"><input type="hidden" name="action" value="support_reply"><input type="hidden" name="id" value="'+Number(x.id)+'"><label>Reply<textarea name="message" rows="2" maxlength="2000" required></textarea></label><button class="admin-primary-button">Send reply</button></form>':'')+(can('support.resolve','support')?'<form method="POST"><input type="hidden" name="action" value="support_resolve"><input type="hidden" name="id" value="'+Number(x.id)+'"><button class="admin-secondary-button">Resolve case</button></form>':'')+'</article>').join('');
 const section=(title,rowsHtml,emptyMessage)=>'<section class="mod-panel"><h2>'+title+'</h2>'+(rowsHtml||'<p class="mod-empty">'+emptyMessage+'</p>')+'</section>';
 const panels=[];
 if(allowed.includes('students')&&can('students.view','students'))panels.push(section('Student account applications',studentRows,'No student account applications are currently awaiting approval.'));
 if(allowed.includes('resources')&&can('resources.view','resources')){
  panels.push(section('Representative resource submissions',resourceRows,'No representative resource submissions are currently waiting for review.'));
  panels.push(section('Lecturer Link Sets',lecturerResourceRows,'No Lecturer Link Sets are currently waiting for review.'));
 }
 if(allowed.includes('support')&&can('support.view','support'))panels.push(section('Support queue',supportRows,'No support conversations are currently waiting in your assigned queue.'));
 const body=panels.length?panels.join(''):'<section class="mod-panel"><h2>No available work queue</h2><p class="mod-empty">'+(requested?'This queue is not assigned to your account with view permission. Contact your Manager if you think this is incorrect.':'No work queues are currently enabled for your account. Contact your Manager to review your responsibilities and permissions.')+'</p></section>';
 const done=req.query?.done?'<p class="mod-alert is-success" role="status">The decision was saved.</p>':'';
 return res.send('<!doctype html><html lang="en"><head>'+managementHead('My tasks')+'<link rel="stylesheet" href="/css/moderator-workspace.css"></head><body><div class="mod-shell"><header class="mod-top"><a href="/team/moderator/dashboard"><b>U</b> ULLMS <small>Moderator workspace</small></a><span>'+e(u.name)+'</span><form method="POST" action="/team/moderator/logout"><button>Sign out</button></form></header><aside class="mod-side"><a href="/team/moderator/dashboard">Overview</a><a class="is-active" href="/team/moderator/tasks">My tasks</a><a href="/team/moderator/escalations">Escalations</a><a href="/team/moderator/activity">My activity</a><a href="/team/moderator/chat">Team Chat</a><a href="/team/moderator/account">Account</a></aside><main class="mod-main"><p class="mod-eyebrow">ASSIGNED QUEUES</p><h1>My tasks</h1><p>Only queues granted to your account are shown. Every decision is checked against your current permission and scope.</p>'+done+body+'</main></div></body></html>');
}
