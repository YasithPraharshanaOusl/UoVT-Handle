// SPA-15: the message an agent sees when the support inbox list is empty. One friendly line in English and the same in Sinhala
// (the Sinhala lines are a first draft: a Sinhala speaker should read them, as Appendix C of plan.md says).
// It tells the agent why the list is empty (nothing to do, or the search found nothing) and what can be done next.
import { escapeHtml } from './html.js';

const MESSAGES = {
    all: ['Inbox zero — nice work. Nothing needs you right now.', 'පණිවිඩ කිසිවක් ඉතිරි නැත. හොඳ වැඩක්!'],
    mine: ['You have no open chats. Take one from “Unassigned” when you are ready.', 'ඔබට භාර දී ඇති විවෘත සංවාද නැත. සූදානම් වූ විට “Unassigned” වෙතින් එකක් භාර ගන්න.'],
    unassigned: ['Nothing is waiting for someone to take it.', 'භාර ගැනීමට බලා සිටින සංවාද නැත.'],
    waiting_student: ['No chat is waiting for a student to reply.', 'ශිෂ්‍යයෙකුගේ පිළිතුර බලා සිටින සංවාද නැත.'],
    escalated: ['Nothing is with the admin right now.', 'පරිපාලක වෙත යවා ඇති සංවාද දැන් නැත.'],
    bot: ['No chat is with the bot right now.', 'බොට් සමඟ පවතින සංවාද දැන් නැත.'],
    closed: ['No closed chats yet.', 'වසා දැමූ සංවාද තවම නැත.']
};

export const INBOX_EMPTY_FILTERS = Object.keys(MESSAGES);

/** { filter, search } -> HTML for the empty list. The search text is escaped here; the caller passes it as typed. */
export function inboxEmptyState({ filter = 'all', search = '' } = {}) {
    const text = String(search ?? '').trim();
    const [english, sinhala] = text
        ? [`No chats match “${text}”. Try fewer words or check the spelling.`, `“${text}” සඳහා ගැළපෙන සංවාද නැත. වචන අඩු කර හෝ අකුරු පරීක්ෂා කර බලන්න.`]
        : (MESSAGES[filter] || MESSAGES.all);
    return `<div class="team-empty team-empty-state"><p><strong>${escapeHtml(english)}</strong></p><p lang="si" class="team-empty-si">${escapeHtml(sinhala)}</p></div>`;
}
