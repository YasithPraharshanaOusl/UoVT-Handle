export default function HomeHero() {
    return `
        <section class="home-landing" id="home" aria-labelledby="homeTitle">
            <div class="home-shell home-hero-grid">
                <div class="home-hero-copy">
                    <p class="home-eyebrow"><span class="home-eyebrow-mark" aria-hidden="true"></span> YOUR UNIVERSITY LEARNING SPACE</p>
                    <h1 id="homeTitle">Make every learning moment <span>count.</span></h1>
                    <p class="home-hero-description">
                        Your study links, useful resources and academic essentials—thoughtfully brought together in one simple space, so you can focus on what matters: learning.
                    </p>

                    <div class="home-hero-actions">
                        <a class="home-button home-button-primary" href="/account">
                            Explore your space <span aria-hidden="true">↗</span>
                        </a>
                        <a class="home-button home-button-secondary" href="/account/signup">Create a free account</a>
                    </div>

                    <p class="home-signin-note">Already have an account? <a href="/account/login">Log in</a></p>

                    <div class="home-trust-note">
                        <span class="home-trust-icon" aria-hidden="true">✓</span>
                        <span>Made for students. Built for better learning.</span>
                    </div>
                </div>

                <div class="home-hero-visual" aria-label="A preview of an organised university study space">
                    <div class="home-visual-orbit home-visual-orbit-one" aria-hidden="true"></div>
                    <div class="home-visual-orbit home-visual-orbit-two" aria-hidden="true"></div>
                    <div class="home-visual-glow" aria-hidden="true"></div>

                    <article class="home-preview-card">
                        <div class="home-preview-topline">
                            <span class="home-preview-status"><i aria-hidden="true"></i> YOUR STUDY SPACE</span>
                            <span class="home-preview-menu" aria-hidden="true">•••</span>
                        </div>

                        <div class="home-preview-heading">
                            <div>
                                <p class="home-preview-overline">A LITTLE MORE ORGANIZED</p>
                                <h2>Your study<br>library<span>.</span></h2>
                            </div>
                            <div class="home-preview-symbol" aria-hidden="true">
                                <svg viewBox="0 0 64 64" fill="none">
                                    <path d="M12 17.5c0-2.5 2-4.5 4.5-4.5H49v36H16.5c-2.5 0-4.5 2-4.5 4.5v-36Z" stroke="currentColor" stroke-width="2.4"/>
                                    <path d="M12 18h32M20 25h19M20 32h15M12 53.5c0-2.5 2-4.5 4.5-4.5H49" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
                                    <path d="M45 13v36h4V13h-4Z" stroke="currentColor" stroke-width="2.4"/>
                                </svg>
                            </div>
                        </div>

                        <div class="home-preview-list">
                            <div class="home-preview-row">
                                <span class="home-preview-row-icon home-icon-violet" aria-hidden="true">▤</span>
                                <span><strong>Lecture resources</strong><small>Keep key ideas close</small></span>
                                <span class="home-preview-arrow" aria-hidden="true">↗</span>
                            </div>
                            <div class="home-preview-row">
                                <span class="home-preview-row-icon home-icon-gold" aria-hidden="true">⌕</span>
                                <span><strong>Study materials</strong><small>Find what helps you grow</small></span>
                                <span class="home-preview-arrow" aria-hidden="true">↗</span>
                            </div>
                            <div class="home-preview-row">
                                <span class="home-preview-row-icon home-icon-mint" aria-hidden="true">⌁</span>
                                <span><strong>Useful links</strong><small>Your essentials, together</small></span>
                                <span class="home-preview-arrow" aria-hidden="true">↗</span>
                            </div>
                        </div>

                        <div class="home-preview-footer">
                            <span><i aria-hidden="true"></i> YOUR LEARNING, IN FLOW</span>
                            <span class="home-preview-sparkle" aria-hidden="true">✦</span>
                        </div>
                    </article>

                    <div class="home-floating-note home-note-top">
                        <span class="home-note-symbol" aria-hidden="true">✦</span>
                        <span><strong>Stay in sync</strong><small>Everything in one place</small></span>
                    </div>
                    <div class="home-floating-note home-note-bottom">
                        <span class="home-note-symbol home-note-check" aria-hidden="true">✓</span>
                        <span><strong>Less searching</strong><small>More time for learning</small></span>
                    </div>
                    <p class="home-visual-caption"><span aria-hidden="true"></span> A calmer way to stay on track</p>
                </div>
            </div>
            <div class="home-hero-bottom-fade" aria-hidden="true"></div>
        </section>
    `;
}
