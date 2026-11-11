// Birthday celebration for signed-in students and representatives.
// Asks /api/birthday at most every 6 hours (and once on a new Sri Lanka day) and remembers the answer in this browser.
// On the birthday: html[data-birthday="1"] switches on the festive look (pages/css/birthday.css), a greeting card shows once, and confetti falls once.
(() => {
    const KEY = 'uovt-birthday', SEEN = 'uovt-birthday-seen';
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());
    const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
    const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* storage blocked: still works for this page */ } };

    async function status() {
        let cached = null;
        try { cached = JSON.parse(read(KEY) || 'null'); } catch { cached = null; }
        if (cached && cached.day === today && Date.now() - cached.at < 6 * 3600 * 1000) return cached;
        try {
            const response = await fetch('/api/birthday', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
            if (!response.ok) return { birthday: false };
            const data = await response.json();
            const result = { day: today, at: Date.now(), birthday: data.birthday === true, name: data.name || '', age: data.age || null };
            write(KEY, JSON.stringify(result));
            return result;
        } catch { return { birthday: false }; }
    }

    function confetti() {
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const canvas = document.createElement('canvas');
        canvas.className = 'birthday-confetti';
        canvas.setAttribute('aria-hidden', 'true');
        document.body.append(canvas);
        const ctx = canvas.getContext('2d');
        const fit = () => { canvas.width = innerWidth; canvas.height = innerHeight; };
        fit();
        const colors = ['#ff4d8d', '#ffb703', '#22c1c3', '#7c4dff', '#4cd964', '#ff7a45'];
        const pieces = Array.from({ length: 140 }, () => ({
            x: Math.random() * canvas.width, y: -20 - Math.random() * canvas.height * .5, w: 6 + Math.random() * 6, h: 8 + Math.random() * 8,
            vy: 2 + Math.random() * 3, vx: -1.5 + Math.random() * 3, rot: Math.random() * 6, vr: -.15 + Math.random() * .3, color: colors[Math.floor(Math.random() * colors.length)]
        }));
        const end = Date.now() + 4500;
        (function frame() {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            pieces.forEach(p => {
                p.x += p.vx; p.y += p.vy; p.rot += p.vr;
                ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.color; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
            });
            if (Date.now() < end) requestAnimationFrame(frame); else canvas.remove();
        })();
    }

    function ribbon(name) {
        const bar = document.createElement('div');
        bar.className = 'birthday-ribbon';
        bar.setAttribute('role', 'status');
        bar.textContent = '🎂 Happy birthday' + (name ? ', ' + name : '') + '! Wishing you a wonderful day.';
        document.body.prepend(bar);
    }

    function card(name, age) {
        const box = document.createElement('section');
        box.className = 'birthday-card';
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-label', 'Birthday greeting');
        const title = document.createElement('h2');
        title.textContent = 'Happy birthday' + (name ? ', ' + name : '') + '!';
        const text = document.createElement('p');
        text.textContent = (age ? 'Here is to ' + age + ' wonderful years. ' : '') + 'From all of us at the UoVT Student Learning Space: enjoy your day, and thank you for being part of this community.';
        const close = document.createElement('button');
        close.type = 'button';
        close.textContent = 'Thank you!';
        close.addEventListener('click', () => box.remove());
        box.append(title, text, close);
        document.body.append(box);
        close.focus();
        document.addEventListener('keydown', function onKey(event) { if (event.key === 'Escape') { box.remove(); document.removeEventListener('keydown', onKey); } });
    }

    status().then(result => {
        if (!result.birthday) { delete document.documentElement.dataset.birthday; return; }
        document.documentElement.dataset.birthday = '1';
        ribbon(result.name);
        if (read(SEEN) !== today) { write(SEEN, today); card(result.name, result.age); confetti(); }
    });
})();
