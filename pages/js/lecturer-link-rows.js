// Progressive enhancement; the server still validates the original ordered text format.
const raw = document.querySelector('.lec-raw-links textarea');
const container = document.querySelector('.lec-link-rows');
if (raw && container && !raw.disabled) {
    const lines = raw.value.split(/\r?\n/).filter(line => line.trim());
    // Leave malformed text visible for correction following server validation.
    if (lines.length <= 50 && lines.every(line => line.indexOf('|') > 0)) {
        const rows = document.createElement('div');
        rows.className = 'lec-link-rows';
        const add = document.createElement('button');
        add.type = 'button';
        add.className = 'lec-secondary-button';
        add.textContent = '+ Add link';
        const sync = () => {
            const elements = [...rows.children];
            raw.value = elements.map(row => {
                const [title, url] = row.querySelectorAll('input');
                return title.value.trim() + ' | ' + url.value.trim();
            }).join('\n');
            elements.forEach((row, index) => {
                row.querySelectorAll('label span')[0].textContent = 'Link ' + (index + 1) + ' title';
                row.querySelector('[data-move="up"]').disabled = index === 0;
                row.querySelector('[data-move="down"]').disabled = index === elements.length - 1;
                row.querySelector('[data-remove]').disabled = elements.length === 1;
            });
            add.disabled = elements.length >= 50;
        };
        const append = (titleValue = '', urlValue = '') => {
            const row = document.createElement('div');
            row.className = 'lec-link-row';
            for (const [labelText, value, max, type] of [['Link title',titleValue,120,'text'],['HTTPS URL',urlValue,2048,'url']]) {
                const label = document.createElement('label');
                const span = document.createElement('span');
                span.textContent = labelText;
                const input = document.createElement('input');
                input.type = type;
                input.required = true;
                input.maxLength = max;
                input.value = value;
                if (type === 'text') input.pattern = '[^|]+';
                else input.pattern = 'https://.+';
                input.addEventListener('input', sync);
                label.append(span, input);
                row.append(label);
            }
            const actions = document.createElement('div');
            actions.className = 'lec-link-row-actions';
            for (const [text, label, action, data] of [
                ['↑','Move link up',()=>{ if(row.previousElementSibling) rows.insertBefore(row,row.previousElementSibling); },'up'],
                ['↓','Move link down',()=>{ if(row.nextElementSibling) rows.insertBefore(row.nextElementSibling,row); },'down'],
                ['×','Remove link',()=>{ if(rows.children.length>1) { const next = row.nextElementSibling || row.previousElementSibling; row.remove(); next.querySelector('input').focus(); } },'remove']
            ]) {
                const button = document.createElement('button');
                button.type = 'button'; button.className='lec-secondary-button';
                button.textContent=text; button.setAttribute('aria-label',label); button.title=label;
                if(data==='remove') button.dataset.remove=''; else button.dataset.move=data;
                button.addEventListener('click',()=>{action();sync();});
                actions.append(button);
            }
            row.append(actions);
            rows.append(row);
            sync();
            return row;
        };
        for(const line of lines) {
            const separator=line.indexOf('|');
            append(line.slice(0,separator).trim(),line.slice(separator+1).trim());
        }
        if(!rows.children.length) append();
        add.addEventListener('click',()=>{if(rows.children.length<50) append().querySelector('input').focus();});
        container.append(rows,add);
        raw.required=false;
        raw.closest('.lec-raw-links').hidden=true;
        container.hidden=false;
        raw.form.addEventListener('submit',sync);
    }
}
