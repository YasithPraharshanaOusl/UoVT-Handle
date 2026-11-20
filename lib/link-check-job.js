// One link check at a time, run in the background so the admin page answers at once. The page asks for progress while it runs.
export const CHECK_CONCURRENCY = 5;

export function createLinkCheckJob({ store, check, concurrency = CHECK_CONCURRENCY, now = () => Date.now() }) {
    const state = { running: false, total: 0, done: 0, broken: 0, startedAt: null, finishedAt: null };

    /** Start a run unless one is already going. Resolves when the run has been started (not finished) with { started }. */
    async function start() {
        if (state.running) return { started: false };
        const links = await store.listLinksToCheck();
        Object.assign(state, { running: true, total: links.length, done: 0, broken: 0, startedAt: now(), finishedAt: null });
        const queue = [...links];
        const worker = async () => {
            while (queue.length) {
                const item = queue.shift();
                try {
                    const answer = await check(item.link_url);
                    await store.saveLinkStatus(item.id, answer.status, answer.code);
                    if (answer.status === 'broken') state.broken += 1;
                } catch (error) {
                    console.error('Link check failed for one link:', error.message);
                }
                state.done += 1;
            }
        };
        Promise.all(Array.from({ length: Math.min(concurrency, links.length) }, worker))
            .catch(error => console.error('Link check stopped:', error))
            .finally(() => { state.running = false; state.finishedAt = now(); });
        if (!links.length) { state.running = false; state.finishedAt = now(); }
        return { started: true, total: links.length };
    }

    const status = () => ({ ...state });
    return { start, status };
}
