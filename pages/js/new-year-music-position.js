// A playback cursor is scoped to the current browser tab and New Year edition.
// Never reuse a cursor for a different track or a different year's celebration.
const KEY = 'ullms-festive-playback';
const CYCLE_KEY = 'ullms-festive-sequence';
const validTrack = track => ['before', 'countdown', 'after'].includes(track);

export function createMusicPositionStore(getStorage) {
    return {
        read(track, edition) {
            if (!validTrack(track) || !Number.isFinite(edition)) return 0;
            try {
                const value = JSON.parse(getStorage().getItem(KEY) || 'null');
                if (value?.track === track && value.edition === edition && Number.isFinite(value.position) && value.position >= 0) return value.position;
            } catch {}
            return 0;
        },
        write(track, edition, position) {
            if (!validTrack(track) || !Number.isFinite(edition) || !Number.isFinite(position) || position < 0) return;
            try { getStorage().setItem(KEY, JSON.stringify({ track, edition, position })); } catch {}
        },
        readSequence(phase, edition) {
            try {
                const value = JSON.parse(getStorage().getItem(CYCLE_KEY) || 'null');
                if (value && value.phase === phase && value.edition === edition &&
                    Number.isInteger(value.step) && value.step >= 0 && value.step < 12 &&
                    Number.isFinite(value.position) && value.position >= 0 &&
                    Number.isFinite(value.remaining) && value.remaining >= 0 && value.remaining <= 10000) return value;
            } catch {}
            return null;
        },
        writeSequence(phase, edition, step, position, remaining) {
            try { getStorage().setItem(CYCLE_KEY, JSON.stringify({ phase, edition, step, position, remaining })); } catch {}
        },
        clear() {
            try { getStorage().removeItem(KEY); getStorage().removeItem(CYCLE_KEY); } catch {}
        }
    };
}
