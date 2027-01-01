import { createDatabase } from '../database/index.js';
import { mysqlOverrides } from './mysql-queries.js';
import { createSessionCache } from './session-cache.js';
import { createSessionStore } from './session-store.js';
import { createMaintenanceStore } from './maintenance-store.js';
import { createSettingsStore } from './settings-store.js';
import { createDeveloperOverviewStore } from './developer-overview-store.js';
import { createAdminDashboardStore } from './admin-dashboard-store.js';
import { createStudentAccountStore } from './student-account-store.js';
import { createLoginLockStore } from './login-lock-store.js';
import { createUserAdminStore } from './user-admin-store.js';
import { createStudentBlockStore } from './student-block-store.js';
import { createBlockAppealStore } from './block-appeal-store.js';
import { createDepartmentChangeStore } from './department-change-store.js';
import { createLinkCheckStore } from './link-check-store.js';
import { createLinkReportStore } from './link-report-store.js';
import { createStudentImportStore } from './student-import-store.js';
import { createTrashStore } from './trash-store.js';
import { createResourceAdminStore } from './resource-admin-store.js';
import { createDeveloperConsoleStore } from './developer-console-store.js';
import { createOrganizationReviewStore } from './organization-review-store.js';
import { querySharedResources } from './public-resources.js'; import { createResourceStore } from './resource-store.js';
import { createPlatformSchema } from './platform-schema.js';
import { createHash } from 'node:crypto';
import { resolveOrganization } from './portal-organization.js';
import { createInboxStore } from './inbox-store.js';
import { createAnnouncementStore } from './announcement-store.js';
import { createResourceMetaStore } from './resource-meta-store.js';
import { createResourceStudioAnalyticsStore } from './resource-studio-analytics-store.js';
import { createStudentRecentStore } from './student-recent-store.js';
import { createStudentNewStore } from './student-new-store.js';
import { createResourceAudienceStore } from './resource-audience-store.js';
import { createSubjectImageStore } from './subject-image-store.js';
import { createResourceCoverStore } from './resource-cover-store.js';
import { createTranslationStore } from './translation-store.js';
import { createOrganizationAdminStore } from './organization-admin-store.js';
import { createThrottleStore } from './throttle-store.js';
import { createSecurityEventStore } from './security-event-store.js';
import { createSiteContentStore } from './site-content-store.js';
import { createAccountTokenStore } from './account-token-store.js';
import { createDeveloperLoginStore } from './developer-login-store.js';
import { createStaffCredentialStore } from './staff-credential-store.js';
import { createStaffCredentials } from './staff-credentials.js';
import { createRepresentativeStore } from './representative-store.js';
import { createModeratorStore } from './moderator-store.js';
import { createDegreeCourseStore } from './degree-course-store.js';
import { createLecturerStore } from './lecturer-store.js';
import { createMissingPhraseStore } from './missing-phrases.js';
import { createTranslatorStore } from './translator-store.js';
import { createTranslatorCollaborationStore } from './translator-collaboration-store.js';
import { createSupportChatBlockStore } from './support-chat-block-store.js';
import { scopeIdsOf, hasScopes } from './resource-scope.js';
import { isRedisConfigured, redisCommand, parseLegacyDatabase, isValidResourceLink, legacyUserKey } from './legacy-redis.js';

const REDIS_IMPORT_ID = 'import-portal-database-v1';
const MEMO_SECONDS = { departments: 60, translations: 60, resources: 30 };

