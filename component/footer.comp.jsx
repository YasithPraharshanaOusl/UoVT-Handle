export default function Footer() {
    const shortName = String(process.env.APP_SHORT_NAME || 'Student Learning Space').trim() || 'Student Learning Space';
    const safeName = shortName.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
    return `
        <footer class="site-footer">
            <small>© ${new Date().getFullYear()} ${safeName}. <span>All rights reserved.</span></small>
            <nav class="footer-links" aria-label="Footer navigation">
                <a href="https://uovt.ac.lk">UoVT</a>
                <a href="/privacy">Privacy</a>
                <a href="/terms">Terms</a>
                <a href="/contact">Contact</a>
            </nav>
        </footer>
    `;
}
