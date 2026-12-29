import { createHash, createHmac } from 'node:crypto';

// Only these existing seasonal assets may be signed; the caller never supplies an object path.
const TRACKS = Object.freeze({
    before: 'ULLMS-New-Year-Before-Midnight-Under1MB.opus',
    countdown: 'dreaming-big-48k-stereo.mp3',
    after: 'ULLMS-New-Year-After-Midnight-Under1MB.opus',
    'voice-si': 'ULLMS-New-Year-Voiceover-SI.opus',
    'voice-en': 'ULLMS-New-Year-Voiceover-EN.opus'
});
const HOST = 'ullms-asset.t3.tigrisfiles.io';
const EXPIRES = 86400;
const encode = value => encodeURIComponent(value).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const hmac = (key, value) => createHmac('sha256', key).update(value).digest();

export function signSeasonalTrack(track, { accessKeyId, secretAccessKey, now = new Date() } = {}) {
    if (typeof track !== 'string' || !Object.hasOwn(TRACKS, track)) return null;
    if (!accessKeyId || !secretAccessKey) throw new Error('Seasonal audio credentials unavailable');
    const timestamp = now.toISOString().replace(/[-:]|\.\d{3}/g, '');
    const date = timestamp.slice(0, 8);
    const scope = date + '/auto/s3/aws4_request';
    const path = '/' + encode(TRACKS[track]);
    const query = Object.entries({
        'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
        'X-Amz-Credential': accessKeyId + '/' + scope,
        'X-Amz-Date': timestamp,
        'X-Amz-Expires': String(EXPIRES),
        'X-Amz-SignedHeaders': 'host'
    }).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k, v]) => encode(k) + '=' + encode(v)).join('&');
    const canonical = ['GET', path, query, 'host:' + HOST + '\n', 'host', 'UNSIGNED-PAYLOAD'].join('\n');
    const stringToSign = ['AWS4-HMAC-SHA256', timestamp, scope, createHash('sha256').update(canonical).digest('hex')].join('\n');
    const key = hmac(hmac(hmac(hmac('AWS4' + secretAccessKey, date), 'auto'), 's3'), 'aws4_request');
    const signature = createHmac('sha256', key).update(stringToSign).digest('hex');
    return 'https://' + HOST + path + '?' + query + '&X-Amz-Signature=' + signature;
}

export function registerSeasonalMusicApi(app) {
    app.get('/api/seasonal-music', (req, res) => {
        // Never cache the redirect; each request (including client recovery) gets a fresh signature.
        res.setHeader('Cache-Control', 'private, no-store');
        if (typeof req.query.track !== 'string' || !Object.hasOwn(TRACKS, req.query.track)) {
            return res.status(404).json({ error: 'Unknown seasonal audio track' });
        }
        try {
            const url = signSeasonalTrack(req.query.track, {
                accessKeyId: process.env.TIGRIS_ACCESS_KEY_ID,
                secretAccessKey: process.env.TIGRIS_SECRET_ACCESS_KEY
            });
            // The service worker can obtain a fresh URL for its one-time full-file cache.
            if (req.query.format === 'json') return res.status(200).json({ url });
            // The browser streams directly from Tigris, not through a Vercel function.
            return res.redirect(307, url);
        } catch {
            return res.status(503).json({ error: 'Seasonal audio temporarily unavailable' });
        }
    });
}
