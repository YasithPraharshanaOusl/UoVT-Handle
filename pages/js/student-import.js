// Students > Import CSV: a chosen file is read in the browser and put in the text box; the server never receives a file upload.
(function () {
    const file = document.getElementById('csvFile');
    const box = document.getElementById('csvText');
    const note = document.getElementById('csvNote');
    if (!file || !box) return;
    const LIMIT = Number(box.getAttribute('maxlength')) || 900000;
    file.addEventListener('change', () => {
        const chosen = file.files && file.files[0];
        if (!chosen) return;
        if (chosen.size > LIMIT) { box.value = ''; if (note) note.textContent = 'That file is too large. Split it into smaller files.'; return; }
        chosen.text().then(text => {
            box.value = text;
            if (note) note.textContent = chosen.name + ' is ready. Choose "Check the file" to see what it would change.';
        }).catch(() => { if (note) note.textContent = 'That file could not be read.'; });
    });
})();
