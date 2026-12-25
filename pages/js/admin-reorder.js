// Drag to reorder a list (the Document categories page). The list is <ul data-reorder="/post/address"> and every row that can move is
// <li data-reorder-id="..."> with a <button data-drag-handle>. A row moves with the mouse, a finger or the up and down arrow keys,
// and the new order is saved by itself a moment later: the page sends every id in order and shows "Saved" or what went wrong.
(() => {
    const list = document.querySelector('[data-reorder]');
    if (!list) return;
    const url = list.dataset.reorder;
    const status = document.querySelector('[data-reorder-status]');
    const rows = () => [...list.children].filter(row => row.matches('[data-reorder-id]'));
    let timer = 0;
    let saving = false;
    let again = false;
    let committed = rows().map(row => row.dataset.reorderId);
    let dragging = false;
    const restore = order => { const lookup = new Map(rows().map(row => [row.dataset.reorderId,row])); order.forEach(id => { if (lookup.has(id)) list.append(lookup.get(id)); }); };

    list.addEventListener('category-list-changed', () => { committed = rows().map(row => row.dataset.reorderId); });

    const say = (text, bad) => {
        if (!status) return;
        status.textContent = text;
        status.classList.toggle('is-bad', Boolean(bad));
    };

    async function save() {
        if (saving) { again = true; return; }
        saving = true;
        const submitted = rows().map(row => row.dataset.reorderId);
        say('Saving the new order...');
        try {
            const response = await fetch(url, {
                method: 'POST', credentials: 'same-origin',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
                body: new URLSearchParams({ action: 'reorder-resource-categories', ajax: '1', order: submitted.join(',') })
            });
            const answer = await response.json().catch(() => ({}));
            if (response.ok && answer.ok) committed = submitted;
            else { restore(committed); again = false; clearTimeout(timer); }
            say(response.ok && answer.ok ? 'Saved. Students now see the categories in this order.' : (answer.message || 'The order could not be saved. Reload the page and try again.'), !(response.ok && answer.ok));
        } catch (error) {
            restore(committed); again = false; clearTimeout(timer);
            say('The order could not be saved. Check your connection and try again.', true);
        }
        saving = false;
        if (again) { again = false; save(); }
    }
    const saveSoon = () => { clearTimeout(timer); say('Order changed...'); timer = setTimeout(save, 600); };

    // ---- keyboard: the arrow keys on the handle move the row one place
    list.addEventListener('keydown', event => {
        const handle = event.target.closest?.('[data-drag-handle]');
        if (saving || dragging || !handle || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
        const row = handle.closest('[data-reorder-id]');
        const next = event.key === 'ArrowUp' ? row.previousElementSibling : row.nextElementSibling;
        if (!next || !next.matches('[data-reorder-id]')) return;
        event.preventDefault();
        if (event.key === 'ArrowUp') next.before(row); else next.after(row);
        handle.focus();
        const place = rows().indexOf(row) + 1;
        say('Moved to place ' + place + ' of ' + rows().length + '.');
        saveSoon();
    });

    // ---- mouse and touch: pointer events, so one code path serves both. The row itself moves while it is held.
    list.addEventListener('pointerdown', event => {
        const handle = event.target.closest?.('[data-drag-handle]');
        if (saving || dragging || !handle || (event.pointerType === 'mouse' && event.button !== 0)) return;
        const row = handle.closest('[data-reorder-id]');
        event.preventDefault();
        clearTimeout(timer);
        dragging = true;
        list.setPointerCapture?.(event.pointerId);
        row.classList.add('is-dragging');
        const before = rows().map(item => item.dataset.reorderId);
        let pointerY = event.clientY;
        let scroller = 0;

        // The row swaps with a neighbour once the pointer has passed the middle of that neighbour, so rows do not flicker.
        const middle = node => { const box = node.getBoundingClientRect(); return box.top + box.height / 2; };
        const place = () => {
            for (let guard = 0; guard < 60; guard += 1) {
                const above = row.previousElementSibling;
                const below = row.nextElementSibling;
                if (above?.matches('[data-reorder-id]') && pointerY < middle(above)) above.before(row);
                else if (below?.matches('[data-reorder-id]') && pointerY > middle(below)) below.after(row);
                else break;
            }
        };
        const edgeScroll = () => {
            const edge = 70;
            let target = list.parentElement;
            while (target && !(target.scrollHeight > target.clientHeight && /auto|scroll/.test(getComputedStyle(target).overflowY))) target = target.parentElement;
            const bounds = target?.getBoundingClientRect() || {top:0,bottom:window.innerHeight};
            if (pointerY < bounds.top + edge) (target || window).scrollBy(0, -14);
            else if (pointerY > bounds.bottom - edge) (target || window).scrollBy(0, 14);
            else return;
            place();
        };
        scroller = setInterval(edgeScroll, 16);
        // The listeners sit on the document, not on the handle: moving the row in the page releases the pointer from the handle.
        const move = moveEvent => { if (moveEvent.pointerId === event.pointerId) { pointerY = moveEvent.clientY; place(); } };
        const finish = endEvent => {
            if (endEvent.pointerId !== event.pointerId) return;
            clearInterval(scroller);
            dragging = false;
            if (list.hasPointerCapture?.(event.pointerId)) list.releasePointerCapture(event.pointerId);
            row.classList.remove('is-dragging');
            document.removeEventListener('pointermove', move);
            document.removeEventListener('pointerup', finish);
            document.removeEventListener('pointercancel', finish);
            if (endEvent.type === 'pointercancel') restore(before);
            if (rows().map(item => item.dataset.reorderId).join(',') !== committed.join(',')) saveSoon();
        };
        document.addEventListener('pointermove', move);
        document.addEventListener('pointerup', finish);
        document.addEventListener('pointercancel', finish);
    });
})();
