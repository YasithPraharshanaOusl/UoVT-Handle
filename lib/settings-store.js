// Platform settings (maintenance, feature switches, rate limits, account limits) and the student account capacity.
// Moved out of portal-store.js unchanged. The store hands in the database pool, the schema check and the two
// functions that record an audit event and notify the other role when an account limit changes.
import { cleanMode, cleanUntil, isPolicyKind } from './access-policy.js';
import { DEFAULT_SYSTEM_PAUSE_MESSAGE } from './support-chat-pause.js';
import { normalizePublishedCalendars } from './special-day-calendar.js';
import { normalizeSpecialDaySchedule } from './special-day-effects.js';

export function createSettingsStore({ getPool, ensurePlatformSchema, recordSecurityEvent, createNotification }) {
    async function getSystemSettings() {
        await ensurePlatformSchema();
        const result = await getPool().query(
            'SELECT setting_key, setting_value FROM portal_system_settings'
        );
        const settings = {
            emailVerificationRequired: true,
            maintenanceMode: false,
            maintenanceMessage: 'ULLMS is temporarily unavailable while we carry out maintenance. Please check back soon.',
            requireAdminApproval: false,
            adminUserLimit: 0,
            developerUserLimit: 0
            ,featureRegistrations: true
            ,featureSubmissions: true
            ,featureResourceDownloads: true
            ,supportBotEnabled: true
            ,rateLimitApi: 120
            ,rateLimitWindowSeconds: 60
            // The admin's access switches (lib/access-policy.js): sign-up, the account area, changing the department.
            ,signupPolicy: 'allowed', signupUntil: null, accountPolicy: 'allowed', accountUntil: null, departmentPolicy: 'allowed'
            ,adminPausedUntil: null
            ,adminPauseMessage: DEFAULT_SYSTEM_PAUSE_MESSAGE
            ,specialDaySchedule: {}, specialDayCalendars: {}, specialDayCalendarAttempts: {}
        };
        for (const row of result.rows) {
            if (row.setting_key === 'email_verification_required') {
                settings.emailVerificationRequired = row.setting_value === 'true';
            } else if (row.setting_key === 'maintenance_mode') {
                settings.maintenanceMode = row.setting_value === 'true';
            } else if (row.setting_key === 'maintenance_message') {
                settings.maintenanceMessage = row.setting_value;
            } else if (row.setting_key === 'require_admin_approval') {
                settings.requireAdminApproval = row.setting_value === 'true';
            } else if (row.setting_key === 'admin_user_limit') {
                settings.adminUserLimit = Number(row.setting_value) || 0;
            } else if (row.setting_key === 'developer_user_limit') {
                settings.developerUserLimit = Number(row.setting_value) || 0;
            } else if (row.setting_key === 'feature_registrations') {
                settings.featureRegistrations = row.setting_value !== 'false';
            } else if (row.setting_key === 'feature_submissions') {
                settings.featureSubmissions = row.setting_value !== 'false';
            } else if (row.setting_key === 'feature_resource_downloads') {
                settings.featureResourceDownloads = row.setting_value !== 'false';
            } else if (row.setting_key === 'support_bot_enabled') {
                settings.supportBotEnabled = row.setting_value !== 'false';
            } else if (row.setting_key === 'student_signup_policy') {
                settings.signupPolicy = cleanMode('signup', row.setting_value);
            } else if (row.setting_key === 'student_signup_until') {
                settings.signupUntil = cleanUntil(row.setting_value);
            } else if (row.setting_key === 'student_account_policy') {
                settings.accountPolicy = cleanMode('account', row.setting_value);
            } else if (row.setting_key === 'student_account_until') {
                settings.accountUntil = cleanUntil(row.setting_value);
            } else if (row.setting_key === 'student_department_policy') {
                settings.departmentPolicy = cleanMode('department', row.setting_value);
            } else if (row.setting_key === 'rate_limit_api') {
                settings.rateLimitApi = Math.min(Math.max(Number(row.setting_value) || 120, 10), 10000);
            } else if (row.setting_key === 'rate_limit_window_seconds') {
                settings.rateLimitWindowSeconds = Math.min(Math.max(Number(row.setting_value) || 60, 10), 3600);
            } else if (row.setting_key === 'admin_system_paused_until') {
                settings.adminPausedUntil = cleanUntil(row.setting_value);
            } else if (row.setting_key === 'admin_system_pause_message') {
                settings.adminPauseMessage = row.setting_value.trim() || DEFAULT_SYSTEM_PAUSE_MESSAGE;
            } else if (/^special_day_calendar_20\d{2}$/.test(row.setting_key)) {
                const year = row.setting_key.slice(-4);
                try { Object.assign(settings.specialDayCalendars, normalizePublishedCalendars({ [year]: JSON.parse(row.setting_value) })); } catch {}
            } else if (/^special_day_calendar_attempt_20\d{2}$/.test(row.setting_key)) {
                const year = row.setting_key.slice(-4);
                try {
                    const value = JSON.parse(row.setting_value);
                    if (Number.isFinite(Date.parse(value.at)) && ['success','failed'].includes(value.status)) settings.specialDayCalendarAttempts[year] = value;
                } catch {}
            } else if (row.setting_key === 'special_day_schedule') {
                try { settings.specialDaySchedule = normalizeSpecialDaySchedule(JSON.parse(row.setting_value)); }
                catch { settings.specialDaySchedule = {}; }
            }

        }
        return settings;
    }

    async function updateSystemSettings(settings, updatedBy) {
        await ensurePlatformSchema();
        const calendar = settings.specialDayCalendar;
        const calendarYear = Number(calendar?.year);
        const normalizedCalendar = /^20\d{2}$/.test(String(calendarYear)) ? normalizePublishedCalendars({ [calendarYear]: calendar })[calendarYear] : null;
        const attempt = settings.specialDayCalendarAttempt;
        const validAttempt = /^20\d{2}$/.test(String(attempt?.year)) && Number.isFinite(Date.parse(attempt?.at)) && ['success','failed'].includes(attempt?.status);
        const values = [
            ...(normalizedCalendar ? [['special_day_calendar_' + calendarYear, JSON.stringify(normalizedCalendar)]] : []),
            ...(validAttempt ? [['special_day_calendar_attempt_' + attempt.year, JSON.stringify({ at: attempt.at, status: attempt.status })]] : []),
            ...(typeof settings.emailVerificationRequired === 'boolean'
                ? [['email_verification_required', String(settings.emailVerificationRequired)]] : []),
            ...(typeof settings.maintenanceMode === 'boolean'
                ? [['maintenance_mode', String(settings.maintenanceMode)]] : []),
            ...(typeof settings.maintenanceMessage === 'string'
                ? [['maintenance_message', settings.maintenanceMessage]] : []),
            ...(typeof settings.requireAdminApproval === 'boolean'
                ? [['require_admin_approval', String(settings.requireAdminApproval)]] : []),
            ...(typeof settings.featureRegistrations === 'boolean'
                ? [['feature_registrations', String(settings.featureRegistrations)]] : []),
            ...(typeof settings.featureSubmissions === 'boolean'
                ? [['feature_submissions', String(settings.featureSubmissions)]] : []),
            ...(typeof settings.featureResourceDownloads === 'boolean'
                ? [['feature_resource_downloads', String(settings.featureResourceDownloads)]] : []),
            ...(typeof settings.supportBotEnabled === 'boolean'
                ? [['support_bot_enabled', String(settings.supportBotEnabled)]] : []),
            ...(Number.isInteger(Number(settings.rateLimitApi))
                ? [['rate_limit_api', String(Math.min(Math.max(Number(settings.rateLimitApi), 10), 10000))]] : []),
            ...(Number.isInteger(Number(settings.rateLimitWindowSeconds))
                ? [['rate_limit_window_seconds', String(Math.min(Math.max(Number(settings.rateLimitWindowSeconds), 10), 3600))]] : []),
            ...(settings.adminPausedUntil !== undefined
                ? [['admin_system_paused_until', settings.adminPausedUntil ? (cleanUntil(settings.adminPausedUntil) || '') : '']] : []),
            ...(typeof settings.adminPauseMessage === 'string'
                ? [['admin_system_pause_message', settings.adminPauseMessage.trim().slice(0, 500) || DEFAULT_SYSTEM_PAUSE_MESSAGE]] : []),
            ...(settings.specialDaySchedule && typeof settings.specialDaySchedule === 'object' && !Array.isArray(settings.specialDaySchedule)
                ? [['special_day_schedule', JSON.stringify(normalizeSpecialDaySchedule(settings.specialDaySchedule))]] : [])
        ];
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            for (const [key, value] of values) {
                await client.query(
                    `INSERT INTO portal_system_settings (setting_key, setting_value, updated_by)
                     VALUES ($1, $2, $3)
                     ON CONFLICT (setting_key) DO UPDATE
                     SET setting_value = EXCLUDED.setting_value,
                         updated_by = EXCLUDED.updated_by,
                         updated_at = NOW()`,
                    [key, value, updatedBy]
                );
            }
            await client.query('COMMIT');
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    function normalizeLimit(limit) {
        const value = Number(limit);
        if (!Number.isInteger(value) || value < 0 || value > 10000000) {
            throw new TypeError('The account limit must be a whole number from 0 to 10,000,000 (0 means no limit).');
        }
        return value;
    }

    async function updateAdminUserLimit(limit, updatedBy) {
        await ensurePlatformSchema();
        const value = normalizeLimit(limit);
        const settings = await getSystemSettings();
        if (settings.developerUserLimit > 0) {
            const error = new Error('The developer-enforced account limit can only be changed by a developer.');
            error.code = 'PORTAL_DEVELOPER_LIMIT_LOCKED';
            throw error;
        }
        await saveSystemSetting('admin_user_limit', String(value), updatedBy);
        await recordSecurityEvent({
            eventType: 'admin_limit_changed', actor: updatedBy,
            detail: `Admin set the student account limit to ${value || 'unlimited'}.`
        });
        await createNotification({
            audience: 'developer', kind: 'limit-changed', severity: 'info',
            title: 'Admin changed the account limit',
            message: `${updatedBy} set the student account limit to ${value || 'unlimited'}.`
        });
    }

    async function updateDeveloperUserLimit(limit, updatedBy) {
        await ensurePlatformSchema();
        const value = normalizeLimit(limit);
        await saveSystemSetting('developer_user_limit', String(value), updatedBy);
        await recordSecurityEvent({
            eventType: 'developer_limit_changed', actor: updatedBy,
            detail: `Developer set the enforced student account limit to ${value || 'unlimited'}.`
        });
        await createNotification({
            audience: 'admin', kind: 'limit-changed', severity: value ? 'warning' : 'info',
            title: value ? 'Account limit set by the developer' : 'Developer account limit removed',
            message: value
                ? `The developer limited the platform to ${value} student accounts. Admins cannot change this limit.`
                : 'The developer removed the enforced account limit. You can set your own limit again.'
        });
    }

    /** Save one access switch (kind = signup | account | department): the mode and, for a temporary mode, its end time. */
    async function saveStudentPolicy(kind, { mode, until = null }, updatedBy) {
        if (!isPolicyKind(kind)) throw new TypeError('Unknown access switch.');
        const clean = cleanMode(kind, mode);
        await saveSystemSetting(`student_${kind}_policy`, clean, updatedBy);
        if (kind !== 'department') await saveSystemSetting(`student_${kind}_until`, clean === 'temporary' ? (cleanUntil(until) || '') : '', updatedBy);
    }

    async function getUserCapacity() {
        await ensurePlatformSchema();
        const [settings, count] = await Promise.all([
            getSystemSettings(),
            getPool().query('SELECT COUNT(*)::INT AS total FROM portal_users')
        ]);
        const positive = [settings.developerUserLimit, settings.adminUserLimit].filter(value => value > 0);
        const effectiveLimit = positive.length ? Math.min(...positive) : 0;
        return {
            total: count.rows[0].total,
            adminLimit: settings.adminUserLimit,
            developerLimit: settings.developerUserLimit,
            effectiveLimit,
            lockedByDeveloper: settings.developerUserLimit > 0,
            remaining: effectiveLimit ? Math.max(0, effectiveLimit - count.rows[0].total) : null
        };
    }

    async function saveSystemSetting(key, value, updatedBy) {
        await ensurePlatformSchema();
        await getPool().query(
            `INSERT INTO portal_system_settings (setting_key, setting_value, updated_by)
             VALUES ($1, $2, $3)
             ON CONFLICT (setting_key) DO UPDATE
             SET setting_value = EXCLUDED.setting_value, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
            [key, value, updatedBy]
        );
    }

    return {
        getSystemSettings,
        updateSystemSettings,
        updateAdminUserLimit,
        updateDeveloperUserLimit,
        saveStudentPolicy,
        getUserCapacity
    };
}
