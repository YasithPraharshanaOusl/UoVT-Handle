import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { createPageRenderer } from '../lib/page-renderer.js';
import fs from 'node:fs';
import { RepresentativeScreens } from '../component/rep-ui.js';
import { isRepresentativeVideoUrl, parseRepresentativeSubmissions, registerRepresentativeApi } from '../api/representative.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('representative workspace follows the gear theme selection', () => {
    const css = fs.readFileSync(path.join(root, 'pages/css/representative.css'), 'utf8');
    const prefs = fs.readFileSync(path.join(root, 'pages/js/theme-boot.js'), 'utf8');
    for (const tone of ['rose', 'lavender', 'ocean', 'forest', 'sunset', 'warm', 'eyecare', 'sepia']) {
        assert.ok(css.includes(`html[data-theme="light"][data-tone="${tone}"]`), `missing palette for ${tone}`);
    }
    assert.ok(css.includes('html[data-theme="dark"]'));
    assert.ok(!css.includes('data-rep-mode') && !css.includes('data-rep-theme'));
    assert.match(prefs, /\['rose', 'lavender', 'ocean', 'forest', 'sunset'\]\.includes\(resolved\)/);
});

test('representative workspace keeps workspace screens while authentication lives on its own page', () => {
    const markup = RepresentativeScreens({
        rep: { status: 'approved', name: 'Riya Example', department: 'Information Technology' },
        request: { status: 'approved' }
    });
    for (const screen of ['dashboard', 'send', 'chat']) {
        assert.match(markup, new RegExp(`data-screen="${screen}"`));
    }
    assert.doesNotMatch(markup, /data-screen="(?:login|signup)"|data-form="(?:login|signup)"/);
    for (const selector of [
        'data-send-mode="single"',
        'data-send-mode="bulk"',
        'data-form="single"',
        'data-form="bulk"',
        'data-chat-form',
        'data-bulk-input',
        'data-bulk-count',
        'name="url"',
        'name="links"',
        'name="message"'
    ]) {
        assert.ok(markup.includes(selector), `missing ${selector}`);
    }
});

test('representative sign-in and student registration use a dedicated branded auth page', async () => {
    const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
    const handler = await renderer.load('team/representative/login');
    const store = {
        async getSession() { return null; }
    };
    const response = () => ({
        html: '',
        statusCode: 200,
        send(html) { this.html = html; return this; },
        redirect(code, path) { this.statusCode = code; this.location = path; return this; },
        status(code) { this.statusCode = code; return this; }
    });
    const req = {
        query: {},
        app: { locals: { portalStore: store, security: { parseCookies() { return {}; } } } }
    };
    const login = response();
    await handler(req, login);
    assert.match(login.html, /Make learning feel a little more connected/);
    assert.match(login.html, /action="\/account\/login\?next=%2Fteam%2Frepresentative"/);
    assert.match(login.html, /href="\/team\/representative\/login\?mode=signup"/);

    req.query.mode = 'signup';
    const signup = response();
    await handler(req, signup);
    assert.match(signup.html, /Create your student account/);
    assert.match(signup.html, /action="\/account\/signup"/);
    assert.match(signup.html, /data-organization-form/);
    assert.match(signup.html, /name="universityIndexNo"/);
    assert.match(signup.html, /href="\/team\/representative\/login"/);
});

test('representative screen values are escaped before entering HTML', () => {
    const markup = RepresentativeScreens({
        rep: { status: 'approved', name: '<img src=x onerror=alert(1)> Ava', department: '<script>bad()</script>' },
        request: { status: 'approved' }
    });
    assert.ok(markup.includes('&lt;img src=x onerror=alert(1)&gt;'));
    assert.ok(markup.includes('&lt;script&gt;bad()&lt;/script&gt;'));
    assert.ok(!markup.includes('<script>bad()</script>'));
});

test('representative workspace requires approval and uses no demo submission data', () => {
    const markup = RepresentativeScreens({
        rep: { name: 'Riya Example', department: 'Information Technology' },
        request: { status: 'pending' }
    });
    assert.match(markup, /Your request is with the admin team/);
    assert.doesNotMatch(markup, /data-request-access/);
    assert.doesNotMatch(markup, /data-form="single"|data-chat-form|Software Engineering II/);
});

test('a student without a representative request can ask an admin for approval', () => {
    const markup = RepresentativeScreens({
        rep: { name: 'Riya Example', department: 'Information Technology' }
    });
    assert.match(markup, /data-request-access/);
    assert.match(markup, /One quick approval first/);
});

test('representative submission validation accepts secure video URLs only', () => {
    assert.equal(isRepresentativeVideoUrl('https://youtu.be/abc123'), true);
    assert.equal(isRepresentativeVideoUrl('https://drive.google.com/file/d/abc123/view'), true);
    assert.equal(isRepresentativeVideoUrl('http://youtube.com/watch?v=abc123'), false);
    assert.equal(isRepresentativeVideoUrl('https://example.com/video'), false);
    assert.equal(parseRepresentativeSubmissions({
        title: 'Lecture 1', course: 'Computing', semester: '2', url: 'https://youtu.be/abc123'
    }).entries.length, 1);
    assert.match(parseRepresentativeSubmissions({
        title: 'Lecture 1', course: 'Computing', semester: 'Year 1', url: 'https://youtu.be/abc123'
    }).error, /semester/);
});

