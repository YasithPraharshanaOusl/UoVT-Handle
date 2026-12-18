// /team/support/export — admin only. Downloads every support chat (MongoDB or the main database, whichever is in use) as one JSON file.
// Why: the scheduled database backup does not include the support chat tables. The file holds student e-mails and chat text: keep it private.
export default async function (req, res) {
    const { staff, support, store, allow } = req.team;
    if (!allow(res, 'support.export')) return;
    if (req.method !== 'POST') return res.redirect(303, '/team/support/dashboard');
    const data = await support.exportAll();
    await store.recordSecurityEvent({ eventType: 'support_chat_exported', actor: staff.name, detail: `${data.counts.conversations} chats, ${data.counts.messages} messages downloaded.` });
    res.set({ 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="ullms-support-chats-${new Date().toISOString().slice(0, 10)}.json"` });
    res.send(JSON.stringify(data, null, 2));
}
