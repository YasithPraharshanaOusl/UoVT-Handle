// Runtime UI identity shared by public, admin and developer surfaces.
// Override these values with environment variables when reusing the system.
const DEFAULTS = {
    appName: 'University Learning Links Management Space',
    shortName: 'ULLMS',
    brand: 'ULLMS',
    mark: 'U',
    adminLabel: 'Admin Workspace',
    developerLabel: 'Developer Workspace'
};

export function getUiConfig(env = process.env) {
    return {
        appName: String(env.APP_NAME || DEFAULTS.appName).trim() || DEFAULTS.appName,
        shortName: String(env.APP_SHORT_NAME || DEFAULTS.shortName).trim() || DEFAULTS.shortName,
        brand: String(env.APP_BRAND || DEFAULTS.brand).trim() || DEFAULTS.brand,
        mark: String(env.APP_MARK || DEFAULTS.mark).trim().slice(0, 2) || DEFAULTS.mark,
        adminLabel: String(env.APP_ADMIN_LABEL || DEFAULTS.adminLabel).trim() || DEFAULTS.adminLabel,
        developerLabel: String(env.APP_DEVELOPER_LABEL || DEFAULTS.developerLabel).trim() || DEFAULTS.developerLabel
    };
}

// The short name of each space as it appears in a browser tab.
export const SPACE_TITLES = {
    student: '',
    public: '',
    team: 'Team',
    support: 'Support',
    admin: 'Admin',
    developer: 'Developer',
    representative: 'Representative',
    translator: 'Translator'
};

const TITLE_LIMIT = 60;

// One rule for every <title>:  "<Page> · <Space> · <Brand>"  (the space part is left out for student and public pages).
// The page name comes first so a row of tabs stays readable. The result is plain text: escape it where it is printed.
export function pageTitle(page, { space = 'public', env = process.env } = {}) {
    const brand = getUiConfig(env).brand;
    const spaceLabel = Object.prototype.hasOwnProperty.call(SPACE_TITLES, space) ? SPACE_TITLES[space] : '';
    const tail = [spaceLabel, brand].filter(Boolean).join(' · ');
    let name = String(page ?? '').replace(/\s+/g, ' ').trim();
    if (!name) return tail;
    const room = TITLE_LIMIT - tail.length - 3;
    if (name.length > room) name = name.slice(0, Math.max(1, room - 1)).trimEnd() + '…';
    return `${name} · ${tail}`;
}
