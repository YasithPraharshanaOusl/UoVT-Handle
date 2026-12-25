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
                    <small class="footer-built-by">Built by a UoVT student, for fellow students. <span lang="si">UoVT සිසුවෙකු විසින්, සෙසු සිසුන් වෙනුවෙන්.</span></small>
                </div>
                <nav class="footer-links" aria-label="Footer navigation">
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
            <div class="public-footer-bottom"><small>© ${new Date().getFullYear()} ${safeName}. <span>All rights reserved.</span></small></div>
        </footer>
    `;
}
