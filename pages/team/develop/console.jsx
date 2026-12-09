import { SAMPLE_QUERIES, SQL_KEYWORDS, MAX_ROWS } from '../../../lib/dev-console.js';

// Developer SQL console: read-only, with code suggestions (keywords, tables, columns).
// The safety rules live in lib/dev-console.js and are enforced again on the server for every query.
export default async function(req, res) {
    try {
        const { portalStore: store, developerAuth, devUi } = req.app.locals;
        const username = await developerAuth.require(req, res, { capability: 'developer.sql.run' });
        if (!username) return;
        if (req.method !== 'GET') return res.status(405).send('Method not allowed.');
        await store.initialize();
        const { escapeHtml, layout, sectionHead, icon, badge } = devUi;
        const unread = await store.countUnreadNotifications('developer');

        // Embedded as JSON; "<" is escaped so the data can never close the script tag.
        const safeJson = value => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '');
        const config = safeJson({ keywords: SQL_KEYWORDS, samples: SAMPLE_QUERIES, maxRows: MAX_ROWS });

        const body = `
        <section class="dev-section">
            ${sectionHead('PostgreSQL database', 'Run a query', badge('Read-only', 'ok'))}
            <div class="dev-console-grid">
                <div class="dev-card dev-console-main">
                    <label class="dev-console-label" for="sql">Query <small>· Ctrl + Enter to run · Tab accepts a suggestion</small></label>
                    <div class="dev-console-editor">
                        <textarea id="sql" class="dev-console-input" spellcheck="false" autocomplete="off" autocapitalize="off"
                            rows="9" aria-autocomplete="list" aria-controls="suggest"
                            placeholder="SELECT department, COUNT(*) FROM portal_users GROUP BY department">SELECT * FROM portal_users
LIMIT 20</textarea>
                        <ul id="suggest" class="dev-console-suggest" role="listbox" hidden></ul>
                    </div>
                    <div class="dev-console-actions">
                        <button class="dev-btn" id="run" type="button">${icon('terminal', 16)} Run query</button>
                        <button class="dev-btn is-ghost" id="csv" type="button" disabled>Download CSV</button>
                        <button class="dev-btn is-ghost" id="clear" type="button">Clear</button>
                        <span class="dev-console-status" id="status" role="status" aria-live="polite"></span>
                    </div>
                    <p class="dev-console-note">Only <code>SELECT</code>, <code>WITH</code>, <code>EXPLAIN</code> and <code>SHOW</code> are accepted. Queries run in a read-only
                    transaction (5 s limit, up to ${MAX_ROWS} rows). Password hashes, tokens and similar columns are hidden. Every query is written to the security log.</p>
                    <div class="dev-console-result" id="result" tabindex="0" aria-label="Query result"></div>
                </div>
                <aside class="dev-card dev-console-side" aria-label="Tables and saved queries">
                    <h2 class="dev-card-title">Examples</h2>
                    <div id="samples" class="dev-console-chips"></div>
                    <h2 class="dev-card-title" style="margin-top:18px">History</h2>
                    <div id="history" class="dev-console-chips"><span class="dev-console-muted">Nothing yet</span></div>
                    <h2 class="dev-card-title" style="margin-top:18px">Tables</h2>
                    <div id="schema" class="dev-console-schema"><span class="dev-console-muted">Loading…</span></div>
                </aside>
            </div>
        </section>`;

        const script = `<script type="application/json" id="console-config">${config}</script>
<script>
(function () {
    var cfg = JSON.parse(document.getElementById('console-config').textContent);
    var input = document.getElementById('sql');
    var box = document.getElementById('suggest');
    var statusEl = document.getElementById('status');
    var resultEl = document.getElementById('result');
    var csvButton = document.getElementById('csv');
    var schema = {};
    var matches = [];
    var active = 0;
    var last = null;
    var HISTORY_KEY = 'dev-console-history';

    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    // ---------- code suggestions ----------
    function currentWord() {
        var before = input.value.slice(0, input.selectionStart);
        var found = /[A-Za-z_][A-Za-z0-9_.]*$/.exec(before);
        return found ? found[0] : '';
    }
    function tablesInQuery() {
        var names = [], re = /\\b(?:from|join)\\s+([a-z_][a-z0-9_]*)/gi, m;
        while ((m = re.exec(input.value))) if (schema[m[1].toLowerCase()]) names.push(m[1].toLowerCase());
        return names;
    }
    function previousKeyword() {
        var before = input.value.slice(0, input.selectionStart).replace(/[A-Za-z_][A-Za-z0-9_.]*$/, '');
        var m = /([A-Za-z]+)\\s*$/.exec(before);
        return m ? m[1].toLowerCase() : '';
    }
    function candidates(word) {
        var lower = word.toLowerCase();
        var dot = lower.indexOf('.');
        if (dot > 0) {
            var table = lower.slice(0, dot), part = lower.slice(dot + 1);
            return (schema[table] || []).filter(function (c) { return c.indexOf(part) === 0; })
                .map(function (c) { return { label: table + '.' + c, insert: table + '.' + c, kind: 'column' }; });
        }
        var list = [];
        var wantTables = ['from', 'join'].indexOf(previousKeyword()) >= 0;
        var inQuery = tablesInQuery();
        var tableItems = Object.keys(schema).map(function (t) { return { label: t, insert: t, kind: 'table' }; });
        var columnItems = [];
        var seen = {};
        (inQuery.length ? inQuery : Object.keys(schema)).forEach(function (t) {
            schema[t].forEach(function (c) {
                if (!seen[c]) { seen[c] = 1; columnItems.push({ label: c, insert: c, kind: 'column', hint: t }); }
            });
        });
        var keywordItems = cfg.keywords.map(function (k) { return { label: k, insert: k, kind: 'keyword' }; });
        list = wantTables ? tableItems.concat(keywordItems, columnItems) : columnItems.concat(tableItems, keywordItems);
        return list.filter(function (c) { return c.label.toLowerCase().indexOf(lower) === 0 && c.label.toLowerCase() !== lower; });
    }
    function closeSuggest() { box.hidden = true; matches = []; }
    function showSuggest() {
        var word = currentWord();
        if (word.length < 1) return closeSuggest();
        matches = candidates(word).slice(0, 8);
        if (!matches.length) return closeSuggest();
        active = 0;
        box.textContent = '';
        matches.forEach(function (item, index) {
            var li = el('li', index === 0 ? 'is-active' : '');
            li.setAttribute('role', 'option');
            li.appendChild(el('span', 'dev-sg-label', item.label));
            li.appendChild(el('small', 'dev-sg-kind', item.hint ? item.kind + ' · ' + item.hint : item.kind));
            li.addEventListener('mousedown', function (event) { event.preventDefault(); accept(index); });
            box.appendChild(li);
        });
        box.hidden = false;
    }
    function accept(index) {
        var item = matches[index];
        if (!item) return;
        var word = currentWord();
        var start = input.selectionStart - word.length;
        var insert = item.insert;
        var caretBack = /\\(\\)$/.test(insert) ? 1 : 0;
        input.value = input.value.slice(0, start) + insert + input.value.slice(input.selectionStart);
        var caret = start + insert.length - caretBack;
        input.setSelectionRange(caret, caret);
        closeSuggest();
        input.focus();
    }
    function highlight() {
        Array.prototype.forEach.call(box.children, function (li, index) { li.className = index === active ? 'is-active' : ''; });
    }
    input.addEventListener('input', showSuggest);
    input.addEventListener('blur', function () { setTimeout(closeSuggest, 120); });
    input.addEventListener('keydown', function (event) {
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); return run(); }
        if (box.hidden) return;
        if (event.key === 'ArrowDown') { event.preventDefault(); active = (active + 1) % matches.length; highlight(); }
        else if (event.key === 'ArrowUp') { event.preventDefault(); active = (active - 1 + matches.length) % matches.length; highlight(); }
        else if (event.key === 'Tab' || event.key === 'Enter') { event.preventDefault(); accept(active); }
        else if (event.key === 'Escape') { closeSuggest(); }
    });

    // ---------- running a query ----------
    function setStatus(text, bad) { statusEl.textContent = text; statusEl.className = 'dev-console-status' + (bad ? ' is-error' : ''); }

    function renderResult(data) {
        resultEl.textContent = '';
        if (!data.columns.length) { resultEl.appendChild(el('p', 'dev-console-muted', 'The query ran but returned no columns.')); return; }
        var wrap = el('div', 'dev-console-table-wrap');
        var table = el('table', 'dev-console-table');
        var head = el('tr');
        data.columns.forEach(function (c) { head.appendChild(el('th', '', c)); });
        var thead = el('thead'); thead.appendChild(head); table.appendChild(thead);
        var tbody = el('tbody');
        data.rows.forEach(function (row) {
            var tr = el('tr');
            data.columns.forEach(function (c) {
                var v = row[c];
                var td = el('td', v === null || v === undefined ? 'is-null' : '', v === null || v === undefined ? 'NULL' : String(v));
                tr.appendChild(td);
            });
            tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        wrap.appendChild(table);
        resultEl.appendChild(wrap);
        if (!data.rows.length) resultEl.appendChild(el('p', 'dev-console-muted', 'No rows.'));
    }

    function run() {
        var sql = input.value;
        if (!sql.trim()) return setStatus('Write a query first.', true);
        setStatus('Running…');
        document.getElementById('run').disabled = true;
        fetch('/team/develop/api/query', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ sql: sql })
        }).then(function (response) {
            return response.json().catch(function () { return {}; }).then(function (data) { return { ok: response.ok, status: response.status, data: data }; });
        }).then(function (r) {
            document.getElementById('run').disabled = false;
            if (r.status === 401) { window.location.href = '/team/develop/login'; return; }
            if (!r.ok) { csvButton.disabled = true; last = null; resultEl.textContent = ''; return setStatus(r.data.error || 'The query failed.', true); }
            last = r.data;
            renderResult(r.data);
            csvButton.disabled = !r.data.rows.length;
            setStatus(r.data.rows.length + ' row' + (r.data.rows.length === 1 ? '' : 's') + ' · ' + r.data.milliseconds + ' ms' + (r.data.truncated ? ' · showing the first ' + r.data.rowLimit + ' rows only' : ''));
            saveHistory(sql);
        }).catch(function () {
            document.getElementById('run').disabled = false;
            setStatus('Could not reach the server.', true);
        });
    }
    document.getElementById('run').addEventListener('click', run);
    document.getElementById('clear').addEventListener('click', function () { input.value = ''; input.focus(); resultEl.textContent = ''; setStatus(''); });

    // ---------- CSV (cells that start with = + - @ are prefixed so spreadsheets never run them as formulas) ----------
    csvButton.addEventListener('click', function () {
        if (!last) return;
        function cell(v) {
            if (v === null || v === undefined) return '';
            var s = String(v);
            if (/^[=+\\-@\\t\\r]/.test(s)) s = "'" + s;
            return '"' + s.replace(/"/g, '""') + '"';
        }
        var lines = [last.columns.map(cell).join(',')];
        last.rows.forEach(function (row) { lines.push(last.columns.map(function (c) { return cell(row[c]); }).join(',')); });
        var blob = new Blob(['\\ufeff' + lines.join('\\r\\n')], { type: 'text/csv;charset=utf-8' });
        var link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'query-result.csv';
        document.body.appendChild(link); link.click(); link.remove();
        setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
    });

    // ---------- history, examples, tables ----------
    function readHistory() { try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); } catch (e) { return []; } }
    function saveHistory(sql) {
        try {
            var list = readHistory().filter(function (q) { return q !== sql; });
            list.unshift(sql);
            localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 12)));
        } catch (e) { /* storage unavailable: history is only a convenience */ }
        renderHistory();
    }
    function chip(label, sql) {
        var b = el('button', 'dev-chip', label);
        b.type = 'button';
        b.title = sql;
        b.addEventListener('click', function () { input.value = sql; input.focus(); });
        return b;
    }
    function renderHistory() {
        var holder = document.getElementById('history');
        var list = readHistory();
        holder.textContent = '';
        if (!list.length) return holder.appendChild(el('span', 'dev-console-muted', 'Nothing yet'));
        list.forEach(function (sql) { holder.appendChild(chip(sql.replace(/\\s+/g, ' ').slice(0, 38) + (sql.length > 38 ? '…' : ''), sql)); });
    }
    cfg.samples.forEach(function (s) { document.getElementById('samples').appendChild(chip(s[0], s[1])); });
    renderHistory();

    fetch('/team/develop/api/schema', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
        .then(function (r) { return r.json(); })
        .then(function (data) {
            schema = data.schema || {};
            var holder = document.getElementById('schema');
            holder.textContent = '';
            Object.keys(schema).forEach(function (name) {
                var details = el('details');
                var summary = el('summary', '', name);
                details.appendChild(summary);
                var list = el('div', 'dev-console-columns');
                schema[name].forEach(function (c) {
                    var b = el('button', 'dev-chip is-small', c);
                    b.type = 'button';
                    b.addEventListener('click', function () {
                        var pos = input.selectionStart;
                        input.value = input.value.slice(0, pos) + c + input.value.slice(input.selectionEnd);
                        input.focus(); input.setSelectionRange(pos + c.length, pos + c.length);
                    });
                    list.appendChild(b);
                });
                details.appendChild(list);
                holder.appendChild(details);
            });
        })
        .catch(function () { document.getElementById('schema').textContent = 'Table list unavailable.'; });
})();
</script>`;

        return res.send(layout({
            title: 'SQL console',
            subtitle: 'Look at your data safely. Nothing you run here can change it.',
            active: 'console', username, unread, body, script
        }));
    } catch (error) {
        console.error('Developer console page failed:', error);
        if (res.headersSent) return;
        return res.status(503).send('The SQL console is temporarily unavailable.');
    }
}
