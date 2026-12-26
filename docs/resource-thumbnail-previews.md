# Automatic resource covers

In Admin → Resource links, open **Cover management**. The panel loads counts only; scanning starts only after an administrator clicks Generate covers. New resources start as missing. Existing resources can be processed using the same button.

- Generate missing covers processes pending rows; Retry failed covers retries unsuccessful provider checks; Refresh automatic covers rechecks generated rows. Manual covers and admin-only resources are excluded. Unsupported links can be retried using the new preview/fallback logic.
- Requests process at most two rows, sequentially, with a shared database lease so multiple administrators cannot run concurrent batches. Pause or Cancel stops after the current request. Closing the tab stops future batches; completed rows remain saved. Resume uses the same tab's session progress, or choose Generate missing covers again.
- Only provider image URLs, status and checked time are stored in PostgreSQL/MySQL. No uploaded image, binary PDF, file contents or thumbnail cache is stored. A manual cover or sample image always takes precedence. Changing a resource link invalidates its generated cover.
- YouTube video IDs resolve to provider thumbnails; playlists use the existing bounded playlist resolver. A server-only, API-restricted `YOUTUBE_DATA_API_KEY` enables the official playlist lookup. Without it, public metadata/feed lookup is best effort; restricted or blocked playlists may fail. Never commit a key.
- Google Drive files and Google Docs/Slides/Sheets use provider thumbnails when publicly accessible. Folder pages may expose public Open Graph previews; folder contents are not scanned. Provider images are probed with bounded requests, restricted to approved HTTPS image hosts.
- Student cards only display saved URLs, default icons or custom covers. They never request thumbnail discovery or run scanning. Remote images are lazy-loaded and referrer-free; unavailable images fall back to the existing default. Existing compact lecture-video and document layouts are retained.
- Database schema v43 adds three nullable fields to portal_resources. Existing data remains unchanged. The public thumbnail discovery API is removed.

Provider covers are best effort and do not guarantee access to the original resource.

## Public link previews and fallback covers

The scan now prefers original provider thumbnails, then public Open Graph/Twitter image metadata on supported Drive folder and Telegram pages. Public/shared folder pages are read only; no children, private file contents, credentials or OAuth tokens are accessed. Other HTTPS websites receive a neutral website cover rather than unrestricted server-side crawling (SSRF protection). Remote image probes are limited to approved provider/CDN hosts. Metadata response size, redirect policy and request time are bounded.

If no verified provider image is available, the scanner stores a path to a static Drive folder, Drive document, YouTube, Telegram or generic web SVG in the repository, marked **Fallback** (not Generated). No new storage or database fields are required. Google Drive API image links may expire; the browser displays a local platform fallback on image failure without scanning. Real covers are preferred over fallback covers in each subject, and a failed retry never replaces a saved remote cover.

Choose **Retry unsupported / fallback covers** to process previously unsupported rows or try for better images. **Retry failed covers** handles failed rows. The admin panel lists up to 100 affected resources by title, provider and status; it does not expose credentials or claim a specific upstream error without evidence.
