import { maxStudentSemesterCount } from './study-period.js';
import { termLabelOfProfile } from './term-structure.js';
import { PERIOD_PRE, semesterCode } from './library-period.js';

// The numbers of the student dashboard, with no page markup. Moved unchanged out of pages/account.jsx (the two functions only got
// `export`) so the API (api/student.js) and the settings page (the dates of the signed-in devices) share one copy.
export function formatDashboardDate(value, withTime = false) {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return date.toLocaleString('en-GB', {
        timeZone: 'Asia/Colombo', day: 'numeric', month: 'short', year: 'numeric',
        ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {})
    });
}

// True when any category holds something for Pre-academic (library code 9).
const hasPre = (database, categories) => categories.some(category => (database?.[category.slug]?.['9'] || []).length > 0);

export function computeDashboardStats(profile, activity, database, categories) {
    const semester = String(profile.current_semester || 1);
    const safeCategories = Array.isArray(categories) ? categories : [];
    const countLinks = subjects => (Array.isArray(subjects) ? subjects : [])
        .reduce((total, subject) => total + (Array.isArray(subject?.links) ? subject.links.length : 0), 0);
    const categoryStats = safeCategories.map(category => {
        const subjects = database?.[category.slug]?.[semester] || [];
        return {
            id: category.slug,
            label: category.label,
            icon: category.icon,
            ...(category.icon_type ? { icon_type: category.icon_type, icon_value: category.icon_value } : {}),
            subjects: Array.isArray(subjects) ? subjects.length : 0,
            links: countLinks(subjects)
        };
    });
    // The student's configured semesters use storage codes; code 9 remains Pre-academic.
    const periods = Array.from({ length: maxStudentSemesterCount(profile) }, (_, index) => semesterCode(index + 1));
    if (hasPre(database, safeCategories)) periods.push(PERIOD_PRE);
    const bySemester = periods.map(number => ({ number, key: String(number) })).map(({ number, key }) => {
        const subjects = safeCategories.reduce((total, category) => {
            const rows = database?.[category.slug]?.[key];
            return total + (Array.isArray(rows) ? rows.length : 0);
        }, 0);
        return { semester: number, subjects };
    });
    const profileFields = [profile.display_name, profile.telephone, profile.date_of_birth, profile.gender,
        profile.university_index_no, profile.current_semester, profile.department_id];
    const filled = profileFields.filter(value => value !== null && value !== undefined && String(value).trim() !== '').length;
    const created = activity?.created_at ? new Date(activity.created_at) : null;
    return {
        semester,
        categories: categoryStats,
        bySemester,
        totalThisSemester: categoryStats.reduce((total, item) => total + item.subjects, 0),
        linksThisSemester: categoryStats.reduce((total, item) => total + item.links, 0),
        profilePercent: Math.round((filled / profileFields.length) * 100),
        memberDays: created ? Math.max(0, Math.floor((Date.now() - created.getTime()) / 86400000)) : 0,
        memberSince: formatDashboardDate(activity?.created_at),
        lastLogin: formatDashboardDate(activity?.previous_login_at, true),
        loginCount: Number(activity?.login_count || 0)
    };
}

// What GET /api/student/dashboard answers: plain text and numbers only.
export function buildDashboard(profile, activity, database, categories, recent = [], whatsNew = []) {
    const stats = computeDashboardStats(profile, activity, database, categories);
    const text = value => (value === null || value === undefined ? '' : String(value));
    return {
        name: text(profile.display_name || profile.username),
        semester: stats.semester,
        ...(termLabelOfProfile(profile) === 'Semester' ? {} : { termLabel: termLabelOfProfile(profile) }),
        department: text(profile.department),
        faculty: text(profile.faculty),
        university: text(profile.university),
        stats: {
            memberDays: stats.memberDays,
            memberSince: text(stats.memberSince),
            loginCount: stats.loginCount,
            lastLogin: text(stats.lastLogin),
            subjectsThisSemester: stats.totalThisSemester,
            linksThisSemester: stats.linksThisSemester,
            profilePercent: stats.profilePercent
        },
        categories: stats.categories.map(item => ({ slug: text(item.id), label: text(item.label), icon: text(item.icon || '•'), ...(item.icon_type ? { icon_type: item.icon_type, icon_value: item.icon_value } : {}), subjects: item.subjects, links: item.links })),
        bySemester: stats.bySemester,
        // "Continue where you left off" (S-10): the last three resources this student opened, newest first.
        recent: (Array.isArray(recent) ? recent : []).slice(0, 3).map(item => ({
            resourceId: Number(item.resource_id),
            label: text(item.link_label || item.subject_title || 'Resource'),
            subject: text(item.subject_title),
            url: text(item.link_url),
            category: text(item.category_label || item.category || 'Other'),
            icon: text(item.category_icon || '★'),
            ...(item.icon_type ? { icon_type: item.icon_type, icon_value: item.icon_value } : {}),
            openedAt: item.clicked_at && !Number.isNaN(new Date(item.clicked_at).getTime()) ? new Date(item.clicked_at).toISOString() : ''
        })),
        // "What's new": the newest links added in the last 30 days that this student may see, newest first (at most six).
        whatsNew: (Array.isArray(whatsNew) ? whatsNew : []).slice(0, 6).map(item => ({
            resourceId: Number(item.resource_id),
            label: text(item.link_label || item.subject_title || 'Resource'),
            subject: text(item.subject_title),
            url: text(item.link_url),
            category: text(item.category_label || item.category || 'Other'),
            categorySlug: text(item.category),
            semester: item.semester === null || item.semester === undefined || Number.isNaN(Number(item.semester)) ? null : Number(item.semester),
            icon: text(item.category_icon || '★'),
            ...(item.icon_type ? { icon_type: item.icon_type, icon_value: item.icon_value } : {}),
            addedAt: item.created_at && !Number.isNaN(new Date(item.created_at).getTime()) ? new Date(item.created_at).toISOString() : ''
        }))
    };
}
