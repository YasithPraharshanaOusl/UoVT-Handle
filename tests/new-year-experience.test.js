import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const js=readFileSync(new URL('../pages/js/new-year-experience.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../pages/css/new-year-experience.css',import.meta.url),'utf8');
const effects=readFileSync(new URL('../pages/js/special-day-effects.js',import.meta.url),'utf8');
test('New Year module is loaded after the authenticated preview API returns',()=>{assert.match(effects,/featured\.id === 'new-year'/);assert.match(effects,/import\('\/js\/new-year-experience\.js\?v=/);assert.match(effects,/root\.dataset\.specialDayPreview === 'admin'/);assert.match(effects,/window\.ullmsNewYearExperience\?\.destroy/);});
test('countdown uses Asia Colombo and simulation is isolated from actual schedule',()=>{assert.match(effects,/Asia\/Colombo/);assert.ok(effects.includes("target - Date.now() - serverOffset"));assert.match(js,/real event schedule unchanged/i);assert.doesNotMatch(js,/countdownAt\s*=/);});
test('Canvas respects particle caps, visibility and reduced motion',()=>{assert.match(js,/parts\.length < 144/);assert.match(js,/document\.visibilityState/);assert.match(js,/prefers-reduced-motion/);assert.match(js,/IntersectionObserver/);});
test('admin preview exposes required test actions and theme variants',()=>{for(const a of ['countdown-30','countdown-60','midnight','fireworks','confetti','ambient','pause','reset'])assert.ok(js.includes('data-ny-action="'+a+'"'));for(const s of ['light','dark','night'])assert.ok(js.includes('value="'+s+'"'));});
test('styles remain scoped and responsive',()=>{assert.match(css,/\.special-day-countdown/);assert.match(css,/@media\(max-width:760px\)/);assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);assert.doesNotMatch(css,/(^|\n)\s*(body|header|nav|footer)\s*\{/m);});

test('segmented countdown renders once, advances from server time and welcomes the next year', async () => {
    const {runInNewContext} = await import('node:vm');
    const start = effects.indexOf('    function newYearCountdown(');
    const end = effects.indexOf('    function buildBanner(', start);
    const source = effects.slice(start,end);
    const target = Date.parse('2028-01-01T00:00:00+05:30');
    let now = target - 86407000, tick, stopped = false, midnight = 0;
    class Element {
        constructor() {
            this.children = [];
            this.attributes = {};
            this.classList = {toggle(name,value) { this[name] = value; }, add(name) { this[name] = true; }};
            this._text = '';
        }
        append(...nodes) { this.children.push(...nodes); }
        addEventListener() {}
        remove() { this.removed = true; }
        setAttribute(name,value) { this.attributes[name] = value; }
        get textContent() { return this._text; }
        set textContent(value) { this._text = value; this.children = []; }
        dispatchEvent(event) { if (event.type === 'ny-midnight') midnight++; }
    }
    class Clock extends Date { static now() { return now; } }
    const timer = runInNewContext(source + '\nnewYearCountdown(target,true)', {
        target, Date: Clock, Intl, serverOffset: 2000, countdownTimer: null,
        setInterval(fn) { tick=fn; return 1; }, clearInterval() { stopped=true; },
        Event: class { constructor(type) { this.type = type; } },
        document: {createElement:() => new Element(), visibilityState:'visible'}
    });
    assert.deepEqual(timer.children.map(cell => cell.children[0].textContent), ['01','00','00','05']);
    assert.match(timer.attributes['aria-label'],/2028/);
    now = target - 4000;
    tick();
    assert.deepEqual(timer.children.map(cell => cell.children[0].textContent), ['00','00','00','02']);
    // At midnight the banner heading becomes the greeting and the timer card is removed.
    const heading = new Element();
    timer.parentElement = {querySelector: selector => selector === '.special-day-title' ? heading : null, classList: timer.classList};
    timer.classList.remove = name => { delete timer.classList[name]; };
    now = target;
    tick();
    assert.equal(heading.textContent,'Happy New Year 2028');
    assert.equal(timer.attributes['aria-label'],'Happy New Year 2028');
    assert.ok(timer.removed);
    assert.equal(midnight,1);
    assert.ok(stopped);
});

test('the General Light homepage and compact banners share a colour-only seasonal override', () => {
    const block = css.slice(css.indexOf('/* New Year greeting in General Light'), css.indexOf('/* Specificity of the source rule'));
    assert.ok(block.length > 0);
    const rules = [...block.matchAll(/([^{}]+)\{([^{}]+)\}/g)];
    assert.ok(rules.length >= 5);
    for (const [, selector, declarations] of rules) {
        assert.ok(selector.includes('[data-theme="light"][data-tone="none"]'));
        assert.ok(selector.includes('.special-day-banner.ny-edition'));
        assert.ok(!selector.includes('.ny-edition--home'), 'the same palette must apply to both banner variants');
        assert.doesNotMatch(declarations, /(?:^|;)\s*(?:width|height|padding|margin|display|gap|font(?:-size|-weight)?|grid(?:-[\w-]+)?|line-height|position)\s*:/);
    }
});
