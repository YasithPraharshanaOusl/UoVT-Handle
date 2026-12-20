import { randomBytes } from 'node:crypto';
import { verifyPassword, hashPassword } from './password-hash.js';
import { MODERATOR_COOKIE, MODERATOR_SESSION_TTL, getModeratorUser } from './moderator-auth.js';
export function registerModeratorTeam(app, { renderPage }) {
 const store=app.locals.portalStore, security=app.locals.security, support=app.locals.supportStore;
 const cookie=(req,value,age)=>MODERATOR_COOKIE+'='+value+'; HttpOnly; Path=/team/moderator; SameSite=Strict; Max-Age='+age+(security.isSecureRequest(req)?'; Secure':'');
 const pages=new Set(['login','logout','dashboard','tasks','escalations','activity','account','password']);
 app.all(/^\/team\/moderator(?:\/(.*))?$/,async(req,res,next)=>{
  res.set('Cache-Control','no-store');
  try {
   const page=String(req.params[0]||'dashboard').split('/')[0]||'dashboard';
   if(!pages.has(page)) return res.status(404).send('Moderator page not found.');
   const user=await getModeratorUser(req,{store,security});
   if(page==='login'&&user) return res.redirect(303,'/team/moderator/dashboard');
   if(page!=='login'&&!user) return res.redirect(303,'/team/moderator/login');
   if(user?.mustChange&&!['password','logout'].includes(page)) return res.redirect(303,'/team/moderator/password');
   if(user) await store.initialize();
   const scope=user?'moderator:'+user.username:'moderator-public';
   const csrf=security.createCsrfToken?security.createCsrfToken(scope):'';
   req.moderator={user,store,support,security,csrfToken:csrf,can:(cap,stream)=>Boolean(user?.permissions?.some(p=>p.capability===cap)&&(!stream||user.responsibilities?.some(r=>r.workstream===stream&&r.active)))};
   const original=res.send.bind(res);
   res.send=body=>typeof body!=='string'||!csrf?original(body):original(body.replace(/<form\b[^>]*\bmethod=(?:"POST"|'POST'|POST)[^>]*>/gi,f=>f+'<input type="hidden" name="_csrf" value="'+csrf+'">'));
   if(req.method==='POST') {
    if(security.verifyCsrfToken&&!security.verifyCsrfToken(String(req.body?._csrf||req.headers['x-csrf-token']||''),scope)) return res.status(403).send('This form has expired. Refresh and try again.');
    if(!await security.rateLimit(req,res,'moderator-'+page,page==='login'?20:60,60)) return;
   }
   if(page==='login'&&req.method==='POST') {
    const username=String(req.body?.username||'').trim(),password=String(req.body?.password||'');
    const row=await store.authenticateModerator(username),target=row||{password_salt:'00'.repeat(16),password_hash:'00'.repeat(64)};
    const valid=await verifyPassword(password,target.password_salt,target.password_hash);
    if(!row||!valid||row.status!=='active') return res.status(401).send('Sign-in failed. Check your details or contact your Manager.');
    const token=randomBytes(32).toString('base64url');
    await store.createSession(token,row.username,'moderator',MODERATOR_SESSION_TTL,{userAgent:req.headers['user-agent'],ipHash:security.identify(req).deviceHash});
    await store.touchModeratorLogin(row.id); await store.audit(row.username,'moderator','moderator.login','moderator',row.id,{});
    security.appendCookie(res,cookie(req,token,MODERATOR_SESSION_TTL));
    return res.redirect(303,row.must_change_password?'/team/moderator/password':'/team/moderator/dashboard');
   }
   if(page==='logout'&&req.method==='POST') {
    const token=security.parseCookies(req)[MODERATOR_COOKIE]; if(token) await store.deleteSession(token,'moderator').catch(()=>{});
    security.appendCookie(res,cookie(req,'',0)); return res.redirect(303,'/team/moderator/login');
   }
   if(page==='password'&&req.method==='POST') {
    const row=await store.findModerator(user.username),current=String(req.body?.currentPassword||''),nextPass=String(req.body?.newPassword||''),confirm=String(req.body?.confirmPassword||'');
    if(!await verifyPassword(current,row.password_salt,row.password_hash)) return res.status(400).send('Current password is incorrect.');
    if(nextPass.length<12||nextPass.length>128||!/[A-Za-z]/.test(nextPass)||!/[0-9]/.test(nextPass)||nextPass!==confirm) return res.status(400).send('Use a matching password of at least 12 characters containing letters and numbers.');
    const hashed=await hashPassword(nextPass); await store.changeModeratorPassword(user.id,hashed.salt,hashed.hash); await store.audit(user.username,'moderator','moderator.password_changed','moderator',user.id,{}); await store.recordSecurityEvent({eventType:'moderator_password_changed',actor:user.username,subject:user.username,detail:'Moderator changed their password.'});
    return res.redirect(303,'/team/moderator/login?changed=1');
   }
   return await renderPage('team/moderator/'+page,req,res,next);
  } catch(error) { console.error('Moderator Workspace error:',error); if(!res.headersSent) res.status(503).send('The Moderator Workspace is temporarily unavailable.'); }
 });
}