import { pageTitle } from '../../lib/ui-config.js';
// /team — the front door for the available team workspaces.
// To add a card, add a line to WORKSPACES.
const WORKSPACES = [
    {
        href: '/team/admin/login',
        title: 'Admin',
        category: 'Platform management',
        text: 'Manage students, learning resources, universities, and the wider student hub.',
        icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="5" rx="2"/><rect x="13" y="10" width="8" height="11" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/></svg>',
        theme: 'admin'
    },
    {
        href: '/team/develop/login',
        title: 'Developer',
        category: 'Engineering tools',
        text: 'Check system health, review audit activity, and work with platform diagnostics.',
        icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 8-4 4 4 4m8-8 4 4-4 4m-3-11-2 14"/></svg>',
        theme: 'developer'
    },
    {
        href: '/team/management/login',
        title: 'Management',
        category: 'Team operations',
        text: 'Coordinate support staff, review representative activity, and manage day-to-day team operations.',
        icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 9h8M8 13h5M8 17h3M7 4V2m10 2V2"/></svg>',
        theme: 'management'
    },
    {
        href: '/team/support/login',
        title: 'Support',
        category: 'People & support',
        text: 'Help students through the chat inbox, useful answers, and saved replies.',
        icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.5 9.6 9.6 0 0 1-4-.8L3 21l1.8-4A8.4 8.4 0 0 1 3 11.5 8.5 8.5 0 0 1 12 3a8.5 8.5 0 0 1 9 8.5Z"/><path d="M8 12h.01M12 12h.01M16 12h.01"/></svg>',
        theme: 'support'
    },
    {
        href: '/team/representative',
        title: 'Department Representative',
        category: 'Department community',
        text: 'Add learning resources for your department and stay connected with the admin team.',
        icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
        theme: 'representative'
    }
];

export default async function (req, res) {
    res.send(`<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta name="robots" content="noindex, nofollow"><meta name="theme-color" content="#f4f7fc"><title>${pageTitle('Workspaces', { space: 'team' })}</title>
<link href="/css/global.css" rel="stylesheet"><link href="/css/admin.css" rel="stylesheet"><link href="/css/admin-polish.css" rel="stylesheet"><link href="/css/team.css" rel="stylesheet"></head>
<body class="team-hub-body"><a class="team-hub-skip" href="#team-workspaces">Skip to workspaces</a>
<main class="team-hub-page" id="team-workspaces">
    <header class="team-hub-header">
        <a class="team-hub-brand" href="/" aria-label="ULLMS home"><span class="team-hub-brand-mark">U</span><span>ULLMS<small>TEAM PORTAL</small></span></a>
        <a class="team-hub-home" href="/">Back to student site <span aria-hidden="true">↗</span></a>
    </header>
    <section class="team-hub-hero" aria-labelledby="team-hub-title">
        <div class="team-hub-hero-copy">
            <p class="team-hub-eyebrow"><span aria-hidden="true"></span> One team, one shared mission</p>
            <h1 id="team-hub-title">Welcome to your<br><span>workspace.</span></h1>
            <p class="team-hub-lede">Choose your space to support, build, and grow a better learning experience for every student.</p>
        </div>
        <div class="team-hub-orbit" aria-hidden="true">
            <span class="team-hub-orbit-ring"></span><span class="team-hub-orbit-core">U</span>
            <span class="team-hub-orbit-dot is-one"></span><span class="team-hub-orbit-dot is-two"></span><span class="team-hub-orbit-dot is-three"></span>
        </div>
    </section>
    <section class="team-hub-directory" aria-labelledby="team-hub-directory-title">
        <div class="team-hub-section-heading"><div><p>YOUR TEAM SPACES</p><h2 id="team-hub-directory-title">Where would you like to go?</h2></div><span>05 workspaces</span></div>
        <div class="team-hub-grid">${WORKSPACES.map(({ href, title, category, text, icon, theme }, index) => `<a class="team-hub-card is-${theme}" href="${href}">
            <span class="team-hub-card-top"><span class="team-hub-icon">${icon}</span><span class="team-hub-number">0${index + 1}</span></span>
            <span class="team-hub-category">${category}</span><span class="team-hub-card-title">${title}</span>
            <span class="team-hub-description">${text}</span>
            <span class="team-hub-card-action">Open workspace <span aria-hidden="true">→</span></span>
        </a>`).join('')}</div>
    </section>
    <footer class="team-hub-footer"><span>ULLMS <span aria-hidden="true">·</span> Team portal</span><span>Here to make learning better, together.</span></footer>
</main></body></html>`);
}
