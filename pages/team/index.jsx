// /team — the front door: choose Admin, Developer or Support.
// To add a card, add a line to WORKSPACES.
const WORKSPACES = [
    ['/team/admin/login', 'Admin', 'Students, resources, universities, site pages and settings.'],
    ['/team/develop/login', 'Developer', 'System health, database, security, audit and the SQL console.'],
    ['/team/support/login', 'Support', 'Chat inbox, bot answers and saved replies.']
];

export default async function (req, res) {
    res.send(`<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta name="robots" content="noindex, nofollow"><title>Team workspace</title>
<link href="/css/global.css" rel="stylesheet"><link href="/css/admin.css" rel="stylesheet"><link href="/css/admin-polish.css" rel="stylesheet"><link href="/css/team.css" rel="stylesheet"></head>
<body><main class="admin-container team-container"><p class="admin-eyebrow">Team workspace</p><h1>Choose your workspace</h1>
<div class="team-hub">${WORKSPACES.map(([href, title, text]) => `<a class="team-card team-hub-card" href="${href}"><h2>${title}</h2><p>${text}</p></a>`).join('')}</div>
<p><a href="/">← Back to the site</a></p></main></body></html>`);
}
