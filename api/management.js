import { getManagementUser, managementCan } from '../lib/management-auth.js';
import { cleanString as cleanText } from '../lib/api-validate.js';
import { parseId } from '../lib/api-validate.js';

export function registerManagementApi(app) {
    const store=app.locals.portalStore;
    const security=app.locals.security;
    async function guard(req,res,write=false){
        const user=await getManagementUser(req,{store,support:app.locals.supportStore,security});
        if(!user||!managementCan(user,'management.representatives.manage')){res.status(401).json({error:'Management Workspace access is required.'});return null;}
        if(write){
            const token=String(req.headers['x-csrf-token']||'');
            if(security.verifyCsrfToken&&!security.verifyCsrfToken(token,`management:${user.username}`)){res.status(403).json({error:'This request has expired. Refresh the page and try again.'});return null;}
            if(!await security.rateLimit(req,res,'management-representatives-api',60,60))return null;
        }
        return user;
    }
    const fail=(res,error,message)=>{console.error('Management representative API failed:',error);if(!res.headersSent)res.status(503).json({error:message});};
    app.get('/team/management/api/representatives',async(req,res)=>{
        try{const user=await guard(req,res);if(!user)return;await store.initialize();return res.json({requests:await store.getAdminRepresentativeRequests(),submissions:await store.listAdminRepresentativeSubmissions(),conversations:await store.listAdminRepresentativeMessages()});}
        catch(error){return fail(res,error,'Representative operations are temporarily unavailable.');}
    });
    app.post('/team/management/api/representatives/:username/request',async(req,res)=>{
        try{const user=await guard(req,res,true);if(!user)return;const decision=req.body?.decision;if(!['approve','reject'].includes(decision))return res.status(400).json({error:'Choose approve or reject.'});
            const changed=await store.reviewRepresentativeRequest(req.params.username,decision==='approve',user.username);if(!changed)return res.status(409).json({error:'That request has already been reviewed.'});
            await store.recordSecurityEvent({eventType:'representative_'+decision,actor:user.username,subject:req.params.username,detail:'Representative request '+decision+'d by manager.'});return res.json({ok:true});
        }catch(error){return fail(res,error,'The representative request could not be reviewed.');}
    });
    app.post('/team/management/api/representatives/submissions/:id',async(req,res)=>{
        try{const user=await guard(req,res,true);if(!user)return;const id=parseId(req.params.id),decision=req.body?.decision;if(!id||!['approve','reject'].includes(decision))return res.status(400).json({error:'A valid submission and decision are required.'});
            if(decision==='approve'&&typeof store.getResourceCategories==='function'){const submission=typeof store.getRepresentativeSubmission==='function'?await store.getRepresentativeSubmission(id):null;const slug=submission?.category||'lectureVideo';const shown=await store.getResourceCategories();if(!shown.some(category=>category.slug===slug))return res.status(409).json({error:`The category "${slug}" is hidden or deleted. Show it again in Admin before approving this link.`});}
            const changed=await store.reviewRepresentativeSubmission(id,decision==='approve',user.username,cleanText(req.body?.note,500),{audience:req.body?.audience==='own'?'own':'requested'});
            if(!changed)return res.status(409).json({error:'That link has already been reviewed.'});
            await store.recordSecurityEvent({eventType:'representative_submission_'+decision,actor:user.username,subject:String(id),detail:'Representative submission '+decision+'d by manager.'});return res.json({ok:true});
        }catch(error){return fail(res,error,'The resource could not be reviewed.');}
    });
    app.get('/team/management/api/representatives/:username/messages',async(req,res)=>{
        try{const user=await guard(req,res);if(!user)return;const rep=await store.getRepresentativeRequest(req.params.username);if(rep?.status!=='approved')return res.status(404).json({error:'Approved representative not found.'});return res.json({messages:await store.getAdminRepresentativeMessages(req.params.username,{markRead:true})});}
        catch(error){return fail(res,error,'Representative messages are unavailable.');}
    });
    app.delete('/team/management/api/representatives/:username/messages',async(req,res)=>{
        try{const user=await guard(req,res,true);if(!user)return;const removed=await store.clearRepresentativeMessages(req.params.username);await store.recordSecurityEvent({eventType:'representative_messages_cleared',severity:'warning',actor:user.username,subject:req.params.username,detail:`Manager removed ${removed} representative messages.`});return res.json({removed});}
        catch(error){return fail(res,error,'The conversation could not be cleared.');}
    });
    app.post('/team/management/api/representatives/:username/messages',async(req,res)=>{
        try{const user=await guard(req,res,true);if(!user)return;const message=await store.addRepresentativeMessage(req.params.username,'manager',user.name||user.username,req.body?.message);if(!message)return res.status(400).json({error:'Messages must be 1–1,000 characters and the representative must be approved.'});return res.status(201).json({message});}
        catch(error){return fail(res,error,'The message could not be sent.');}
    });
}
