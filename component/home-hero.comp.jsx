export default function HomeHero() {
    return `
        <section class="home-hero">
            <div class="home-hero-content">
                <p class="home-eyebrow">A STUDENT-FRIENDLY LEARNING SPACE</p>
                <h1>Make every semester easier.</h1>
                <p>Find lecture videos, past papers and notes for your UoVT studies, all in one organised place.</p>
                <div class="home-actions">
                    <a class="home-button primary" href="/account">Explore learning resources</a>
                    <a class="home-button secondary" href="/account/signup">Create a free account</a>
                </div>
                <p class="home-note">Already have an account? <a href="/account/login">Log in</a></p>
            </div>
            <div class="home-visual" aria-hidden="true">
                <div class="study-card">
                    <span class="study-card-icon">▤</span>
                    <strong>Your study library</strong>
                    <span>Resources by subject &amp; semester</span>
                    <div class="study-card-row"><span>Lecture videos</span><span>↗</span></div>
                    <div class="study-card-row"><span>Past papers</span><span>↗</span></div>
                    <div class="study-card-row"><span>Notes &amp; slides</span><span>↗</span></div>
                </div>
            </div>
        </section>
    `;
}
