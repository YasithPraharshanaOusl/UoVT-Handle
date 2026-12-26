import { drawer } from '../../../lib/admin-sections.js';
import { localListControls } from '../../../lib/admin-list-controls.js';
import { escapeHtml as e } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';

const BASE='/team/admin/managers';
const idOf=value=>/^\d{1,12}$/.test(String(value||''))?Number(value):0;

export default async function managerAccountsPage(req,res){
    const store=req.app.locals.portalStore;
    if(!await adminMay(req,store,'admin.management.accounts.manage'))return res.redirect(302,'/team/admin/login');
    const support=req.app.locals.supportStore;
    const actor=(await adminUsername(store))||'admin';
    const go=(message,error=false)=>res.redirect(303,BASE+'?'+(error?'err':'ok')+'='+encodeURIComponent(message));
    try{
        await support.ensure();
        if(req.method==='POST'){
            const body=req.body||{},action=String(body.action||''),id=idOf(body.id);
            const all=await support.listStaff();
            const target=id?all.find(row=>Number(row.id)===id&&row.role==='manager'):null;
            if(action==='create'){
                const username=String(body.username||'').trim(),name=String(body.displayName||'').trim(),email=String(body.email||'').trim(),password=String(body.password||'');
                if(!/^[A-Za-z0-9._-]{3,40}$/.test(username)||!name||password.length<12||!/[A-Za-z]/.test(password)||!/[0-9]/.test(password))return go('Use a valid username, display name and strong temporary password (12+ characters, letters and numbers).',true);
                if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return go('Enter a valid email address.',true);
                if(!await support.createStaff({username,displayName:name.slice(0,60),email:email||null,role:'manager',password},actor))return go('That username is already in use.',true);
                await store.recordSecurityEvent({eventType:'manager_created',actor,subject:username,detail:'System Manager account created by Administrator.'});return go('Manager account created. The manager must set a new password on first sign-in.');
            }
            if(!target)return go('Choose a valid manager account.',true);
            if(action==='disable'||action==='enable'){
                const ok=await support.setStaffActive(id,action==='enable',actor);if(!ok)return go('The manager account could not be updated.',true);
            }else if(['block','unblock','remove','reset'].includes(action)){
                const days=body.blockFor==='permanent'?null:(/^\d{1,4}$/.test(String(body.blockFor||''))?Number(body.blockFor):7);
                const result=await support.setStaffState(id,{action:action==='unblock'?'unblock':action,days,reason:String(body.reason||'').slice(0,300)},actor);
                if(!result?.ok)return go(result?.error||'The manager state could not be changed.',true);
            }else if(action==='password'){
                const password=String(body.password||'');if(password.length<12)return go('Use a temporary password of at least 12 characters.',true);
                await support.setStaffPassword(id,password,true);
            }else if(action==='erase'){
                if(String(body.confirmation||'')!=='ERASE')return go('Type ERASE to permanently remove this manager.',true);
                const result=await support.eraseStaff(id,actor);if(!result.ok)return go(result.error||'Could not erase account.',true);
            }else return go('Unsupported action.',true);
            await store.recordSecurityEvent({eventType:'manager_'+action,actor,subject:target.username,severity:['remove','block','erase','password'].includes(action)?'warning':'info',detail:'Manager account '+action+' performed by Administrator.'});
            return go('Manager account updated.');
        }
        const rows=(await support.listStaff()).filter(row=>row.role==='manager');
        const notice=req.query.ok?'<p class="admin-alert success" role="status">'+e(String(req.query.ok).slice(0,200))+'</p>':req.query.err?'<p class="admin-alert error" role="alert">'+e(String(req.query.err).slice(0,200))+'</p>':'';
        const cards=rows.map(row=>{const blocked=row.blocked_permanent||(row.blocked_until&&Date.parse(row.blocked_until)>Date.now()),removed=Boolean(row.removed_at);const state=removed?'Removed':blocked?'Blocked':row.active?'Active':'Disabled';const manageId="manager-"+Number(row.id);return `<article class="mw-admin-manager-row p2-compact-row" data-p2-filter-row="${state.toLowerCase()}"><div><strong>${e(row.display_name||row.username)}</strong><small>@${e(row.username)} · ${e(row.email||'No email')}</small></div><span class="mw-state-chip ${row.active&&!blocked&&!removed?'is-active':'is-muted'}">${state}</span><small>System Manager${row.last_login_at ? " · Last sign-in "+e(new Date(row.last_login_at).toLocaleDateString("en-GB")) : " · Never signed in"}</small><button type="button" class="admin-secondary-button" data-drawer-open="${manageId}">Manage</button></article>${drawer({id:manageId,title:row.display_name||row.username,subtitle:"Account security · System Manager",body:`<div class="p2-drawer-form"><form method="POST" action="${BASE}"><input type="hidden" name="id" value="${row.id}"><input type="hidden" name="action" value="${row.active?'disable':'enable'}"><button type="submit">${row.active?'Disable':'Enable'}</button></form><form method="POST" action="${BASE}"><input type="hidden" name="id" value="${row.id}"><input type="hidden" name="action" value="block"><label>Block duration<select name="blockFor"><option value="1">1 day</option><option value="7" selected>7 days</option><option value="30">30 days</option><option value="permanent">Permanent</option></select></label><label>Reason (optional)<input name="reason"></label><button type="submit">Block</button></form><form method="POST" action="${BASE}"><input type="hidden" name="id" value="${row.id}"><input type="hidden" name="action" value="unblock"><button type="submit">Unblock / restore</button></form><form method="POST" action="${BASE}"><input type="hidden" name="id" value="${row.id}"><input type="hidden" name="action" value="password"><label>Temporary password<input type="password" name="password" minlength="12" autocomplete="new-password" required></label><button type="submit">Reset password</button></form><form method="POST" action="${BASE}" data-confirm="Permanently erase this manager account?"><input type="hidden" name="id" value="${row.id}"><input type="hidden" name="action" value="erase"><label>Type ERASE to confirm<input name="confirmation" required></label><button type="submit">Erase</button></form></div>`})}`}).join('');
        return res.send(`<!doctype html><html lang="en"><head>${adminHead('Management accounts')}<link href="/css/management-workspace.css" rel="stylesheet"></head><body>${adminTopbar('managers')}<main id="admin-main" tabindex="-1" class="admin-container mgmt-page"><header class="mgmt-page-head"><div><p class="mgmt-eyebrow">ADMINISTRATOR CONTROLS</p><h1>Management accounts</h1><p>Create and control System Manager accounts. Managers cannot grant themselves administrator access.</p></div><a class="admin-secondary-button" href="/team/management/dashboard">Open Management Workspace</a></header>${notice}<button class="admin-button" type="button" data-drawer-open="manager-create">Add manager</button>${drawer({id:"manager-create",title:"Create a System Manager",body:`<form method="POST" action="${BASE}" class="p2-drawer-form"><input type="hidden" name="action" value="create"><label>Username<input name="username" minlength="3" maxlength="40" pattern="[A-Za-z0-9._\\x2d]+" required></label><label>Display name<input name="displayName" maxlength="60" required></label><label>Email (optional)<input type="email" name="email" maxlength="200"></label><label>Temporary password<input type="password" name="password" minlength="12" maxlength="200" pattern="(?=.*[A-Za-z])(?=.*[0-9]).{12,}" autocomplete="new-password" required><small>At least 12 characters, including letters and numbers.</small></label><button class="admin-button" type="submit">Create manager</button></form>`})}<section class="mw-content-card mw-people-card" data-p2-list><div class="mw-card-heading"><div><h2>System Managers</h2><p>${rows.length} account(s) registered</p></div></div>${localListControls({label:'Search managers',options:[['active','Active'],['disabled','Disabled'],['blocked','Blocked'],['removed','Removed']],count:rows.length})}${cards}<p class="am-empty" data-p2-empty hidden>No matching manager accounts.</p></section></main></body></html>`);
    }catch(error){console.error('Manager account page failed:',error);return res.status(503).send(adminErrorPage({active:'managers',requestId:req.id,message:'Management accounts are unavailable right now.'}));}
}
