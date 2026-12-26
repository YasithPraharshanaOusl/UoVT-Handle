(() => {
const icons = globalThis.ULLMSCategoryIcons;
const list = document.getElementById('rows'), sidebar = document.getElementById('sidebar'), form = document.getElementById('form'), dialog = document.getElementById('drawer');
const defaults = [
 ['timetable','Timetable','calendar-clock',12],['lectureVideo','Lecture videos','square-play',24],['lecturePresenNote','Lecture notes','file-text',38],['shortNote','Short notes','sticky-note',14],['kuppi-classes','Kuppi Classes','users',6],['ca-cat-past-paper','CA & CAT Past Paper','clipboard-check',10],['pastPaper','Past papers','files',22],['studentHandbook','Student handbook','book-open',3],['otherDocuments','Other documents','folder',0],['other-session','Other Session','layers',0]];
let data = defaults.map(([slug,label,icon_value,links]) => ({slug,label,icon_type:'library',icon_value,links,active:true,semesterWise:true}));
let editing = null;
function element(tag, text, cls) { const e=document.createElement(tag); if(text)e.textContent=text;if(cls)e.className=cls;return e; }
function button(label, fn) { const b=element('button',label,'secondary');b.type='button';b.addEventListener('click',fn);return b; }
function sidebarRender(){ sidebar.replaceChildren(...[...list.children].map(r=>data.find(d=>d.slug===r.dataset.reorderId)).filter(d=>d?.active).map(d=>{const li=element('li');li.append(icons.createCategoryIcon(d),element('span',d.label));return li;})); }
function row(d){
 const li=element('li','','am-row'+(d.active?'':' is-off'));li.dataset.reorderId=d.slug;
 const grip=element('button','⠿','am-drag');grip.dataset.dragHandle='';grip.setAttribute('aria-label','Move '+d.label);grip.type='button';
 const main=element('div','','am-row-main'),title=element('div','','am-row-title');title.append(icons.createCategoryIcon(d,{size:20}),element('span',d.label));
 main.append(title,element('span',(d.active?'Visible':'Hidden')+' · '+d.links+' links'+(d.semesterWise?'':' · Whole programme'),'tag'));
 const actions=element('div','','actions');actions.append(button('Edit',()=>open(d)),button(d.active?'Hide':'Show',()=>{d.active=!d.active;li.replaceWith(row(d));sidebarRender();}));
 if(!d.links)actions.append(button('Delete',()=>{if(confirm('Delete '+d.label+'?')){data=data.filter(x=>x!==d);li.remove();list.dispatchEvent(new Event('category-list-changed'));sidebarRender();}}));
 li.append(grip,main,actions);return li;
}
function open(d){editing=d;document.getElementById('drawer-title').textContent=d?'Edit category':'Add category';form.elements.label.value=d?.label||'';form.elements.icon_type.value=d?.icon_type||'library';form.elements.icon_value.value=d?.icon_value||'folder';form.elements.semesterWise.value=String(d?.semesterWise??true);form.elements.icon_type.dispatchEvent(new Event('change'));dialog.showModal();form.elements.label.focus();}
document.getElementById('add').onclick=()=>open(null);for(const id of ['close','cancel'])document.getElementById(id).onclick=()=>dialog.close();
form.addEventListener('submit',e=>{e.preventDefault();const choice=icons.validateCategoryIconInput(form.elements.icon_type.value,form.elements.icon_value.value);if(!choice)return;const label=form.elements.label.value.trim();if(label.length<2)return;
 if(editing){Object.assign(editing,choice,{label,semesterWise:form.elements.semesterWise.value==='true'});[...list.children].find(x=>x.dataset.reorderId===editing.slug)?.replaceWith(row(editing));}
 else{const slug=label.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');if(!slug||data.some(x=>x.slug===slug)){alert('Choose a unique category name.');return;}const d={slug,label,...choice,links:0,active:true,semesterWise:form.elements.semesterWise.value==='true'};data.push(d);list.append(row(d));list.dispatchEvent(new Event('category-list-changed'));}
 sidebarRender();dialog.close();});
list.append(...data.map(row));sidebarRender();
window.fetch=async(url,options)=>{const ids=options.body.get('order').split(',');if(ids.length!==data.length||new Set(ids).size!==ids.length||ids.some(id=>!data.some(d=>d.slug===id)))return {ok:false,json:async()=>({ok:false,message:'Invalid order'})};data=ids.map(id=>data.find(d=>d.slug===id));sidebarRender();return {ok:true,json:async()=>({ok:true})};};
new MutationObserver(sidebarRender).observe(list,{childList:true});
})();
