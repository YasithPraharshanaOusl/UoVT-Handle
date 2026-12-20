export default function HomeFeatures() {
    return `
        <div class="home-lower-content">
            <section class="home-intro-section" id="about" aria-labelledby="homeIntroTitle">
                <div class="home-shell home-intro-grid">
                    <div>
                        <p class="home-section-eyebrow">001 / A CONNECTED WAY</p>
                        <h2 id="homeIntroTitle">Learning that moves <span>with you.</span></h2>
                    </div>
                    <div class="home-intro-copy">
                        <p>
                            University life is busy. ULLMS brings helpful study links and academic resources into one clear place, making it easier to find what you need and return to what you were learning.
                        </p>
                        <a class="home-text-link" href="/account/public">Browse public resources <span aria-hidden="true">↗</span></a>
                    </div>
                </div>
            </section>

            <section class="home-features-section" id="features" aria-labelledby="homeFeaturesTitle">
                <div class="home-shell">
                    <div class="home-section-heading">
                        <div>
                            <p class="home-section-eyebrow">002 / WHAT YOU CAN DO</p>
                            <h2 id="homeFeaturesTitle">Your learning essentials,<br><span>within easy reach.</span></h2>
                        </div>
                        <p>One connected experience for the things that support your academic journey.</p>
                    </div>

                    <div class="home-feature-grid">
                        <article class="home-feature-card">
                            <div class="home-feature-icon home-feature-icon-violet" aria-hidden="true">
                                <svg viewBox="0 0 24 24" fill="none"><path d="M5 4.75h14a1 1 0 0 1 1 1v12.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5.75a1 1 0 0 1 1-1Z" stroke="currentColor" stroke-width="1.7"/><path d="m10 8 5 4-5 4V8Z" fill="currentColor"/></svg>
                            </div>
                            <p class="home-feature-number">01 / ORGANIZE</p>
                            <h3>Find your resources</h3>
                            <p>Bring useful university study links, notes and academic materials together, ready when you need them.</p>
                            <a href="/account" aria-label="Explore your learning resources">Explore resources <span aria-hidden="true">↗</span></a>
                        </article>

                        <article class="home-feature-card">
                            <div class="home-feature-icon home-feature-icon-gold" aria-hidden="true">
                                <svg viewBox="0 0 24 24" fill="none"><circle cx="10.5" cy="10.5" r="6.5" stroke="currentColor" stroke-width="1.7"/><path d="m15.5 15.5 5 5M8 10.5h5M10.5 8v5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>
                            </div>
                            <p class="home-feature-number">02 / DISCOVER</p>
                            <h3>Explore what is useful</h3>
                            <p>Spend less time navigating scattered pages and more time discovering what supports your studies.</p>
                            <a href="/account/public" aria-label="Explore public learning resources">Discover resources <span aria-hidden="true">↗</span></a>
                        </article>

                        <article class="home-feature-card">
                            <div class="home-feature-icon home-feature-icon-mint" aria-hidden="true">
                                <svg viewBox="0 0 24 24" fill="none"><path d="M12 3.5 19 7v5.2c0 4.1-2.8 7-7 8.3-4.2-1.3-7-4.2-7-8.3V7l7-3.5Z" stroke="currentColor" stroke-width="1.7"/><path d="m8.5 12 2.2 2.2 4.8-4.8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
                            </div>
                            <p class="home-feature-number">03 / CONNECT</p>
                            <h3>Stay connected</h3>
                            <p>Keep a central starting point for your university learning links and everyday study routine.</p>
                            <a href="/contact" aria-label="Get help with ULLMS">Get support <span aria-hidden="true">↗</span></a>
                        </article>
                    </div>
                </div>
            </section>

            <section class="home-start-section" aria-labelledby="homeStartTitle">
                <div class="home-shell">
                    <div class="home-start-card">
                        <div class="home-start-decoration" aria-hidden="true"></div>
                        <div class="home-start-copy">
                            <p class="home-section-eyebrow">003 / YOUR LEARNING PATH</p>
                            <h2 id="homeStartTitle">A better study flow<br><span>starts here.</span></h2>
                            <p>Open your learning space, find useful resources faster, and spend your time on learning.</p>
                        </div>
                        <div class="home-start-actions">
                            <a class="home-button home-button-primary" href="/account">Go to your account <span aria-hidden="true">↗</span></a>
                            <p>New here? <a href="/account/signup">Create your free account</a></p>
                        </div>
                    </div>
                </div>
            </section>
        </div>
    `;
}
