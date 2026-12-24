import { phraseId } from '../../../lib/phrase-library.js';

export default async function translatorNote(req, res) {
    const { user, languages, store } = req.translator;
    const phrase = phraseId(req.query?.phrase);
    const language = languages.find(item => item.code === req.query?.language)?.code;
    if (!user.id || !phrase || !language) return res.status(403).json({ error: 'This phrase is unavailable.' });
    if (req.method === 'POST') {
        const note = req.body?.note;
        if (typeof note !== 'string' || note.length > 2000 || note.includes('\u0000')) return res.status(400).json({ error: 'Enter a note of up to 2,000 characters.' });
        if (!await store.saveTranslatorNote(user.id, phrase, language, note)) return res.status(409).json({ error: 'This phrase is no longer available.' });
        return res.json({ message: 'Private note saved.' });
    }
    return res.json({ note: await store.getTranslatorNote(user.id, phrase, language) });
}
