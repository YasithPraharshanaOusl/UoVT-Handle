export default function Navbar() {
    const shortName = String(process.env.APP_SHORT_NAME || 'ULLMS').trim() || 'ULLMS';
    const escape = value => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
    const safeName = escape(shortName);
    const safeMark = escape(Array.from(shortName)[0]);
    const icon = path => '<svg class="public-nav-icon" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + path + '</svg>';
    const icons = {
        home: icon('<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/>'),
        about: icon('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>'),
        services: icon('<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>'),
        contact: icon('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 7 9-7"/>'),
        account: icon('<circle cx="12" cy="8" r="3.5"/><path d="M4.5 21v-2a6 6 0 0 1 6-6h3a6 6 0 0 1 6 6v2Z"/>')
    };
    return `
        <nav class="navbar" data-public-nav aria-label="Main navigation">
            <div class="nav-container">
                <a href="/" class="logo public-brand"><span class="public-brand-mark" aria-hidden="true">${safeMark}</span><span>${safeName}</span></a>
                <button class="menu-toggle" id="mobileMenu" type="button" aria-label="Toggle navigation" aria-controls="navLinks" aria-expanded="false">
                    Menu <span class="public-menu-icon" aria-hidden="true"><i></i><i></i><i></i></span>
                </button>
                <ul class="nav-links" id="navLinks">
                    <li><a href="/">${icons.home}<span class="public-nav-label">Home</span></a></li>
                    <li><a href="/about">${icons.about}<span class="public-nav-label">About</span></a></li>
                    <li><a href="/services">${icons.services}<span class="public-nav-label">Services</span></a></li>
                    <li><a href="/contact">${icons.contact}<span class="public-nav-label">Contact</span></a></li>
                    <li><a href="/account" class="public-account-link">${icons.account}<span class="public-nav-label">My account</span> <span class="public-account-arrow" aria-hidden="true">→</span></a></li>
                </ul>
            </div>
            <dialog class="public-mobile-sheet" id="publicMobileSheet" aria-labelledby="publicMobileSheetTitle">
                <div class="public-sheet-header">
                    <div class="public-sheet-grip" id="publicSheetGrip" aria-hidden="true"><span></span></div>
                    <div class="public-sheet-title-row">
                        <h2 id="publicMobileSheetTitle">Menu</h2>
                        <button class="public-sheet-close" id="publicSheetClose" type="button" aria-label="Close menu"><span aria-hidden="true">×</span></button>
                    </div>
                </div>
            </dialog>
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
                function updatePortalMarker() {
                    if (!document.querySelector(".portal-sidebar")) return;
                    var marker = links.querySelector(".public-account-arrow");
                    if (marker) { marker.textContent = ""; marker.classList.add("is-portal-marker"); }
                }
                if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", updatePortalMarker, { once: true });
                else updatePortalMarker();
                var sheet = document.getElementById("publicMobileSheet");
                var closeButton = document.getElementById("publicSheetClose");
                var grip = document.getElementById("publicSheetGrip");
                var originalParent = links.parentNode;
                var originalNext = links.nextSibling;
                var sheetActive = false;
                var openState = false;
                var dragStart = null;
                var root = document.documentElement;
                if (sheet && typeof sheet.showModal === "function" && closeButton) {
                    button.setAttribute("aria-haspopup", "dialog");
                    button.setAttribute("aria-controls", "publicMobileSheet");
                }
                function restoreLinks() {
                    if (links.parentNode !== originalParent) originalParent.insertBefore(links, originalNext);
                }
                function close(returnFocus) {
                    if (!openState && !sheetActive) return;
                    openState = false;
                    button.setAttribute("aria-expanded", "false");
                    links.classList.remove("active");
                    if (sheetActive) {
                        sheetActive = false;
                        dragStart = null;
                        sheet.style.removeProperty("--public-sheet-drag");
                        if (sheet.open) sheet.close();
                        restoreLinks();
                        root.removeAttribute("data-public-menu-open");
                    }
                    if (returnFocus && mobile.matches) button.focus();
                }
                function open() {
                    if (!mobile.matches || openState) return;
                    openState = true;
                    button.setAttribute("aria-expanded", "true");
                    links.classList.toggle("active", true);
                    // Move, never duplicate, the shared links. Native modal dialogs provide the focus
                    // boundary, inert background and top-layer stacking above floating tools.
                    if (sheet && typeof sheet.showModal === "function" && closeButton) {
                        sheet.appendChild(links);
                        try {
                            sheet.showModal();
                            sheetActive = true;
                            root.setAttribute("data-public-menu-open", "");
                            closeButton.focus();
                        } catch (error) {
                            restoreLinks(); // Older or constrained browsers keep the original dropdown.
                            button.removeAttribute("aria-haspopup");
                            button.setAttribute("aria-controls", "navLinks");
                        }
                    }
                }
                destinations.forEach(function (link) {
                    var href = link.getAttribute("href");
                    if (href === path) link.setAttribute("aria-current", "page");
                    else if (href !== "/" && path.indexOf(href + "/") === 0) link.setAttribute("aria-current", "location");
                    link.addEventListener("click", function () { close(false); });
                });
                button.addEventListener("click", function () {
                    if (openState) close(true);
                    else open();
                });
                if (sheet && closeButton) {
                    closeButton.addEventListener("click", function () { close(true); });
                    sheet.addEventListener("cancel", function (event) {
                        event.preventDefault();
                        close(true);
                    });
                    sheet.addEventListener("close", function () {
                        if (sheetActive && !sheet.open) close(true);
                    });
                    // A click on the scrim is retargeted to the dialog. Only close for a point
                    // outside the sheet itself, not for clicks on its padding or grip.
                    sheet.addEventListener("click", function (event) {
                        if (!sheetActive || event.target !== sheet) return;
                        var r = sheet.getBoundingClientRect();
                        if (event.clientX < r.left || event.clientX > r.right ||
                            event.clientY < r.top || event.clientY > r.bottom) close(true);
                    });
                }
                if (sheet && grip) {
                    grip.addEventListener("pointerdown", function (event) {
                        if (!sheetActive || event.button !== 0 || event.isPrimary === false) return;
                        dragStart = { id: event.pointerId, y: event.clientY };
                        if (grip.setPointerCapture) grip.setPointerCapture(event.pointerId);
                    });
                    grip.addEventListener("pointermove", function (event) {
                        if (!dragStart || dragStart.id !== event.pointerId) return;
                        sheet.style.setProperty("--public-sheet-drag", Math.max(0, event.clientY - dragStart.y) + "px");
                    });
                    function finishDrag(event) {
                        if (!dragStart || dragStart.id !== event.pointerId) return;
                        var dismiss = event.type === "pointerup" && event.clientY - dragStart.y >= 64;
                        dragStart = null;
                        sheet.style.removeProperty("--public-sheet-drag");
                        if (dismiss) close(true);
                    }
                    grip.addEventListener("pointerup", finishDrag);
                    grip.addEventListener("pointercancel", finishDrag);
                    grip.addEventListener("lostpointercapture", finishDrag);
                }
                document.addEventListener("keydown", function (event) {
                    if (event.key === "Escape" && openState) {
                        event.preventDefault();
                        close(true);
                    }
                });
                document.addEventListener("click", function (event) {
                    if (!sheetActive && !nav.contains(event.target)) close(false);
                });
                nav.addEventListener("focusout", function (event) {
                    if (!sheetActive && event.relatedTarget && !nav.contains(event.relatedTarget)) close(false);
                });
                function resetMenu() {
                    if (!openState) return;
                    var focused = document.activeElement;
                    close(false);
                    if (mobile.matches) button.focus();
                    else if (focused && (focused === closeButton || focused === button)) destinations[0].focus();
                }
                if (mobile.addEventListener) mobile.addEventListener("change", resetMenu);
                else if (mobile.addListener) mobile.addListener(resetMenu);
                window.addEventListener("pageshow", function () { close(false); });
                nav.setAttribute("data-menu-ready", "");
            })();
        </script>
    `;
}
