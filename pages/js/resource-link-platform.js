// Shared pure classification; unknown HTTPS short links keep an explicit valid choice.
const types = new Set(['yt', 'drive', 'telegram', 'whatsapp', 'default']);
export function detectResourcePlatform(value) {
    if (typeof value !== 'string') return null;
    try {
        const url = new URL(value.trim());
        if (url.protocol !== 'https:' || url.username || url.password) return null;
        const host = url.hostname.toLowerCase();
        const at = domain => host === domain || host.endsWith('.' + domain);
        if (at('youtube.com') || host === 'youtu.be' || at('youtube-nocookie.com')) return 'yt';
        if (host === 'drive.google.com' || host === 'docs.google.com') return 'drive';
        if (at('telegram.me') || at('telegram.org') || host === 't.me') return 'telegram';
        if (at('whatsapp.com') || host === 'wa.me') return 'whatsapp';
        return null;
    } catch { return null; }
}
export function resolveResourcePlatform(url, choice) {
    return types.has(choice) ? detectResourcePlatform(url) || choice : null;
}
