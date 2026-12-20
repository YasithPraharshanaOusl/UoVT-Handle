import { translatorLoginPage } from '../../../lib/translator-layout.js';

export default async function translatorLogin(req, res) {
    return res.send(translatorLoginPage({
        message: req.translator?.message || (req.query?.changed ? 'Your password has been changed. Please sign in again.' : ''),
        error: req.translator?.loginError || ''
    }));
}
