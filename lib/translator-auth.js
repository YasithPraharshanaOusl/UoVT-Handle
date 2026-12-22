export const TRANSLATOR_COOKIE = 'translatorSessionToken';
export const TRANSLATOR_SESSION_TTL = 8 * 60 * 60;

export async function getTranslatorUser(req, { store, security } = {}) {
    const token = security.parseCookies(req)[TRANSLATOR_COOKIE];
    if (!token || !/^[A-Za-z0-9_-]{40,64}$/.test(token)) return null;
    const username = await store.getSession(token, 'translator');
    if (!username) return null;
    const row = await store.findTranslator(username);
    if (!row || row.status !== 'active' || row.deactivated_at) return null;
    const languages = (await store.getTranslatorLanguages(row.id)).filter(language => language.enabled);
    if (!languages.length) return null;
    return {
        id: Number(row.id),
        username: row.username,
        name: row.display_name || row.username,
        email: row.email || '',
        mustChange: Boolean(row.must_change_password),
        languages
    };
}