test('representative APIs authenticate a student and persist requests, links, and admin chat', async t => {
    const handlers = new Map();
    const calls = [];
    const store = {
        async getSession(token, type) { return token === 'student-token' && type === 'student' ? 'riya' : null; },
        async getStudentProfile() { return { username: 'riya', display_name: 'Riya', department_id: 7 }; },
        async initialize() {},
        async getRepresentativeDashboard() {
            return { request: { status: 'approved' }, dashboard: {}, submissions: [], messages: [] };
        },
        async requestRepresentativeAccess(username) { calls.push(['request', username]); return { status: 'pending' }; },
        async getSystemSettings() { return { featureSubmissions: true }; },
        async getResourceCategories() { return [{ slug: 'lectureVideo', label: 'Lecture videos' }]; },
        async createRepresentativeSubmissions(username, entries) {
            calls.push(['submissions', username, entries]);
            return entries;
        },
        async getRepresentativeRequest() { return { status: 'approved' }; },
        async addRepresentativeMessage(username, role, name, body) {
            calls.push(['message', username, role, body]);
            return { id: 8, username, sender_role: role, sender_name: name, body, created_at: new Date().toISOString() };
        },
        async listRepresentativeMessages() { return []; }
    };
    const app = {
        locals: {
            portalStore: store,
            security: {
                parseCookies() { return { sessionToken: 'student-token' }; },
                async rateLimit() { return true; }
            }
        },
        get(path, handler) { handlers.set(`GET ${path}`, handler); },
        post(path, handler) { handlers.set(`POST ${path}`, handler); },
        delete(path, handler) { handlers.set(`DELETE ${path}`, handler); }
    };
    registerRepresentativeApi(app);
    const response = () => ({
        headers: {},
        set(name, value) { this.headers[name] = value; return this; },
        json(body) { this.body = body; return this; },
        status(code) { this.statusCode = code; return this; }
    });

    await t.test('representative page loads the signed-in student workspace and gates anonymous visitors', async () => {
        const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
        const handler = await renderer.load('team/representative/page');
        const store = {
            async getSession(token, type) { return token === 'student-token' && type === 'student' ? 'riya' : null; },
            async getStudentProfile() {
                return {
                    username: 'riya', display_name: 'Riya Perera', department_id: 7,
                    department: 'Information Technology', faculty: 'Technology',
                    university: 'University of Vocational Technology (UoVT)', gender: 'female'
                };
            },
            async initialize() {},
            async getRepresentativeDashboard() {
                return {
                    request: { status: 'approved', department: 'Information Technology', faculty: 'Technology', university: 'University of Vocational Technology (UoVT)' },
                    dashboard: { student_count: 9, video_count: 4, representative_video_count: 2, pending_count: 1, unread_count: 0, monthly_videos: 1, students_helped: 3 },
                    submissions: [],
                    messages: []
                };
            },
            async getRepresentativeCourses() { return ['Networking']; },
            async getResourceCategories() { return [{ slug: 'lectureVideo', label: 'Lecture videos', icon: '▶' }]; }
        };
        const response = () => ({
            html: '',
            redirect: '',
            statusCode: 200,
            send(html) { this.html = html; return this; },
            redirect(code, path) { this.statusCode = code; this.redirect = path; return this; },
            status(code) { this.statusCode = code; return this; }
        });
        const req = {
            headers: { cookie: 'sessionToken=student-token' },
            app: { locals: { portalStore: store, security: { parseCookies() { return { sessionToken: 'student-token' }; } } } }
        };
        const rendered = response();
        await handler(req, rendered);
        assert.match(rendered.html, /Riya Perera/);
        assert.match(rendered.html, /data-count="9">9/);
        assert.match(rendered.html, /Information Technology/);
        assert.match(rendered.html, /Networking/);
        assert.doesNotMatch(rendered.html, /Interface preview|Sample details only/);

        req.app.locals.security.parseCookies = () => ({});
        const anonymous = response();
        await handler(req, anonymous);
        assert.equal(anonymous.redirect, '/team/representative/login');
    });

    const me = response();
    await handlers.get('GET /api/representative/me')({ headers: {} }, me);
    assert.equal(me.body.profile.username, 'riya');

    const request = response();
    await handlers.get('POST /api/representative/request')({ headers: {} }, request);
    assert.equal(request.statusCode, 202);

    const submission = response();
    await handlers.get('POST /api/representative/submissions')({
        headers: {},
        body: { title: 'Lecture one', course: 'Computing', semester: '1', url: 'https://youtu.be/abc' }
    }, submission);
    assert.equal(submission.statusCode, 201);
    assert.equal(calls.find(call => call[0] === 'submissions')[2][0].title, 'Lecture one');

    const message = response();
    await handlers.get('POST /api/representative/messages')({ headers: {}, body: { message: 'Hello admin' } }, message);
    assert.equal(message.statusCode, 201);
    assert.equal(message.body.message.body, 'Hello admin');
});

test('representative layout renders an accessible full document with selected themes', async () => {
    const result = await build({
        entryPoints: [path.join(root, 'pages', 'team', 'representative', 'layout.jsx')],
        bundle: true,
        format: 'esm',
        platform: 'node',
        write: false
    });
    const bundled = result.outputFiles[0].text;
    const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled).toString('base64')}`;
    const { default: layout } = await import(moduleUrl);
    const html = layout({
        children: '<section data-screen="dashboard">Dashboard</section>',
        rep: { name: 'Riya Example', department: 'Information Technology', status: 'approved' },
        active: 'chat'
    });

    assert.match(html, /<html lang="en">/);
    assert.ok(!html.includes('rep-theme-toggle'), 'theme is chosen from the gear panel only');
    assert.match(html, /href="#rep-main">Skip to content/);
    assert.match(html, /aria-label="Main navigation"/);
    assert.match(html, /data-view="chat" aria-current="page"/);
    assert.match(html, /Riya Example/);
    assert.match(html, /Information Technology/);
    assert.match(html, /<section data-screen="dashboard">Dashboard<\/section>/);
    assert.match(html, /src="\/js\/representative\.js" defer/);
});
