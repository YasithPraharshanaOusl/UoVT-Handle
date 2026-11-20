import { pageTitle } from '../lib/ui-config.js';
import { applyPublicCache } from '../lib/public-cache.js';
export default function(req, res) {
    applyPublicCache(req, res);
    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="description" content="Usage guidelines for this independent UoVT student-created learning-resource website.">
    <title>${pageTitle('Terms of use')}</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/content.css" rel="stylesheet">
    <link href="/css/banners.css" rel="stylesheet">
</head>
<body>
    <nav.comp></nav.comp>
    <main class="info-page">
        <section class="info-hero info-hero-compact">
            <p class="info-eyebrow">USING THIS WEBSITE</p>
            <h1>Simple guidelines for the student hub.</h1>
            <p>Please use this independent student resource project responsibly and check important information with official sources.</p>
        </section>

        <div class="info-content legal-content">
            <p class="info-last-updated">Last updated: 29 October 2026</p>
            <section class="legal-section">
                <h2>What this project is</h2>
                <p>This website was created by a UoVT student for the benefit of fellow students. It is an independent, student-maintained learning-resource hub—not an official website, service, or communication channel of the University of Vocational Technology (UoVT).</p>
            </section>
            <section class="legal-section">
                <h2>Accounts and passwords</h2>
                <p>Keep your account credentials private and use a unique password. You are responsible for activity carried out through your account. Do not try to access another person's account or interfere with the website.</p>
                <p>When creating an account, provide accurate student profile information, accept these Terms and Conditions, and confirm that you have read the <a href="/privacy">Privacy Notice</a>. Your acceptance date and the Terms version are recorded with your account.</p>
            </section>
            <section class="legal-section">
                <h2>Educational resources and ownership</h2>
                <p>The hub organises links to learning materials for convenience. Linked material may be hosted by third parties. Its authors and rights holders retain their rights; a link on this website does not transfer ownership or mean this project has permission to redistribute the material.</p>
                <p>Administrators may mark a resource as public to make it visible to all registered student accounts, including accounts from other universities. Public visibility does not make the student's private profile information public, and the learning portal still requires an account.</p>
                <p>Use resources for lawful study, respect the terms of the website hosting each resource, and do not upload, share or redistribute material unless you have the right to do so.</p>
            </section>
            <section class="legal-section">
                <h2>External links and accuracy</h2>
                <p>External websites are managed by others and may change or become unavailable. The student maintainer cannot guarantee that every link is current, complete, safe or endorsed by UoVT. Check important academic details and deadlines through official university sources.</p>
            </section>
            <section class="legal-section">
                <h2>Respectful and lawful use</h2>
                <p>Do not use the website to harass others, distribute unlawful material, attempt unauthorised access, disrupt the service, or misuse shared resources. Report broken or inappropriate links through the <a href="/contact">project contact page</a>.</p>
            </section>
            <section class="legal-section">
                <h2>Availability and changes</h2>
                <p>This is a student-maintained project provided for general educational convenience. Features, resource links or availability may change as the project develops. The website does not replace official university guidance, course materials or advice from lecturers.</p>
            </section>
            <aside class="legal-note">
                <strong>Student project notice</strong>
                <p>These guidelines describe intended use of this independent project. They are not an official UoVT policy, university endorsement, or legal advice.</p>
            </aside>
        </div>
    </main>
    <footer.comp></footer.comp>
</body>
</html>`);
}
