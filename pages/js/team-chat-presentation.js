const icons={
    message:'<path d="M21 11.5a8.5 8.5 0 0 1-9 8.5 9.6 9.6 0 0 1-4-.8L3 21l1.8-4A8.4 8.4 0 0 1 3 11.5 8.5 8.5 0 0 1 21 11.5Z"/>',
    lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    back:'<path d="m15 18-6-6 6-6"/>',send:'<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    support:'<path d="M3 13v-2a9 9 0 0 1 18 0v2M3 13h3a2 2 0 0 1 2 2v4H5a2 2 0 0 1-2-2Zm18 0h-3a2 2 0 0 0-2 2v4h3a2 2 0 0 0 2-2Z"/>',
    people:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m3 3a5 5 0 0 1 2 4v2"/>',
    shield:'<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Z"/><path d="m9 12 2 2 4-4"/>',
    book:'<path d="m2 9 10-5 10 5-10 5Zm4 2v6l6 3 6-3v-6"/>',
    code:'<path d="m8 6-6 6 6 6m8-12 6 6-6 6M14 4l-4 16"/>',
    translate:'<path d="M3 5h12M9 2v3m-4 4c1 4 5 7 8 8m-1-12c0 5-5 10-9 12m12 4 4-10 4 10m-7-3h6"/>',
    reply:'<path d="m9 10-6 5 6 5M3 15h11a7 7 0 0 0 7-7V5"/>',
    bookmark:'<path d="M6 4h12v17l-6-4-6 4Z"/>',pin:'<path d="m15 3 6 6-3 1-4 4 1 3-2 2-8-8 2-2 3 1 4-4ZM9 15l-6 6"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>',check:'<path d="m5 12 4 4L19 6"/>'
};
export const icon=name=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+(icons[name]||icons.message)+'</svg>';
export const roomIcon=(key,kind)=>kind==='direct'?'lock':({support:'support',admin:'shield',manager:'people',moderator:'shield',lecturer:'book',representative:'people',developer:'code',translator:'translate'})[key]||'message';
export const initials=value=>String(value||'?').trim().split(/\s+/).slice(0,2).map(s=>s.slice(0,1)).join('').toUpperCase();
export const shortTime=value=>{const d=new Date(value);if(!value||Number.isNaN(d.getTime()))return '';return d.toLocaleTimeString('en-GB',{timeZone:'Asia/Colombo',hour:'2-digit',minute:'2-digit'});};
export const dayKey=value=>{const d=new Date(value);return !value||Number.isNaN(d.getTime())?'':d.toLocaleDateString('en-CA',{timeZone:'Asia/Colombo'});};
export const dayLabel=value=>dayKey(value)===dayKey(Date.now())?'Today':new Date(value).toLocaleDateString('en-GB',{timeZone:'Asia/Colombo',day:'numeric',month:'long',year:'numeric'});
