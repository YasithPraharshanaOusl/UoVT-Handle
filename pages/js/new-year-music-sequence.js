// One full cycle: Sinhala, five music rounds, English after round one, and quiet breaks.
export const MUSIC_BREAK_MS = 10000;
export const MUSIC_SEQUENCE = Object.freeze(['voice-si', 'music', 'break', 'voice-en', 'music', 'break', 'music', 'break', 'music', 'break', 'music', 'break']);
export function sequenceAsset(phase, step) {
    if (phase === 'countdown') return 'countdown';
    const kind = MUSIC_SEQUENCE[step];
    return kind === 'music' ? phase : kind === 'break' ? null : kind;
}
export function nextSequenceStep(step) { return (step + 1) % MUSIC_SEQUENCE.length; }
export function isSequenceBreak(phase, step) { return phase !== 'countdown' && MUSIC_SEQUENCE[step] === 'break'; }
