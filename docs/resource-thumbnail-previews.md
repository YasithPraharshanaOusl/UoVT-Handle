# Automatic resource covers

The library and administrator previews share `pages/js/library-card.js`. Existing custom subject picture URLs or built-in sample images take priority. When no custom cover is set, the card tries up to three unique provider thumbnails from its original list of links (not the currently filtered subset). The first available thumbnail is used. A failed custom URL falls back to automatic detection or the familiar default.

- YouTube watch, short, embed, live and youtu.be URLs use their video ID.
- Playlist-only URLs request public Open Graph image metadata or the public playlist feed through `/api/resource-thumbnail?playlist=ID`; this can fail if YouTube blocks access or omits a public image. Results are cached for an hour; failures for one minute. The resolver accepts only validated IDs, uses one fixed upstream host without redirects, limits time, response size, concurrency and cache entries, and returns only an allowed image URL.
- Google Drive file and Google Docs/Slides/Sheets links use the provider's best-effort thumbnail endpoint; sharing restrictions still apply. Drive folders or provider links without a thumbnail retain the default; no folder contents are scanned.
- Video-only subjects retain compact 96 × 54 previews and a category icon fallback; document and custom covers retain the existing 16:9 layout. Images are lazy-loaded and referrer-free.
- No binary file or generated URL is persisted. The existing optional subject image URL field remains the manual override. No database migration or storage bucket is required. The optional server-only `YOUTUBE_DATA_API_KEY` enables the official YouTube Data API v3 playlist metadata lookup first; without it, public metadata and feeds are best effort. If public endpoints are blocked by YouTube, set a dedicated API-restricted key in the host environment and redeploy. Do not publish keys or reuse an unrelated API key.
- Admin single-link and bulk student previews use the shared renderer; the resource edit drawer previews the pasted address and custom cover.
- Action buttons have consistent outline icons, accessible names, hover/focus labels, vote counts and pressed states.

Provider thumbnails are best-effort remote images, not a guarantee that a file or playlist is accessible or that its link works.
