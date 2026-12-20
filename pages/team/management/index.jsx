import { escapeHtml as e } from '../../../lib/html.js';
import { managementHead, managementTopbar, managementEnd, managementPage } from '../../../lib/management-layout.js';
import { managementCan } from '../../../lib/management-auth.js';

const card=({href,icon,title,description,meta})=>`<a class="mgmt-module-card" href="${href}"><span class="mgmt-module-icon" aria-hidden="true">${icon}</span><span class="mgmt-module-copy"><strong>${e(title)}</strong><small>${e(description)}</small></span><span class="mgmt-module-meta">${e(meta)}</span><span class="mgmt-module-action">Open section <span aria-hidden="true">→</span></span></a>`;

export default async function managementDashboard(req,res){
    const {manager,store,support}=req.management;
    if(!managementCan(manager,'management.dashboard.view'))return res.redirect(302,'/team/management/login');
    try{
        await store.initialize();
        const [allStaff,requests,submissions,conversations,lecturerSubmissions]=await Promise.all([
            support.listStaff().catch(()=>[]),
            store.getAdminRepresentativeRequests().catch(()=>[]),
            store.listAdminRepresentativeSubmissions().catch(()=>[]),
            store.listAdminRepresentativeMessages().catch(()=>[]),
            store.listPendingLecturerLinkSets().catch(()=>[])
        ]);
        const staff=allStaff.filter(row=>row.role==='support');
        const activeStaff=staff.filter(row=>row.active&&row.approval==='approved'&&!row.removed_at&&!row.blocked_permanent&&!(row.blocked_until&&Date.parse(row.blocked_until)>Date.now())).length;
        const pendingStaff=staff.filter(row=>row.approval==='pending').length;
        const pendingReps=requests.filter(row=>row.status==='pending').length;
        const approvedReps=requests.filter(row=>row.status==='approved').length;
        const unread=conversations.reduce((sum,row)=>sum+Math.max(0,Number(row.unread_count)||0),0);
        const metrics=[
            ['Active support staff',activeStaff,'Accounts ready to serve students'],
            ['Staff approvals',pendingStaff,'Waiting for review'],
            ['Representatives',approvedReps,'Approved department representatives'],
            ['Representative requests',pendingReps,'Applications awaiting a decision'],
            ['Resources to review',submissions.length,'Representative submissions'],
            ['Lecturer collections',lecturerSubmissions.length,'Link Sets awaiting review'],
            ['Unread conversations',unread,'Messages from representatives']
        ];
        const modules=[
            card({href:'/team/management/staff',icon:'♙',title:'Support staff',description:'Create support accounts, review requests and control staff access.',meta:'People operations'}),
            card({href:'/team/management/representatives',icon:'♧',title:'Representatives',description:'Approve department representatives, review resources and respond to conversations.',meta:'Department operations'}),
            ...(managementCan(manager,'management.lecturers.review') ? [card({href:'/team/management/lecturer-resources',icon:'▤',title:'Lecturer resources',description:'Review and publish teaching collections submitted by lecturers.',meta:'Academic resources'})] : []),
            card({href:'/team/management/permissions',icon:'⚿',title:'Roles & permissions',description:'Understand the capabilities assigned to each workspace role.',meta:'Access governance'}),
            card({href:'/team/management/activity',icon:'◷',title:'Activity log',description:'Review recent staff and representative management activity.',meta:'Operational oversight'})
        ];
        const body=`<section class="mgmt-hero"><div><p class="mgmt-eyebrow">MANAGEMENT WORKSPACE · OPERATIONS</p><h1>Good day, ${e(manager.name||manager.username)}</h1><p>Manage support operations, department teams and lecturer resource reviews from one dedicated workspace.</p></div><span class="mgmt-hero-mark" aria-hidden="true">⌘</span></section>
        <section class="mgmt-section"><div class="mgmt-section-heading"><div><h2>Operational overview</h2><p>Current figures from staff and representative services.</p></div><span class="mgmt-updated">Live snapshot</span></div><div class="mgmt-metrics">${metrics.map(([label,value,note])=>`<article class="mgmt-metric"><span>${e(label)}</span><strong>${Number(value).toLocaleString()}</strong><small>${e(note)}</small></article>`).join('')}</div></section>
        <section class="mgmt-section"><div class="mgmt-section-heading"><div><h2>Manage your teams</h2><p>Open a dedicated section for each operational responsibility.</p></div></div><div class="mgmt-module-grid">${modules.join('')}</div></section>
        <section class="mgmt-guidance"><span aria-hidden="true">i</span><p><strong>Clear responsibility boundaries.</strong> This workspace coordinates support, representative operations and lecturer resource reviews. Platform configuration, database, security and Developer-only controls remain in the Admin and Developer workspaces.</p></section>`;
        return res.send(`<!doctype html><html lang="en"><head>${managementHead('Overview')}</head><body>${managementTopbar('dashboard',manager,req.management.csrfToken)}${managementPage(body)}${managementEnd()}</body></html>`);
    }catch(error){
        console.error('Management dashboard failed:',error);
        return res.status(503).send('The Management overview is temporarily unavailable.');
    }
}
