export default function Navbar() {
    const shortName = String(process.env.APP_SHORT_NAME || 'ULLMS').trim() || 'ULLMS';
    const escape = value => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
    const safeName = escape(shortName);
    const safeMark = escape(Array.from(shortName)[0]);
    return `
        <nav class="navbar" data-public-nav aria-label="Main navigation">
            <div class="nav-container">
                <a href="/" class="logo public-brand"><span class="public-brand-mark" aria-hidden="true">${safeMark}</span><span>${safeName}</span></a>
                <button class="menu-toggle" id="mobileMenu" type="button" aria-label="Toggle navigation" aria-controls="navLinks" aria-expanded="false">
                    Menu <span class="public-menu-icon" aria-hidden="true"><i></i><i></i><i></i></span>
                </button>
                <ul class="nav-links" id="navLinks">
                    <li><a href="/">Home</a></li>
                    <li><a href="/about">About</a></li>
                    <li><a href="/services">Services</a></li>
                    <li><a href="/contact">Contact</a></li>
                    <li><a href="/account" class="public-account-link">My account <span class="public-account-arrow" aria-hidden="true">→</span></a></li>
                </ul>
            </div>
        </nav>
        <script>
            (function () {
                var button = document.getElementById("mobileMenu");
                var links = document.getElementById("navLinks");
                if (!button || !links) return;
                var nav = button.closest("[data-public-nav]");
                if (!nav) return;
                var mobile = window.matchMedia("(max-width: 900px)");
                var path = window.location.pathname || "/";
                while (path.length > 1 && path.charAt(path.length - 1) === "/") path = path.slice(0, -1);
                var destinations = links.querySelectorAll("a[href]");
                function close(returnFocus) {
                    button.setAttribute("aria-expanded", "false");
                    links.classList.remove("active");
                    if (returnFocus && mobile.matches) button.focus();
                }
                destinations.forEach(function (link) {
                    var href = link.getAttribute("href");
                    if (href === path) link.setAttribute("aria-current", "page");
                    else if (href !== "/" && path.indexOf(href + "/") === 0) link.setAttribute("aria-current", "location");
                    link.addEventListener("click", function () { close(false); });
                });
                button.addEventListener("click", function () {
                    var open = button.getAttribute("aria-expanded") !== "true";
                    button.setAttribute("aria-expanded", String(open));
                    links.classList.toggle("active", open);
                });
                document.addEventListener("keydown", function (event) {
                    if (event.key === "Escape" && button.getAttribute("aria-expanded") === "true") {
                        event.preventDefault();
                        close(true);
                    }
                });
                document.addEventListener("click", function (event) {
                    if (!nav.contains(event.target)) close(false);
                });
                nav.addEventListener("focusout", function (event) {
                    if (event.relatedTarget && !nav.contains(event.relatedTarget)) close(false);
                });
                function resetMenu() { close(mobile.matches && links.contains(document.activeElement)); }
                if (mobile.addEventListener) mobile.addEventListener("change", resetMenu);
                else if (mobile.addListener) mobile.addListener(resetMenu);
                window.addEventListener("pageshow", function () { close(false); });
                nav.setAttribute("data-menu-ready", "");
            })();
        </script>
    `;
}
