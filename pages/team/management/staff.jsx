import { escapeHtml as e } from '../../../lib/html.js';
import { resolvePersonState, validateEraseConfirmation } from '../../../lib/people-state.js';
import { toCsv } from '../../../api/helpers.js';
import { managementCan } from '../../../lib/management-auth.js';
import { managementHead, managementTopbar, managementEnd } from '../../../lib/management-layout.js';

const HERE='/team/management/staff';
const idOf=value=>/^\d{1,12}$/.test(String(value||''))?Number(value):0;
const flash=req=>req.query?.ok?`<p class="mw-inline-notice is-success" role="status">${e(String(req.query.ok).slice(0,200))}</p>`:req.query?.err?`<p class="mw-inline-notice is-error" role="alert">${e(String(req.query.err).slice(0,200))}</p>`:'';

export default async function managementStaffPage(req,res){
    const {manager,support,store}=req.management;
    if(!manager||!managementCan(manager,'management.staff.manage'))return res.redirect(302,'/team/management/login');
    const actor=manager.username;
    const go=(message,error=false)=>res.redirect(303,HERE+'?'+(error?'err':'ok')+'='+encodeURIComponent(message));
    try{
        const all=await support.listStaff();
        const rows=all.filter(row=>row.role==='support');
        if(req.method==='GET'&&req.query?.export==='csv'){
            res.setHeader('Content-Type','text/csv; charset=utf-8');
            res.setHeader('Content-Disposition','attachment; filename="support-team.csv"');
            res.setHeader('Cache-Control','no-store');
            return res.send('\uFEFF'+toCsv(['id','username','display_name','email','approval','active','blocked_permanent','blocked_until','removed_at'],rows.map(row=>({
                id:row.id,username:row.username,display_name:row.display_name,email:row.email||'',approval:row.approval,
                active:row.active,blocked_permanent:Boolean(row.blocked_permanent),blocked_until:row.blocked_until||'',removed_at:row.removed_at||''
            }))));
        }
        if(req.method==='POST'){
            const body=req.body||{},action=String(body.action||''),id=idOf(body.id);
            const target=id?rows.find(row=>Number(row.id)===id):null;
            if(action==='create'){
                const username=String(body.username||'').trim(),name=String(body.displayName||'').trim(),email=String(body.email||'').trim(),password=String(body.password||'');
                if(!/^[A-Za-z0-9._-]{3,40}$/.test(username)||!name||password.length<10||password.length>200)return go('Enter a valid username, display name and temporary password (10+ characters).',true);
                if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return go('Enter a valid email address.',true);
                if(!await support.createStaff({username,displayName:name.slice(0,60),email:email||null,role:'support',password},actor))return go('That username is already in use.',true);
                await store.recordSecurityEvent({eventType:'staff_created',actor,subject:username,detail:'Support staff account created from Management Workspace.'});
                return go('Support account created. The staff member must set a new password on first sign-in.');
            }
            if(action==='limit'){
                const limit=Number(body.limit);
                if(!Number.isInteger(limit)||limit<1||limit>50)return go('Choose an account limit from 1 to 50.',true);
                await support.saveSettings({staffLimit:limit},actor);
                await store.recordSecurityEvent({eventType:'support_staff_limit_changed',actor,detail:'Support staff capacity set to '+limit+' by manager.'});
                return go('Support staff capacity updated.');
            }
            if(action==='erase-removed'){
                if(!validateEraseConfirmation(body.confirmation,'DELETE ALL'))return go('Type DELETE ALL to permanently erase removed support accounts.',true);
                let count=0;
                for(const row of rows.filter(item=>item.removed_at)){const result=await support.eraseStaff(row.id,actor);if(result.ok)count++;}
                await store.recordSecurityEvent({eventType:'staff_removed_erased_all',severity:'warning',actor,detail:'Manager permanently erased '+count+' removed support account(s).'});
                return go('Erased '+count+' removed support account(s).');
            }
            if(!target)return go('Choose a valid support staff account.',true);
            if(action==='approve'){
                if(!await support.approveStaff(id))return go('The request could not be approved. Check available team capacity.',true);
            }else if(action==='reject'){
                if(!await support.rejectStaff(id))return go('The request was already handled.',true);
            }else if(action==='disable'||action==='enable'){
                if(!await support.setStaffActive(id,action==='enable',actor))return go('The account could not be updated. Check its current state and team capacity.',true);
            }else if(['block','unblock','remove','reset'].includes(action)){
                const days=body.blockFor==='permanent'?null:(/^\d{1,4}$/.test(String(body.blockFor||''))?Number(body.blockFor):7);
                const actualAction=action==='unblock'?'unblock':action;
                const result=await support.setStaffState(id,{action:actualAction,days,reason:String(body.reason||'').slice(0,300)},actor);
                if(!result?.ok)return go(result?.error||'The account state could not be changed.',true);
            }else if(action==='password'){
                const password=String(body.password||'');
                if(password.length<10||password.length>200)return go('Use a temporary password of at least 10 characters.',true);
                await support.setStaffPassword(id,password,true);
            }else return go('That action is not supported.',true);
            const event=action==='approve'?'staff_approved':action==='reject'?'staff_rejected':action==='password'?'staff_password_reset':'staff_'+action;
            await store.recordSecurityEvent({eventType:event,actor,subject:target.username,severity:['block','remove','password','reject'].includes(action)?'warning':'info',detail:'Support account '+action+' performed by manager.'});
            return go(action==='approve'?'Support account approved.':action==='reject'?'Request declined.':'Support account updated.');
        }

        const [settings,counts]=await Promise.all([support.getSettings(),support.countStaff()]);
        const pending=rows.filter(row=>row.approval==='pending');
        const removed=rows.filter(row=>Boolean(row.removed_at));
        const visible=rows.filter(row=>row.approval==='approved'&&!row.removed_at);
        const state=row=>resolvePersonState(row);
        const form=(row,action,label,extra='')=>`<form method="POST" action="${HERE}" ${extra}><input type="hidden" name="id" value="${row.id}"><input type="hidden" name="action" value="${action}"><button type="submit">${label}</button></form>`;
        const renderRow=row=>{
            const current=state(row);
            let actions='';
            if(row.approval==='pending'){
                actions=`<div class="mw-row-actions">${form(row,'approve','Approve')}${form(row,'reject','Decline','data-confirm="Decline this support staff request?"')}</div>`;
            }else{
                const controls=[];
                if(current.state==='active'){
                    controls.push(form(row,'disable','Disable account'));
                    controls.push(`<form method="POST" action="${HERE}"><input type="hidden" name="id" value="${row.id}"><input type="hidden" name="action" value="block"><select name="blockFor" aria-label="Block duration"><option value="1">1 day</option><option value="7" selected>7 days</option><option value="30">30 days</option><option value="permanent">Permanent</option></select><input name="reason" maxlength="200" placeholder="Reason (optional)"><button type="submit">Block</button></form>`);
                    controls.push(form(row,'remove','Remove access','data-confirm="Remove this staff member while keeping their history?"'));
                }else if(current.state==='disabled'){
                    controls.push(form(row,'enable','Enable account'));
                }else{
                    controls.push(form(row,'reset','Restore / unblock','data-confirm="Restore this account and clear its block or removed state?"'));
                }
                controls.push(`<form method="POST" action="${HERE}"><input type="hidden" name="id" value="${row.id}"><input type="hidden" name="action" value="password"><input name="password" type="password" minlength="10" maxlength="200" placeholder="Temporary password" required><button type="submit">Reset password</button></form>`);
                actions=`<details class="mw-row-menu"><summary>Manage</summary><div class="mw-row-menu-body">${controls.join('')}</div></details>`;
            }
            const label=row.approval==='pending'?'Pending approval':current.label;
            const tone=row.approval==='pending'?'is-pending':current.state==='active'?'is-active':current.state==='removed'?'is-removed':'is-muted';
            return `<article class="mw-person-row"><div class="mw-person-avatar">${e(String(row.display_name||row.username).trim().slice(0,1).toUpperCase())}</div><div class="mw-person-main"><strong>${e(row.display_name||row.username)}</strong><small>@${e(row.username)} ${row.email?'· '+e(row.email):''}</small></div><span class="mw-state-chip ${tone}">${e(label)}</span><div class="mw-person-date">${e(new Date(row.created_at).toLocaleDateString('en-GB'))}</div>${actions}</article>`;
        };
        const body=`<header class="mgmt-page-head"><div><p class="mgmt-eyebrow">PEOPLE OPERATIONS</p><h1>Support team</h1><p>Create support accounts, review access requests and manage staff account status.</p></div><a class="admin-secondary-button" href="${HERE}?export=csv">Download CSV</a></header>${flash(req)}
        <div class="mgmt-metrics"><article class="mgmt-metric"><span>Active accounts</span><strong>${Number(counts.active||0)}</strong><small>Currently enabled</small></article><article class="mgmt-metric"><span>Pending requests</span><strong>${pending.length}</strong><small>Awaiting approval</small></article><article class="mgmt-metric"><span>Removed accounts</span><strong>${removed.length}</strong><small>History retained for recovery</small></article></div>
        <section class="mw-content-card mw-operation-card"><div class="mw-card-heading"><div><h2>Add support staff</h2><p>New accounts receive a temporary password and must replace it on first sign-in.</p></div></div><form method="POST" action="${HERE}" class="mw-create-grid"><input type="hidden" name="action" value="create"><label>Username<input name="username" minlength="3" maxlength="40" pattern="[A-Za-z0-9._\\x2d]+" required></label><label>Display name<input name="displayName" maxlength="60" required></label><label>Email (optional)<input name="email" type="email" maxlength="200"></label><label>Temporary password<input name="password" type="password" minlength="10" maxlength="200" required></label><button class="admin-button" type="submit">Create staff account</button></form></section>
        <section class="mw-content-card mw-operation-card"><div class="mw-card-heading"><div><h2>Team capacity</h2><p>Only active, approved support accounts count towards this limit.</p></div><strong>${counts.active||0} / ${settings.staffLimit}</strong></div><form method="POST" action="${HERE}" class="mw-capacity-form"><label>Maximum active accounts<input type="number" name="limit" min="1" max="50" value="${settings.staffLimit}" required></label><input type="hidden" name="action" value="limit"><button class="admin-secondary-button" type="submit">Save capacity</button></form></section>
        <section class="mw-content-card mw-people-card"><div class="mw-card-heading"><div><h2>Staff accounts</h2><p>${visible.length} approved · ${pending.length} pending</p></div><span class="mw-section-count">${rows.length} total</span></div>${pending.length?'<h3 class="mw-subheading">Awaiting approval</h3>'+pending.map(renderRow).join(''):'<p class="mw-empty">No support requests are waiting for approval.</p>'}<h3 class="mw-subheading">Approved accounts</h3>${visible.length?visible.map(renderRow).join(''):'<p class="mw-empty">No approved support accounts yet.</p>'}${removed.length?'<details class="mw-removed-list"><summary>Removed accounts ('+removed.length+')</summary>'+removed.map(renderRow).join('')+'<form method="POST" action="'+HERE+'" class="mw-erase-all" data-confirm="Permanently erase all removed support account records?"><input type="hidden" name="action" value="erase-removed"><label>Type DELETE ALL<input name="confirmation" required></label><button class="admin-danger-button" type="submit">Erase removed accounts</button></form></details>':''}</section>`;
        return res.send(`<!doctype html><html lang="en"><head>${managementHead('Support team')}</head><body>${managementTopbar('staff',manager,req.management.csrfToken)}<div class="mgmt-page">${body}</div>${managementEnd()}</body></html>`);
    }catch(error){
        console.error('Management staff page failed:',error);
        return res.status(503).send('Support staff management is temporarily unavailable.');
    }
}
