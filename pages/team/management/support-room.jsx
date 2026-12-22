import { managementHead, managementTopbar, managementPage, managementEnd } from '../../../lib/management-layout.js';
import { handleSupportGroup } from '../../../lib/support-group-page.js';

export default async function managementSupportRoom(req, res) {
    if (req.management.rest?.length) return res.status(404).send('Page not found.');
    const { manager, store, csrfToken } = req.management;
    return handleSupportGroup(req, res, {
        user: manager, store, action: '/team/management/support-room',
        render: body => '<!doctype html><html lang="en"><head>' + managementHead('Support team chat') + '</head><body>' +
            managementTopbar('support-room', manager, csrfToken) + managementPage(body, { variant: 'support-room' }) + managementEnd() + '</body></html>'
    });
}
