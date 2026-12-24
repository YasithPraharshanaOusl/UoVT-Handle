import { lecturerLoginPage } from '../../../lib/lecturer-layout.js';
export default function lecturerLogin(req, res) {
    return res.send(lecturerLoginPage({ message: req.lecturer?.message || '' }));
}
