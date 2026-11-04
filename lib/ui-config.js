// Runtime UI identity shared by public, admin and developer surfaces.
// Override these values with environment variables when reusing the system.
const DEFAULTS = {
    appName: 'UoVT Student Learning Space Handle',
    shortName: 'Student Learning Space',
    mark: 'U',
    adminLabel: 'Admin Workspace',
    developerLabel: 'Developer Workspace'
};

export function getUiConfig(env = process.env) {
    return {
        appName: String(env.APP_NAME || DEFAULTS.appName).trim() || DEFAULTS.appName,
        shortName: String(env.APP_SHORT_NAME || DEFAULTS.shortName).trim() || DEFAULTS.shortName,
        mark: String(env.APP_MARK || DEFAULTS.mark).trim().slice(0, 2) || DEFAULTS.mark,
        adminLabel: String(env.APP_ADMIN_LABEL || DEFAULTS.adminLabel).trim() || DEFAULTS.adminLabel,
        developerLabel: String(env.APP_DEVELOPER_LABEL || DEFAULTS.developerLabel).trim() || DEFAULTS.developerLabel
    };
}
