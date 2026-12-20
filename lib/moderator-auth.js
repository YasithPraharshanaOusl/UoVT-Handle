export const MODERATOR_COOKIE = 'moderatorSessionToken';
export const MODERATOR_SESSION_TTL = 8 * 60 * 60;
export async function getModeratorUser(req, { store, security } = {}) {
 const token = security.parseCookies(req)[MODERATOR_COOKIE];
 if (!token || !/^[A-Za-z0-9_-]{40,64}$/.test(token)) return null;
 const username = await store.getSession(token, 'moderator');
 if (!username) return null;
 const row = await store.findModerator(username);
 if (!row || row.status !== 'active' || row.deactivated_at) return null;
 const access = await store.getModeratorAccess(row.id);
 return { id:Number(row.id), username:row.username, name:row.display_name || row.username,
  mustChange:Boolean(row.must_change_password), permissions:access.permissions, responsibilities:access.responsibilities };
}
export function moderatorCan(user, capability, workstream) {
 if (!user || !user.permissions?.some(item => item.capability === capability)) return false;
 return !workstream || user.responsibilities?.some(item => item.workstream === workstream && item.active);
}