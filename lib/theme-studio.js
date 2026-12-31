import { adminHead, adminTopbar, adminErrorPage } from './admin-layout.js';
import { navigation, icon } from './admin-ui.js';
import { adminMay } from './admin-auth.js';
import { escapeHtml as e } from './html.js';
import { SPECIAL_DAYS, colomboDateString, specialDayWindowForYear, getSpecialDayTimeline, normalizeSpecialDaySchedule } from './special-day-effects.js';
import { getPublishedCalendar, mergePublishedCalendar } from './special-day-calendar.js';

const root = '/team/theme-studio';
const legacy = '/team/admin/special-days';
const sections = [['','Overview','dashboard'],['library','Theme Library','folder'],['calendar','Calendar & Schedule','globe'],['preview','Preview Studio','globe'],['sync','Synchronization','database']];
const href = slug => root + (slug ? '/' + slug : '');
const artwork = Object.freeze({
    'new-year':'new-year/radial-sparklines-backdrop.svg','thai-pongal':'thai-pongal/hero.webp',
    'valentines-day':'valentines-day/hero.webp','womens-day':'womens-day/hero.webp',
    vesak:'vesak/vesak-full-moon-backdrop.svg',poson:'poson/poson-mihintale-moon-backdrop.svg',
    asala:'poson/poson-dharmachakra-badge.svg',ramadan:'ramadan/crescent-moon.svg',
    'maha-shivaratri':'maha-shivaratri/temple-arch.svg','mens-day':'mens-day/hero.jpg',
    deepavali:'deepavali/hero.webp','teachers-day':'teachers-day/hero.webp'
});
const dateLabel = value => new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Colombo',dateStyle:'medium',timeStyle:'short'}).format(new Date(value));

