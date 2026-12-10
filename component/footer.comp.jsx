export default function Footer() {
    const shortName = String(process.env.APP_SHORT_NAME || 'ULLMS').trim() || 'ULLMS';
    const safeName = shortName.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
    return `
        <footer class="site-footer">
            <small>© ${new Date().getFullYear()} ${safeName}. <span>All rights reserved.</span></small>
            <small class="footer-built-by">Built by a UoVT student, for fellow students. <span lang="si">UoVT සිසුවෙකු විසින්, සෙසු සිසුන් වෙනුවෙන්.</span></small>
            <nav class="footer-links" aria-label="Footer navigation">
                <a href="/privacy">Privacy</a>
                <a href="/terms">Terms</a>
                <a href="/contact">Contact</a>
                <a href="/status">Status</a>
                <a href="/team">Team</a>
            </nav>
        </footer>
    `;
}
