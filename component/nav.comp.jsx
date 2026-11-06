export default function Navbar() {
    const shortName = String(process.env.APP_SHORT_NAME || 'Student Learning Space').trim() || 'Student Learning Space';
    const safeName = shortName.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
    return `
        <nav class="navbar">
            <div class="nav-container">
                <a href="/" class="logo">${safeName}</a>
                <ul class="nav-links" id="navLinks">
                    <li><a href="/">Home</a></li>
                    <li><a href="/about">About</a></li>
                    <li><a href="/services">Services</a></li>
                    <li><a href="/contact">Contact</a></li>
                    <li><a href="/account">My account</a></li>
                </ul>
                <button class="menu-toggle" id="mobileMenu" type="button" aria-label="Toggle navigation" aria-controls="navLinks" aria-expanded="false">
                    <span></span>
                    <span></span>
                    <span></span>
                </button>
            </div>
        </nav>

        <script>
            // Mobile menu toggle script
            document.addEventListener("DOMContentLoaded", () => {
                const mobileMenu = document.getElementById("mobileMenu");
                const navLinks = document.getElementById("navLinks");

                if(mobileMenu) {
                    mobileMenu.addEventListener("click", () => {
                        const isExpanded = mobileMenu.getAttribute("aria-expanded") === "true";
                        mobileMenu.setAttribute("aria-expanded", String(!isExpanded));
                        navLinks.classList.toggle("active", !isExpanded);
                    });
                }
            });
        </script>
    `;
}