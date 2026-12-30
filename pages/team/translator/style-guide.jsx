const path = '/team/translator/glossary';

export default async function translatorStyleGuide(req, res) {
    const { user, languages, store } = req.translator;
    const manager = user.role === 'admin';
    const language = languages.find(item => item.code === req.query?.language) || languages[0];
    const action = path + '?' + new URLSearchParams({ language: language?.code || '', tab:'guide', ...(manager ? {workspace:'reviewer'} : {}) });
    if (req.method === 'POST') {
        if (!manager || !language || language.code !== req.query?.language) return res.status(403).send('Guide editing is unavailable.');
        const guide = req.body?.guide;
        if (typeof guide !== 'string' || guide.length > 4000 || guide.includes('\u0000')) return res.status(400).send('Enter a style guide of up to 4,000 characters.');
        await store.saveTranslationGuide(language.code, guide.trim());
        return res.redirect(303, action + '&saved=1');
    }
    if (req.headers?.['x-phrase-guide'] === '1') {
        if (!language || language.code !== req.query?.language) return res.status(403).send('Language unavailable.');
        res.set('Cache-Control','private, no-store');
        return res.json({ language:language.code, owner:(manager ? 'reviewer:' : 'translator:') + user.username,
            guide:await store.getTranslationGuide(language.code) || '' });
    }
    return res.redirect(303, action);
}
