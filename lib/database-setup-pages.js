// The two "setup needed" pages shown when the database connection string or its certificate is missing (503). Moved out of
// pages/account.jsx unchanged (the functions only got `export`).
import { pageTitle } from './ui-config.js';

export function isDatabaseCertificateError(error) {
    return ['SELF_SIGNED_CERT_IN_CHAIN', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'DEPTH_ZERO_SELF_SIGNED_CERT']
        .includes(error.code);
}

export function renderDatabaseSetupMessage(res) {
    return res.status(503).send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${pageTitle('Setup needed')}</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/account.css" rel="stylesheet">
</head>
<body>
    <main class="setup-message">
        <p class="account-eyebrow">ONE-TIME WEBSITE SETUP</p>
        <h1>Student accounts are not connected yet.</h1>
        <p>The website admin needs to add the database connection string before students can sign up or log in.</p>
        <ol>
            <li>Open your PostgreSQL database's <strong>connection settings</strong> and copy the connection string.</li>
            <li>Add it as <code>DATABASE_URL</code> in the local <code>.env.local</code> file or the deployment's environment variables.</li>
            <li>Run the SQL files in <code>database/install</code> (the folder for your kind of database) in its SQL editor (or run <code>npm run setup:db</code> on your computer), then restart or redeploy the website.</li>
        </ol>
        <p class="setup-note">Keep the connection string private. Never paste it into a public chat, website form, or browser code.</p>
        <a class="setup-home-link" href="/">Go back to the home page</a>
    </main>
</body>
</html>`);
}

export function renderDatabaseCertificateMessage(res) {
    return res.status(503).send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${pageTitle('Database certificate setup')}</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/account.css" rel="stylesheet">
</head>
<body>
    <main class="setup-message">
        <p class="account-eyebrow">DATABASE CONNECTION CHECK</p>
        <h1>The database connection certificate needs setting up.</h1>
        <p>The website has a database connection string, but Node.js cannot verify the certificate the database presented. The connection is kept secure; certificate verification has not been disabled.</p>
        <ol>
            <li>In your database provider's dashboard, open <strong>SSL settings</strong> and download the database CA certificate.</li>
            <li>Add the certificate's PEM text, base64 text, or private file path as <code>DB_CA_CERT</code> in <code>.env.local</code>, then restart the website.</li>
        </ol>
        <p class="setup-note">For deployment, set <code>DB_CA_CERT</code> to the certificate's PEM or base64 text in the host's private environment variables. Do not turn off certificate verification.</p>
        <a class="setup-home-link" href="/">Go back to the home page</a>
    </main>
</body>
</html>`);
}