export async function themeStudioData(store, now = new Date()) {
    const year = Number(colomboDateString(now).slice(0,4));
    const settings = await store.getSystemSettings();
    const published = await getPublishedCalendar(year,{saved:settings.specialDayCalendars});
    const schedule = mergePublishedCalendar(settings.specialDaySchedule,year,published);
    const active = new Set(getSpecialDayTimeline(schedule,now).events.map(event=>event.id));
    const disabled = new Set(schedule.disabled || []);
    const themes = SPECIAL_DAYS.map(event=>{
        const window = specialDayWindowForYear(event,year,schedule);
        const status = disabled.has(event.id) ? 'Disabled' : active.has(event.id) ? 'Active' : !window ? 'Needs date' : now.getTime() >= window.end ? 'Completed' : 'Scheduled';
        return {...event,window,status,override:normalizeSpecialDaySchedule(settings.specialDaySchedule)[year]?.[event.id] || '',range:schedule.ranges?.[year]?.[event.id] || null};
    });
    return {year,themes,published,attempt:settings.specialDayCalendarAttempts?.[year]};
}
function shell(slug,body) {
    const nav = '<div class="admin-nav-group">'+sections.map(([key,label,symbol])=>'<a href="'+href(key)+'"'+(key===slug?' class="active" aria-current="page"':'')+'>'+icon(symbol,16)+'<span>'+e(label)+'</span></a>').join('')+'</div><div class="admin-nav-group"><a href="/team/admin/dashboard">Back to Admin</a></div>';
    const top = adminTopbar('special-days').replace(navigation('special-days'),()=>nav).replace('Admin navigation</span>','Theme Studio</span>');
    return '<!doctype html><html lang="en"><head>'+adminHead('Theme Studio')+'<link rel="stylesheet" href="/css/theme-studio.css"></head><body>'+top+'<main id="admin-main" tabindex="-1" class="admin-container ts-workspace">'+body+'</main></body></html>';
}
function card(event,year) {
    return '<article class="ts-card"><div class="ts-art" aria-hidden="true">'+(artwork[event.id] ? '<img loading="lazy" decoding="async" alt="" src="/images/special-days/'+e(artwork[event.id])+'">' : e(event.icon))+'</div><div class="ts-card-body"><div class="ts-card-title"><h2>'+e(event.label)+'</h2><span class="ts-status">'+e(event.status)+'</span></div><p>'+e(event.message)+'</p><small>'+e(event.window ? dateLabel(event.window.start)+' – '+dateLabel(event.window.end) : 'Date not configured')+'</small><div class="ts-actions"><a class="admin-secondary-button" href="/?ullmsThemePreview='+encodeURIComponent(event.id)+'" target="_blank" rel="noopener">Preview</a><a class="admin-secondary-button" href="'+href('library')+'?edit='+encodeURIComponent(event.id)+'">Configure</a></div></div></article>';
}
function render(slug,data,query) {
    const {year,themes,published,attempt}=data;
    const title=sections.find(row=>row[0]===slug)[1];
    const header='<header class="ts-heading"><div><small>Theme Studio / '+e(title)+'</small><h1>'+e(title)+'</h1><p>Manage seasonal experiences for ULLMS · Asia/Colombo · '+year+'</p></div><a class="admin-secondary-button" href="'+legacy+'?year='+year+'">Manage settings</a></header>';
    if(slug==='calendar'||slug==='sync') return header+'<section class="ts-panel"><h2>'+e(title)+'</h2><p>Calendar source: '+e(published.status)+'</p><p>Last synchronization attempt: '+e(attempt?.status || 'Not recorded')+'</p><a class="admin-button" href="'+legacy+'?year='+year+'">Open existing calendar controls</a></section>';
    if(slug==='library' && typeof query.edit==='string'){
        const event=themes.find(t=>t.id===query.edit);
        if(!event) return header+'<p role="alert">Theme not found.</p><a href="'+href('library')+'">Back to library</a>';
        const fields=[['Theme',event.label],['Status',event.status],['Greeting',event.message],['Date override',event.override||'Automatic / not set'],['Custom start',event.range?.start||'Default'],['Custom end',event.range?.end||'Default'],['Effective window',event.window?dateLabel(event.window.start)+' – '+dateLabel(event.window.end):'Not configured']];
        return header+'<a href="'+href('library')+'">← Back to library</a><div class="ts-editor">'+card(event,year)+'<section class="ts-panel"><h2>Theme configuration</h2><dl class="ts-details">'+fields.map(([label,value])=>'<div><dt>'+e(label)+'</dt><dd>'+e(value)+'</dd></div>').join('')+'</dl><p>Configuration changes currently use the existing protected settings form.</p><a class="admin-button" href="'+legacy+'?year='+year+'#date-'+encodeURIComponent(event.id)+'">Edit schedule and effects</a></section></div>';
    }
    if(slug==='library'||slug==='preview'){
        const q=typeof query.q==='string'?query.q.slice(0,100):'';
        const statuses=['Active','Scheduled','Completed','Disabled','Needs date'];
        const status=statuses.includes(query.status)?query.status:'';
        const filtered=themes.filter(t=>(t.label+' '+t.status).toLowerCase().includes(q.toLowerCase())&&(!status||t.status===status));
        return header+'<form class="ts-search" method="get" action="'+href(slug)+'"><label for="ts-search">Search themes</label><input id="ts-search" name="q" type="search" maxlength="100" value="'+e(q)+'"><label for="ts-status">Status</label><select id="ts-status" name="status"><option value="">All statuses</option>'+statuses.map(v=>'<option'+(v===status?' selected':'')+'>'+e(v)+'</option>').join('')+'</select><button class="admin-secondary-button">Apply</button><a href="'+href(slug)+'">Reset</a></form><p>'+filtered.length+' of '+themes.length+' themes</p><div class="ts-grid">'+filtered.map(t=>card(t,year)).join('')+'</div>'+(filtered.length?'':'<p role="status">No matching themes.</p>');
    }
    const stats=[['Total themes',themes.length],['Active now',themes.filter(t=>t.status==='Active').length],['Scheduled',themes.filter(t=>t.status==='Scheduled').length],['Needs date',themes.filter(t=>t.status==='Needs date').length]];
    return header+'<div class="ts-stats">'+stats.map(([label,value])=>'<article class="ts-panel"><small>'+label+'</small><strong>'+value+'</strong></article>').join('')+'</div><section class="ts-panel"><h2>Theme operations</h2><div class="ts-actions">'+sections.slice(1).map(([key,label])=>'<a class="admin-secondary-button" href="'+href(key)+'">'+e(label)+'</a>').join('')+'</div></section><h2>Active themes</h2><div class="ts-grid">'+themes.filter(t=>t.status==='Active').map(t=>card(t,year)).join('')+'</div>'+(stats[1][1]?'':'<p>No active themes at this time.</p>');
}
export function registerThemeStudio(app) {
    app.all(root+'/:section?',async(req,res,next)=>{
        const slug=req.params.section||'';
        try{
            if(!await adminMay(req,app.locals.portalStore,'admin.settings.manage')) return res.redirect(302,'/team/admin/login');
            res.set('Cache-Control','no-store');
            if(!['GET','HEAD'].includes(req.method)) return res.sendStatus(405);
            if(!sections.some(row=>row[0]===slug)) return res.status(404).send('Theme Studio page not found.');
            return res.send(shell(slug,render(slug,await themeStudioData(app.locals.portalStore),req.query||{})));
        }catch(error){
            app.locals.runtimeMonitor?.recordError?.(error,{path:req.path,kind:'theme-studio'});
            return res.status(503).send(adminErrorPage({active:'special-days',message:'Theme Studio could not be loaded. Please try again.'}));
        }
    });
}
