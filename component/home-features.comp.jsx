export default function HomeFeatures() {
    return `
        <section class="home-features" aria-labelledby="featuresTitle">
            <p class="home-eyebrow">BUILT FOR YOUR STUDY ROUTINE</p>
            <h2 id="featuresTitle">Everything you need to stay on track</h2>
            <div class="feature-grid">
                <article class="feature-card">
                    <span class="feature-icon" aria-hidden="true">▶</span>
                    <h3>Learn at your pace</h3>
                    <p>Open lecture playlists and revisit topics whenever you need a refresher.</p>
                </article>
                <article class="feature-card">
                    <span class="feature-icon" aria-hidden="true">▤</span>
                    <h3>Prepare with past papers</h3>
                    <p>Find practice material arranged by course category and semester.</p>
                </article>
                <article class="feature-card">
                    <span class="feature-icon" aria-hidden="true">▧</span>
                    <h3>Keep resources organised</h3>
                    <p>Browse lecture notes, slides and short notes without hunting through chats.</p>
                </article>
            </div>
        </section>
    `;
}
