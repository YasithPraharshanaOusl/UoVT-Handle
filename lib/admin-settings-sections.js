// The admin Organisation area and the two content pages next to it share one handler (pages/team/admin/settings.jsx);
// the address decides which page is shown. The old /team/admin/settings address redirects to the Organisation overview.
export const SETTINGS_SECTIONS = {
    organization: { id: 'overview', nav: 'organization', area: 'organization', title: 'Organisation' },
    universities: { id: 'universities', nav: 'organization', area: 'organization', title: 'Universities' },
    faculties: { id: 'faculties', nav: 'organization', area: 'organization', title: 'Faculties' },
    departments: { id: 'departments', nav: 'organization', area: 'organization', title: 'Departments' },
    degrees: { id: 'degrees', nav: 'organization', area: 'organization', title: 'Degrees' },
    'campus-requests': { id: 'requests', nav: 'organization', area: 'organization', title: 'Campus requests' },
    categories: { id: 'categories', nav: 'categories', area: null, title: 'Document categories' },
    links: { id: 'links', nav: 'links', area: null, title: 'Resource links' }
};

/** The page to show for an address word (`req.params.action`); anything else (the old address) is the overview. */
export function settingsSectionOf(action) {
    const found = Object.hasOwn(SETTINGS_SECTIONS, action) ? SETTINGS_SECTIONS[action] : null;
    return found ? { ...found, path: `/team/admin/${action}` } : { id: 'all', nav: 'organization', area: 'organization', title: 'Organisation', path: '/team/admin/settings' };
}
