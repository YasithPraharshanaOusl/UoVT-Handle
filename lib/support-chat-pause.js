// A timed pause of the student support chat, set by the admin. Pure helpers: no database, no clock of their own
// (the caller passes `now`), so every rule can be tested. The pause end is stored as one ISO time in
// portal_system_settings (`support_chat_paused_until`), so no table or column is added.
export const MAX_PAUSE_MINUTES = 7 * 24 * 60;

export const PAUSE_CHOICES = Object.freeze([
    { minutes: 15, label: '15 minutes' },
    { minutes: 60, label: '1 hour' },
    { minutes: 240, label: '4 hours' },
    { minutes: 1440, label: '24 hours' }
]);

/** Whole minutes 1..MAX_PAUSE_MINUTES from a number or a plain digit string. Anything else (1e1, " 7 ", true, [5]) -> null. */
export function parsePauseMinutes(value) {
    const text = typeof value === 'number' ? String(value) : value;
    if (typeof text !== 'string' || !/^\d{1,5}$/.test(text)) return null;
    const minutes = Number(text);
    return minutes >= 1 && minutes <= MAX_PAUSE_MINUTES ? minutes : null;
}

export function pauseEndsAt(minutes, now = Date.now()) {
    const valid = parsePauseMinutes(minutes);
    return valid === null ? null : new Date(now + valid * 60000).toISOString();
}

/** The stored end time when it is a real ISO time that is still ahead (and not absurdly far ahead). Otherwise null. */
export function activePauseUntil(value, now = Date.now()) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(value)) return null;
    const at = Date.parse(value);
    if (!Number.isFinite(at) || at <= now || at - now > MAX_PAUSE_MINUTES * 60000 + 60000) return null;
    return new Date(at).toISOString();
}

/** "about 45 minutes", "about 3 hours" ... time-zone free, so a server in any zone says the same thing. */
export function remainingText(untilIso, now = Date.now()) {
    const minutes = Math.max(1, Math.ceil((Date.parse(untilIso) - now) / 60000));
    if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'}`;
    const hours = Math.round(minutes / 60);
    if (hours < 48) return `about ${hours} hour${hours === 1 ? '' : 's'}`;
    return `about ${Math.round(hours / 24)} days`;
}

/** What the admin page and the status route say. state: on | paused | off. */
export function chatState({ switchedOff = false, pausedUntil = null } = {}, now = Date.now()) {
    if (switchedOff) return { state: 'off', text: 'Support chat is switched off until you switch it on.' };
    const until = activePauseUntil(pausedUntil, now);
    if (until) return { state: 'paused', until, text: `Support chat is paused. It comes back by itself in ${remainingText(until, now)}.` };
    return { state: 'on', text: 'Support chat is open. Students can write to the team.' };
}

export const DEFAULT_SYSTEM_PAUSE_MESSAGE = 'ULLMS is temporarily paused by an administrator. Please check back soon.';

/** Overall system pause state: developer maintenance wins, then a live admin timed pause, else active. */
export function systemPauseState({ developerMaintenance = false, maintenanceMessage = '', pausedUntil = null, pauseMessage = '' } = {}, now = Date.now()) {
    if (developerMaintenance) {
        return {
            state: 'maintenance',
            until: null,
            message: maintenanceMessage || DEFAULT_SYSTEM_PAUSE_MESSAGE,
            text: 'The developer has turned on full maintenance mode. Only the developer can switch it off.'
        };
    }
    const until = activePauseUntil(pausedUntil, now);
    if (until) {
        return {
            state: 'paused',
            until,
            message: pauseMessage || DEFAULT_SYSTEM_PAUSE_MESSAGE,
            text: `The site is paused for students and guests. It opens again by itself in ${remainingText(until, now)}.`
        };
    }
    return {
        state: 'on',
        until: null,
        message: pauseMessage || DEFAULT_SYSTEM_PAUSE_MESSAGE,
        text: 'The site is open. Students and guests can use ULLMS as usual.'
    };
}