export function createPortalStore({ PoolClass } = {}) {
    let importPromise;
    const memoStore = new Map(); // key -> { value, expires }

    // Remembers a read for a short time so repeated page loads do not all hit the database.
    async function memo(key, seconds, load) {
        const hit = memoStore.get(key);
        if (hit && hit.expires > Date.now()) return hit.value;
        const value = await load();
        memoStore.set(key, { value, expires: Date.now() + seconds * 1000 });
        if (memoStore.size > 500) memoStore.clear();
        return value;
    }
    const clearMemo = () => memoStore.clear();

    // The database part is a separate module (database/index.js): every store gets its pool from here.
    const database = createDatabase({ PoolClass, mysql: { overrides: mysqlOverrides } });
    const getPool = () => database.getPool();

    async function ensureLegacyImport() {
        if (!isRedisConfigured()) return;
        if (!importPromise) {
            importPromise = importLegacyRedisDatabase().catch(error => {
                importPromise = null;
                throw error;
            });
        }
        await importPromise;
    }

    // Schema preparation lives in lib/platform-schema.js. `insertSitePhrases` comes from the site content piece below,
    // which is built later, so it is looked up when the schema runs.
    const { ensurePlatformSchema } = createPlatformSchema({ getPool, insertSitePhrases: (...args) => insertSitePhrases(...args) });

    async function importLegacyRedisDatabase() {
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            await client.query("SELECT pg_advisory_xact_lock(hashtext('ullms-redis-import-v1'))");

            const migration = await client.query(
                'SELECT 1 FROM portal_migrations WHERE migration_id = $1',
                [REDIS_IMPORT_ID]
            );
            if (migration.rowCount > 0) {
                await client.query('COMMIT');
                return;
            }

            const legacy = await redisCommand('GET', 'portal_database');
            const database = parseLegacyDatabase(legacy);
            const departmentResult = await client.query(
                `SELECT department.id
                 FROM portal_departments AS department
                 JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                 JOIN portal_universities AS university ON university.id = faculty.university_id
                 WHERE UPPER(department.name) = 'BST'
                   AND LOWER(faculty.name) = 'engineering technology'
                   AND university.is_home = TRUE`
            );
            if (departmentResult.rowCount !== 1) {
                throw new Error('The BST department (Engineering Technology faculty) of the home university is missing. Run supabase/schema.sql before importing legacy resources.');
            }
            const bstDepartmentId = departmentResult.rows[0].id;
            for (const [category, semesters] of Object.entries(database)) {
                if (!['lectureVideo', 'pastPaper', 'lecturePresenNote', 'shortNote', 'studentHandbook', 'otherDocuments'].includes(category)) continue;
                for (const [semester, subjects] of Object.entries(semesters || {})) {
                    if (!/^[1-8]$/.test(semester) || !Array.isArray(subjects)) continue;
                    for (const subject of subjects) {
                        if (!subject || typeof subject.title !== 'string' || !Array.isArray(subject.links)) continue;
                        for (const link of subject.links) {
                            if (!isValidResourceLink(link)) continue;
                            const resourceResult = await client.query(
                                `INSERT INTO portal_resources
                                    (category, semester, subject_title, link_type, link_label, link_url, visible_to_all_departments)
                                 VALUES ($1, $2, $3, $4, $5, $6, $7)
                                 ON CONFLICT DO NOTHING
                                 RETURNING id`,
                                [category, Number(semester), subject.title, link.type, link.label, link.url, false]
                            );
                            let resourceId = resourceResult.rows[0]?.id;
                            if (!resourceId) {
                                const existing = await client.query(
                                    `SELECT id FROM portal_resources
                                     WHERE category = $1 AND semester = $2
                                       AND LOWER(subject_title) = LOWER($3) AND link_url = $4`,
                                    [category, Number(semester), subject.title, link.url]
                                );
                                resourceId = existing.rows[0]?.id;
                            }
                            if (resourceId) {
                                await client.query(
                                    `INSERT INTO portal_resource_departments (resource_id, department_id)
                                     VALUES ($1, $2) ON CONFLICT DO NOTHING`,
                                    [resourceId, bstDepartmentId]
                                );
                            }
                        }
                    }
                }
            }

            await client.query(
                'INSERT INTO portal_migrations (migration_id) VALUES ($1) ON CONFLICT DO NOTHING',
                [REDIS_IMPORT_ID]
            );
            await client.query('COMMIT');
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    // Active departments and sign-up choices (kept in memory briefly), pending organization requests and their review.
    const { getActiveDepartments, getSignupOrganizationOptions, getPendingOrganizationRequests, reviewOrganizationRequest } = createOrganizationReviewStore({ getPool, memo, memoSeconds: MEMO_SECONDS.departments });

    async function deleteOtherStudentSessions(username, keepToken) {
        sessionCache.clear();
        const result = await getPool().query(
            `DELETE FROM portal_sessions
             WHERE username = $1 AND session_type = 'student' AND token_hash <> $2`,
            [username, hashSessionToken(keepToken || '')]
        );
        return result.rowCount;
    }

    // Admin resource list, edit, switch on / off, delete and department visibility.
    const { getAdminResources, getResourceBatches, getResourcePlacementPage, updateResourceDetails, setResourceActive, deleteResource, updateResourceVisibility } = createResourceAdminStore({ getPool, clearMemo, ensurePlatformSchema, validateVisibility });

    // Retention clean-up, storage report, representative chat clean-up and the database ping.
    const { purgeExpiredData, getStorageReport, clearRepresentativeMessages, pingDatabase } = createMaintenanceStore({ getPool, ensurePlatformSchema, clearMemo });

    // ---- Notifications and security audit trail ----
    // Notifications and workspace messages live in lib/inbox-store.js.
    const { createNotification, getNotifications, countUnreadNotifications, markNotificationsRead, listWorkspaceMessages, countUnreadWorkspaceMessages, markWorkspaceMessagesRead, addWorkspaceMessage, clearWorkspaceMessages } = createInboxStore({ getPool, ensurePlatformSchema });
    const { getStudentAnnouncements, markAnnouncementsRead, getAdminAnnouncements, createAnnouncement, updateAnnouncement, deleteAnnouncement, getAnnouncementSettings, saveAnnouncementSettings, purgeOldAnnouncements, setAnnouncementActive, dismissAnnouncement, getStudentPins, pinStudentResource, unpinStudentResource } = createAnnouncementStore({ getPool, ensurePlatformSchema });
    const { rateResource, getStudentResourceRatings, getResourceRating, recordResourceClick, getResourceAnalytics, getResourceCategories, addResourceCategory, updateResourceCategory, setResourceCategoryActive, deleteResourceCategory, reorderResourceCategories } = createResourceMetaStore({ getPool, ensurePlatformSchema, clearMemo });
    const resourceStudioAnalytics = createResourceStudioAnalyticsStore({ getPool, ensurePlatformSchema });

    // Student resource list, resource save and bulk import (they read the categories, so they come after the resource meta piece).
    const getSharedResources = (department, course) => querySharedResources(getPool(), department, course); const { getPortalDatabase, saveResourceInTransaction, saveResource, bulkSaveResources } = createResourceStore({ getPool, memo, memoSeconds: MEMO_SECONDS.resources, ensureLegacyImport, getResourceCategories, validateVisibility });
    const translationStore = createTranslationStore({ getPool, ensurePlatformSchema, memo, translationSeconds: MEMO_SECONDS.translations, clearMemo, insertSitePhrases: (...args) => insertSitePhrases(...args) });
    const { renameOrganization, getUniversities, addUniversity, setUniversityActive, deleteUniversity, getDepartments, getFaculties, addFaculty, setFacultyActive, deleteFaculty, addDepartment, setDepartmentActive, deleteDepartment } = createOrganizationAdminStore({ getPool });

    // Security audit trail: record an event (and warn Developer when it matters) and read the events.
    const { recordSecurityEvent, getSecurityEvents } = createSecurityEventStore({ getPool, ensurePlatformSchema, createNotification });

    // Platform settings and account limits (they record audit events and notify, so they come after those two).
    const { getSystemSettings, updateSystemSettings, updateAdminUserLimit, updateDeveloperUserLimit, saveStudentPolicy, getUserCapacity } = createSettingsStore({ getPool, ensurePlatformSchema, recordSecurityEvent, createNotification });

    // Developer overview queries (database size, security overview, hacker hall, system counters, account list). They only read.
    const { getDatabaseMetrics, getSecurityOverview, getTrapHall, getSystemOverview, getDeveloperUsers } = createDeveloperOverviewStore({ getPool, ensurePlatformSchema });

    // Admin dashboard counters (they read resource analytics, so they come after the resource pieces).
    const { getAdminDashboardStats } = createAdminDashboardStore({ getPool, ensurePlatformSchema, getResourceAnalytics });

    // Developer console: table export, read-only SQL and the schema for its suggestions.
    const { exportTable, runReadOnlyQuery, getConsoleSchema } = createDeveloperConsoleStore({ getPool, ensurePlatformSchema });

    // Request limits and sign-in throttles (how many tries a device or user gets).
    const { consumeRequestLimit, getAuthThrottle, recordAuthFailure, clearAuthThrottles } = createThrottleStore({ getPool, ensurePlatformSchema });

    // Device blocks and the student login lock-out (they write audit events, so they come after the audit-trail piece).
    const { setDeviceBlocked, isDeviceBlocked, clearAllDeviceBlocks, releaseExpiredAutoLock, recordLoginFailure, clearLoginFailures, approveUserAccount } = createLoginLockStore({ getPool, ensurePlatformSchema, recordSecurityEvent });

    // Developer sign-in challenge queries (the second step: create, check, fail, consume, delete).
    // Admin / developer sign-in details in the database; the .env values are only the default (lib/staff-credentials.js).
    const staffCredentialStore = createStaffCredentialStore({ getPool, ensurePlatformSchema });
    const staffCredentials = createStaffCredentials({ store: staffCredentialStore });

    const { createDeveloperLoginChallenge, verifyDeveloperLoginChallenge, failDeveloperLoginChallenge, isDeveloperLoginChallengeOpen, consumeDeveloperLoginChallenge, deleteDeveloperLoginChallenge } = createDeveloperLoginStore({ getPool, ensurePlatformSchema });

    // Admin user list, enable / disable, soft remove & restore, student pause and return, sign-in history, account deletion.
    const { getAdminUsers, setUserAccountActive, selfDeactivateAccount, reactivateSelfDeactivated, recordStudentLogin, getStudentActivity, deleteUser, removeUserSoft, resetUserState, updateStudentIdentity, updateStudentDetails, moveStudentsToDepartment, setStudentsSemester } = createUserAdminStore({ getPool, ensurePlatformSchema });
    const { getStudentChatBlock, blockStudentChat, unblockStudentChat, listBlockedChatStudents } = createSupportChatBlockStore({ getPool, ensurePlatformSchema });

    // Blocking a student for a while or for good; a blocked e-mail address cannot open a new account.
    const { blockStudent, unblockStudent, releaseExpiredBlock, isEmailBlocked, listOrphanBlockedEmails, unblockEmail } = createStudentBlockStore({ getPool, ensurePlatformSchema });

    // A blocked student can ask for a review; the admin approves (block lifted) or declines.
    const { createAppeal, getPendingAppeals, listAppealUsernames, countPendingAppeals, decideAppeal } = createBlockAppealStore({ getPool, ensurePlatformSchema, unblockStudent, createNotification });

    // A student asks to change the department while the admin's switch says "Approve required"; the admin approves or declines.
    const { requestDepartmentChange, getPendingDepartmentChanges, getDepartmentChangeFor, markDepartmentChangeSeen, decideDepartmentChange } = createDepartmentChangeStore({ getPool, ensurePlatformSchema, getStudentProfile: username => getStudentProfile(username), updateStudentProfile: (username, profile) => updateStudentProfile(username, profile), createNotification });

    // Link health: the last check of each resource link and the students' "this link does not work" reports.
    const { listLinksToCheck, saveLinkStatus, getLinkHealth, reportBrokenLink } = createLinkCheckStore({ getPool, ensurePlatformSchema, createNotification });
    const { listLinkReportTickets, countLinkReportTickets, decideLinkReports, getStudentLinkReportNotices, markLinkReportNoticesRead } = createLinkReportStore({ getPool, ensurePlatformSchema, recordSecurityEvent, createNotification });
    const { findStudentsForImport, applyStudentSemesters } = createStudentImportStore({ getPool, ensurePlatformSchema, recordSecurityEvent });

    // Recycle bin: what an admin deleted stays for 30 days and can be put back.
    const { listTrash, countTrash, restoreTrash, deleteForever: deleteTrashForever, emptyTrash, purgeOldTrash } = createTrashStore({ getPool, ensurePlatformSchema });

    // Student accounts: sign-in lookup, profile, creation with the account limit, password change.
    const { findUser, findUserByUniversityEmail, getStudentProfile, createUser, updateStudentProfile, updateRecoveryEmail, changeStudentPassword } = createStudentAccountStore({ getPool, ensurePlatformSchema, releaseExpiredAutoLock, releaseExpiredBlock, isEmailBlocked, resolveOrganization, isRedisConfigured, redisCommand, legacyUserKey, createNotification, hashSessionToken, clearMemo });

    // ---- Editable public pages (About / Services / Contact): content rows, translator phrases, public counts ----
    const { getSiteContentRow, saveSiteContentRow, insertSitePhrases, deleteSiteContentRow, getSiteContentMeta, getPublicResourceCounts } = createSiteContentStore({ getPool, ensurePlatformSchema });

    // Password reset and email verification queries (one-time tokens).
    const { createPasswordReset, createEmailVerification, deleteEmailVerification, getEmailVerificationUsername, verifyEmail, deletePasswordReset, getPasswordResetUsername, updatePasswordFromReset } = createAccountTokenStore({ getPool, ensurePlatformSchema, hashSessionToken });

    // Sign-in sessions (create, look up, list, remove). The memory is made here because the store also clears it.
    const sessionCache = createSessionCache();
    const { createSession, getSession, getSessionCached, deleteSessionsFor, deleteSession, getStudentSessions, getPanelSessions, deletePanelSessionHash, deleteOtherPanelSessions, deleteStudentSession, deleteStudentSessionHash } = createSessionStore({ getPool, ensurePlatformSchema, hashSessionToken, sessionCache });

    const api = {
        /** Closes the database connections (a clean shutdown, and the tests that drop their database). */
        close: () => database.close(),
        /** The pool of another named connection (DB_CONNECTIONS=...), e.g. the one SUPPORT_CHAT_CONNECTION points to. */
        getConnectionPool: name => database.connection(name).getPool(),
        initialize: async () => {
            await ensurePlatformSchema();
            // The old Upstash import is optional. If it fails (missing BST department, bad Redis URL/token, ...)
            // log the real reason and keep the site / developer console running instead of returning a 500.
            try {
                await ensureLegacyImport();
            } catch (error) {
                console.error('Legacy Redis import skipped because it failed:', error.message);
            }
        },
        getPortalDatabase, getSharedResources,
        getResourceCategories,
        getStudentPins,
        pinStudentResource,
        unpinStudentResource,
        addResourceCategory,
        updateResourceCategory,
        setResourceCategoryActive,
        deleteResourceCategory,
        reorderResourceCategories,
        saveResource,
        getActiveDepartments,
        getSignupOrganizationOptions,
        getPendingOrganizationRequests,
        reviewOrganizationRequest,
        ...translationStore,
        getUniversities,
        addUniversity,
        setUniversityActive,
        deleteUniversity,
        getDepartments,
        getFaculties,
        addFaculty,
        setFacultyActive,
        deleteFaculty,
        addDepartment,
        setDepartmentActive,
        deleteDepartment, renameOrganization,
        getAdminResources,
        getResourceBatches,
        getResourcePlacementPage,
        getAdminDashboardStats,
        getSystemSettings,
        pingDatabase,
        updateSystemSettings,
        runReadOnlyQuery,
        getConsoleSchema,
        updateAdminUserLimit,
        updateDeveloperUserLimit,
        saveStudentPolicy,
        requestDepartmentChange,
        getPendingDepartmentChanges,
        getDepartmentChangeFor,
        markDepartmentChangeSeen,
        decideDepartmentChange,
        getUserCapacity,
        getDatabaseMetrics,
        getSystemOverview,
        getDeveloperUsers,
        createNotification,
        getNotifications,
        countUnreadNotifications,
        markNotificationsRead,
        listWorkspaceMessages,
        countUnreadWorkspaceMessages,
        markWorkspaceMessagesRead,
        addWorkspaceMessage,
        clearWorkspaceMessages,
        purgeExpiredData,
        getStorageReport,
        clearRepresentativeMessages,
        recordSecurityEvent,
        getSecurityEvents,
        clearAllDeviceBlocks,
        deleteSessionsFor,
        consumeRequestLimit,
        getAuthThrottle,
        exportTable,
        recordAuthFailure,
        clearAuthThrottles,
        getSecurityOverview,
        getTrapHall,
        setDeviceBlocked,
        isDeviceBlocked,
        createDeveloperLoginChallenge,
        verifyDeveloperLoginChallenge,
        deleteDeveloperLoginChallenge,
        staffCredentials,
        failDeveloperLoginChallenge,
        isDeveloperLoginChallengeOpen,
        consumeDeveloperLoginChallenge,
        getAdminUsers,
        setUserAccountActive,
        approveUserAccount,
        recordLoginFailure,
        clearLoginFailures,
        deleteUser, removeUserSoft, resetUserState,
        getStudentChatBlock, blockStudentChat, unblockStudentChat, listBlockedChatStudents,
        updateStudentIdentity, updateStudentDetails, moveStudentsToDepartment, setStudentsSemester,
        selfDeactivateAccount,
        blockStudent, unblockStudent, releaseExpiredBlock, isEmailBlocked, listOrphanBlockedEmails, unblockEmail,
        createAppeal, getPendingAppeals, listAppealUsernames, countPendingAppeals, decideAppeal,
        listTrash, countTrash, restoreTrash, deleteTrashForever, emptyTrash, purgeOldTrash,
        listLinksToCheck, saveLinkStatus, getLinkHealth, reportBrokenLink,
        listLinkReportTickets, countLinkReportTickets, decideLinkReports, getStudentLinkReportNotices, markLinkReportNoticesRead,
        findStudentsForImport, applyStudentSemesters,
        reactivateSelfDeactivated,
        recordStudentLogin,
        getStudentActivity,
        updateResourceVisibility,
        updateResourceDetails,
        setResourceActive,
        deleteResource,
        findUser,
        findUserByUniversityEmail,
        getStudentProfile,
        createUser,
        updateStudentProfile,
        updateRecoveryEmail,
        createPasswordReset,
        deletePasswordReset,
        getPasswordResetUsername,
        updatePasswordFromReset,
        changeStudentPassword,
        getSiteContentRow,
        saveSiteContentRow,
        deleteSiteContentRow,
        getSiteContentMeta,
        getPublicResourceCounts,
        createEmailVerification,
        deleteEmailVerification,
        getEmailVerificationUsername,
        verifyEmail,
        createSession,
        getSession, getSessionCached, clearSessionCache: () => sessionCache.clear(),
        getPool, ensurePlatformSchema, clearMemo,
        deleteSession, deleteOtherStudentSessions, getStudentSessions, deleteStudentSession, deleteStudentSessionHash,
        getPanelSessions, deletePanelSessionHash, deleteOtherPanelSessions, rateResource, getStudentResourceRatings, getResourceRating,
        recordResourceClick, getResourceAnalytics, getStudentAnnouncements, markAnnouncementsRead, getAdminAnnouncements,
        ...resourceStudioAnalytics,
        createAnnouncement, updateAnnouncement, deleteAnnouncement, getAnnouncementSettings, saveAnnouncementSettings, purgeOldAnnouncements, setAnnouncementActive, dismissAnnouncement, bulkSaveResources,
        ...createStudentRecentStore({ getPool }),
        ...createStudentNewStore({ getPool }),
        ...createResourceAudienceStore({ getPool, ensurePlatformSchema }),
        ...createSubjectImageStore({ getPool, clearMemo }),
        ...createResourceCoverStore({ getPool, ensurePlatformSchema, clearMemo }),
        ...createRepresentativeStore({ getPool, ensurePlatformSchema, saveResourceInTransaction, clearMemo }),
        ...createModeratorStore({ getPool }),
        ...createDegreeCourseStore({ getPool, ensurePlatformSchema, clearMemo }),
        ...createLecturerStore({ getPool, ensurePlatformSchema, saveResourceInTransaction, clearMemo }),
        ...createMissingPhraseStore({ getPool, ensurePlatformSchema, clearMemo, getEngine: () => database.engine }),
        ...createTranslatorStore({ getPool, ensurePlatformSchema, clearMemo }),
        ...createTranslatorCollaborationStore({ getPool, ensurePlatformSchema }),
        redisCommand
    };

    // Any change to organizations, resources or translations empties the short-lived read cache.
    const CACHE_BREAKERS = [
        'saveResource', 'updateResourceDetails', 'setResourceActive', 'deleteResource', 'updateResourceVisibility', 'changeResourceAudience',
        'saveTranslation', 'deleteTranslation', 'deleteTranslations', 'reviewOrganizationRequest', 'addUniversity', 'setUniversityActive',
        'deleteUniversity', 'addFaculty', 'setFacultyActive', 'deleteFaculty', 'addDepartment', 'setDepartmentActive',
        'deleteDepartment', 'renameOrganization', 'createUser', 'updateStudentProfile'
    ];
    for (const name of CACHE_BREAKERS) {
        const original = api[name];
        api[name] = async (...args) => {
            try { return await original(...args); } finally { clearMemo(); }
        };
    }
    return api;
}

function hashSessionToken(token) {
    return createHash('sha256').update(token).digest('hex');
}

function validateVisibility(visibility) {
    if (!visibility || typeof visibility.all !== 'boolean' || !Array.isArray(visibility.departmentIds)) {
        throw new TypeError('Resource visibility must include an all-departments choice and a department list.');
    }
    if (visibility.adminOnly === true) return [];
    if (visibility.all) return [];
    const ids = [...new Set(visibility.departmentIds.map(Number))];
    // A resource may also be set for a university, a faculty or a degree course (lib/resource-scope.js): then no department is needed.
    if (ids.some(id => !Number.isSafeInteger(id) || id < 1) || (ids.length === 0 && !hasScopes(scopeIdsOf(visibility)))) {
        throw new TypeError('Choose at least one valid active department or degree course for this resource.');
    }
    return ids;
}
