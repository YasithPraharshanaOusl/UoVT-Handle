import { pageTitle } from '../../lib/ui-config.js';

// /team — workspace directory arranged by the team's reporting hierarchy.
const WORKSPACE_GROUPS = [
    {
        id: 'leadership',
        label: 'Platform leadership',
        note: 'System ownership and team coordination',
        layout: 'team-hub-row-leadership',
        items: [
            {
                href: '/team/admin/login',
                title: 'Admin',
                category: 'Platform administration',
                text: 'Manage system configuration, users, and platform operations.',
                icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 20 6v5c0 5-3.4 8.3-8 10-4.6-1.7-8-5-8-10V6l8-3Z"/><path d="m8.5 12 2.2 2.2 4.8-5"/></svg>',
                theme: 'admin',
                headerOnly: true
            },
            {
                href: '/team/management/login',
                title: 'Manager',
                category: 'Team management',
                text: 'Coordinate moderators and team operations, manage assignments, and review team activity.',
                icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 9h8M8 13h5M8 17h3M7 4V2m10 2V2"/></svg>',
                theme: 'management'
            },
            {
                href: '/team/develop/login',
                title: 'Developer',
                category: 'System engineering',
                text: 'Monitor system health, review audit activity, and work with platform diagnostics.',
                icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 8-4 4 4 4m8-8 4 4-4 4m-3-11-2 14"/></svg>',
                theme: 'developer'
            }
        ]
    },
    {
        id: 'translation',
        label: 'Translation',
        note: 'Language coverage and quality review',
        layout: 'team-hub-row-translator',
        items: [
            {
                href: '/team/translator',
                title: 'Translator',
                category: 'Language team',
                text: 'Translate phrases in your assigned languages, save drafts and submit completed work for review.',
                icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 8 6 6m-7-6h8M7 4h1m9 2h3m-7 14 5-12 5 12m-8-4h6"/></svg>',
                theme: 'translator'
            }
        ]
    },
    {
        id: 'moderation',
        label: 'Moderation',
        note: 'Operational review and assigned work',
        layout: 'team-hub-row-moderators',
        items: [
            {
                href: '/team/moderator/login',
                title: 'Moderators',
                category: 'Assigned operations',
                text: 'Review assigned student applications, academic resources, and support tasks according to granted permissions.',
                icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 20 6v5c0 5-3.4 8.3-8 10-4.6-1.7-8-5-8-10V6l8-3Z"/><path d="m8.5 12 2.2 2.2 4.8-5"/></svg>',
                theme: 'moderator'
            }
        ]
    },
    {
        id: 'frontline',
        label: 'Academic and student services',
        note: 'Teaching, department coordination, and student assistance',
        layout: 'team-hub-row-frontline',
        items: [
            {
                href: '/team/lecturer',
                title: 'Lecturer',
                category: 'Academic operations',
                text: 'Manage teaching and course tasks, with department-level task coverage at least equivalent to a Department Representative.',
                icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5.5 12 2l9 3.5L12 9 3 5.5Z"/><path d="M6 7v6c3 2.5 9 2.5 12 0V7M21 6v7"/></svg>',
                theme: 'lecturer'
            },
            {
                href: '/team/representative',
                title: 'Representative',
                category: 'Department community',
                text: 'Share academic resources for your department and stay connected with the administration.',
                icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
                theme: 'representative'
            },
            {
                href: '/team/support/login',
                title: 'Support',
                category: 'Student assistance',
                text: 'Help students through support conversations, useful answers, and saved replies.',
                icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.5 9.6 9.6 0 0 1-4-.8L3 21l1.8-4A8.4 8.4 0 0 1 3 11.5 8.5 8.5 0 0 1 12 3a8.5 8.5 0 0 1 9 8.5Z"/><path d="M8 12h.01M12 12h.01M16 12h.01"/></svg>',
                theme: 'support'
            }
        ]
    }
];

export default async function (req, res) {
    let cardNumber = 0;
    const adminWorkspace = WORKSPACE_GROUPS.flatMap(group => group.items).find(item => item.headerOnly);
    const groupsHtml = WORKSPACE_GROUPS.map(group => `
        <section class="team-hub-group ${group.layout}" aria-labelledby="team-hub-group-${group.id}">
            <div class="team-hub-group-heading">
                <div><h3 id="team-hub-group-${group.id}">${group.label}</h3><p>${group.note}</p></div>
                <span class="team-hub-group-count">${String(group.items.filter(item => !item.headerOnly).length).padStart(2, '0')}</span>
            </div>
            <div class="team-hub-grid">
                ${group.items.filter(item => !item.headerOnly).map(({ href, title, category, text, icon, theme }) => {
                    cardNumber += 1;
                    return `<a class="team-hub-card is-${theme}" href="${href}">
                        <span class="team-hub-card-top"><span class="team-hub-icon">${icon}</span><span class="team-hub-number">${String(cardNumber).padStart(2, '0')}</span></span>
                        <span class="team-hub-category">${category}</span><span class="team-hub-card-title">${title}</span>
                        <span class="team-hub-description">${text}</span>
                        <span class="team-hub-card-action">Open workspace <span aria-hidden="true">→</span></span>
                    </a>`;
                }).join('')}
            </div>
        </section>`).join('');

    res.send(`<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta name="robots" content="noindex, nofollow"><meta name="theme-color" content="#f4f7fc"><title>${pageTitle('Workspaces', { space: 'team' })}</title>
<link href="/css/global.css" rel="stylesheet"><link href="/css/admin.css" rel="stylesheet"><link href="/css/admin-polish.css" rel="stylesheet"><link href="/css/team.css" rel="stylesheet"><link href="/css/team-hierarchy.css" rel="stylesheet"></head>
<body class="team-hub-body"><a class="team-hub-skip" href="#team-workspaces">Skip to workspaces</a>
<main class="team-hub-page" id="team-workspaces">
    <header class="team-hub-header">
        <a class="team-hub-brand" href="/" aria-label="ULLMS home"><span class="team-hub-brand-mark">U</span><span>ULLMS<small>TEAM PORTAL</small></span></a>
        <div class="team-hub-header-actions">
            <a class="team-hub-home" href="/">Back to student site <span aria-hidden="true">↗</span></a>
            <a class="team-hub-home" href="${adminWorkspace.href}">${adminWorkspace.title} workspace</a>
            <a class="team-hub-home" href="/team/chat">Team Chat</a>
        </div>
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
        <div class="team-hub-section-heading"><div><p>YOUR TEAM STRUCTURE</p><h2 id="team-hub-directory-title">Choose your workspace</h2></div><span>07 workspaces</span></div>
        ${groupsHtml}
    </section>
    <footer class="team-hub-footer"><span>ULLMS <span aria-hidden="true">·</span> Team portal</span><span>Here to make learning better, together.</span></footer>
</main></body></html>`);
}
