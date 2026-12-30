export default function Footer() {
    const shortName = String(process.env.APP_SHORT_NAME || 'ULLMS').trim() || 'ULLMS';
    const escape = value => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
    const safeName = escape(shortName);
    const safeMark = escape(Array.from(shortName)[0]);
    return `
        <footer class="site-footer" data-public-footer>
            <div class="public-footer-main">
                <div class="public-footer-brand">
                    <a href="/" class="public-brand"><span class="public-brand-mark" aria-hidden="true">${safeMark}</span><span>${safeName}</span></a>
                    <p class="public-footer-full-name" lang="en" data-no-translate>University Learning Links Management Space</p>
                    <small class="footer-built-by">Built by a university student, for university students.</small>
                </div>
                <nav class="footer-links" aria-label="Footer navigation">
                    <div class="public-footer-group">
                        <strong>Explore</strong>
                        <div><a href="/">Home</a><a href="/about">About</a><a href="/services">Services</a><a href="/about#platform-comparison">Platform comparison</a><a href="/account">My account</a></div>
                    </div>
                    <div class="public-footer-group">
                        <strong>Support</strong>
                        <div><a href="/contact">Contact</a><a href="/status">Status</a></div>
                    </div>
                    <div class="public-footer-group">
                        <strong>Information</strong>
                        <div><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/team">Team</a></div>
                    </div>
                </nav>
            </div>
            <div class="public-footer-bottom">
                <div class="public-footer-legal">
                    <small>© ${new Date().getFullYear()} ${safeName}. <span>All rights reserved.</span></small>
                    <small class="public-footer-developer">Developed by YP Creation Studio</small>
                </div>
                <a class="public-footer-top" href="#top"><span aria-hidden="true">↑</span> Back to top</a>
            </div>
        </footer>
    `;
}
