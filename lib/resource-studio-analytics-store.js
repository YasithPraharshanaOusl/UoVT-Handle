// Bounded, aggregate-only reads for Resource Studio analytics.
const PLATFORM_TYPES = new Set(['yt', 'drive', 'telegram', 'whatsapp', 'default']);
const COLOMBO_OFFSET_SECONDS = 5.5 * 60 * 60;
const SORTS = Object.freeze({
    clicks: 'COALESCE(activity.clicks, 0) DESC, COALESCE(activity.students, 0) DESC',
    likes: 'COALESCE(votes.likes, 0) DESC, COALESCE(activity.clicks, 0) DESC',
    students: 'COALESCE(activity.students, 0) DESC, COALESCE(activity.clicks, 0) DESC'
});
const idOf = value => /^[1-9]\d{0,17}$/.test(String(value ?? '')) ? String(value) : null;

function buildResourceFilter(filters = {}) {
    const values = [];
    const where = ['resource.active = TRUE', 'COALESCE(resource.admin_only, FALSE) = FALSE'];
    const bind = value => {
        values.push(value);
        return `$${values.length}`;
    };
    const academicIds = {
        universities: Array.isArray(filters.universityIds) ? [...new Set(filters.universityIds.map(idOf).filter(Boolean))].slice(0, 20) : [],
        faculty: idOf(filters.facultyId),
        department: idOf(filters.departmentId),
        degree: idOf(filters.degreeId)
    };
    const hasAcademic = academicIds.universities.length || academicIds.faculty || academicIds.department || academicIds.degree;
    let semesterParam = '';

    if (filters.category) where.push(`resource.category = ${bind(filters.category)}`);
    if (filters.platform) where.push(`resource.link_type = ${bind(filters.platform)}`);

    if (filters.semester !== null && filters.semester !== undefined && filters.semester !== '') {
        const semester = Number(filters.semester);
        if (!Number.isInteger(semester) || semester < 0 || semester > 25) throw new TypeError('Invalid analytics semester.');
        semesterParam = bind(semester);
        const placementsEnabled = process.env.RESOURCE_PLACEMENTS === 'on';
        const placementExists = `EXISTS (SELECT 1 FROM portal_resource_placements AS placement
            WHERE placement.resource_id = resource.id AND placement.semester = ${semesterParam})`;
        if (hasAcademic) {
            // A placement must belong to the selected academic group; resource-level semester data is applied
            // together with that group's own access assignment below.
            filters = { ...filters, semesterFilter: semesterParam };
        } else {
            where.push(placementsEnabled
                ? `(resource.semester = ${semesterParam} OR ${placementExists})`
                : `resource.semester = ${semesterParam}`);
        }
    }

    if (hasAcademic) {
        const targets = [];
        if (academicIds.universities.length) {
            targets.push(`target_university.id IN (${academicIds.universities.map(id => bind(id)).join(', ')})`);
        }
        if (academicIds.faculty) targets.push(`target_faculty.id = ${bind(academicIds.faculty)}`);
        if (academicIds.department) targets.push(`target_department.id = ${bind(academicIds.department)}`);
        if (academicIds.degree) {
            targets.push(`EXISTS (SELECT 1 FROM portal_degree_courses AS chosen_degree
                WHERE chosen_degree.id = ${bind(academicIds.degree)} AND chosen_degree.department_id = target_department.id)`);
        }

        const degreeScope = `EXISTS (SELECT 1 FROM portal_resource_scopes AS scope
            JOIN portal_degree_courses AS scoped_degree ON scoped_degree.id = scope.degree_course_id
            WHERE scope.resource_id = resource.id AND scoped_degree.department_id = target_department.id
            ${academicIds.degree ? `AND scoped_degree.id = ${bind(academicIds.degree)}` : ''})`;
        const scopeAccess = `EXISTS (SELECT 1 FROM portal_resource_scopes AS scope
            WHERE scope.resource_id = resource.id
              AND (scope.university_id = target_university.id OR scope.faculty_id = target_faculty.id))
            OR ${degreeScope}`;
        const departmentAccess = `EXISTS (SELECT 1 FROM portal_resource_departments AS access
            WHERE access.resource_id = resource.id AND access.department_id = target_department.id)`;
        const placementAccess = process.env.RESOURCE_PLACEMENTS === 'on'
            ? `EXISTS (SELECT 1 FROM portal_resource_placements AS placement
                WHERE placement.resource_id = resource.id AND placement.department_id = target_department.id
                ${academicIds.degree ? `AND (placement.degree_course_id IS NULL OR placement.degree_course_id = ${bind(academicIds.degree)})` : ''}
                ${filters.semesterFilter ? `AND placement.semester = ${filters.semesterFilter}` : ''})`
            : 'FALSE';
        const resourcePeriod = filters.semesterFilter ? `resource.semester = ${filters.semesterFilter}` : 'TRUE';
        where.push(`EXISTS (
            SELECT 1 FROM portal_departments AS target_department
            JOIN portal_faculties AS target_faculty ON target_faculty.id = target_department.faculty_id
            JOIN portal_universities AS target_university ON target_university.id = target_faculty.university_id
            WHERE ${targets.join(' AND ')}
              AND target_university.active = TRUE AND target_faculty.active = TRUE AND target_department.active = TRUE
              AND (
                ((${resourcePeriod}) AND (resource.visible_to_all_departments = TRUE OR (${scopeAccess}) OR ${departmentAccess}))
                OR ${placementAccess}
              )
        )`);
    }

    return {
        cte: `WITH filtered_resources AS (
            SELECT resource.id, resource.subject_title, resource.link_label, resource.link_url, resource.category, resource.link_type,
                   resource.semester, resource.study_year, resource.created_at, resource.subject_image_url,
                   resource.link_status, resource.cover_status
            FROM portal_resources AS resource
            WHERE ${where.join(' AND ')}
        )`,
        values
    };
}

function buildStudentScope(filters = {}, offset = 0) {
    const values = [];
    const slots = { universities: [], faculty: '', department: '', degree: '' };
    const bind = value => {
        values.push(value);
        return `$${offset + values.length}`;
    };
    const universityIds = Array.isArray(filters.universityIds) ? [...new Set(filters.universityIds.map(idOf).filter(Boolean))].slice(0, 20) : [];
    for (const universityId of universityIds) slots.universities.push(bind(universityId));
    for (const key of ['facultyId', 'departmentId', 'degreeId']) {
        const value = idOf(filters[key]);
        if (value) slots[{ facultyId: 'faculty', departmentId: 'department', degreeId: 'degree' }[key]] = bind(value);
    }
    const hasAcademic = universityIds.length || slots.faculty || slots.department || slots.degree;
    const eligible = username => `EXISTS (
        SELECT 1 FROM portal_users AS student
        LEFT JOIN portal_departments AS student_department ON student_department.id = student.department_id
        LEFT JOIN portal_faculties AS student_faculty ON student_faculty.id = student_department.faculty_id
        WHERE student.username = ${username}
          AND student.account_active = TRUE AND student.account_approved = TRUE
          ${slots.universities.length ? `AND student.university_id IN (${slots.universities.join(', ')})` : ''}
          ${slots.faculty ? `AND student_faculty.id = ${slots.faculty}` : ''}
          ${slots.department ? `AND student.department_id = ${slots.department}` : ''}
          ${slots.degree ? `AND student.degree_course_id = ${slots.degree}` : ''}
    )`;
    return {
        values,
        hasAcademic: Boolean(hasAcademic),
        forEvent: username => hasAcademic ? eligible(username) : 'TRUE',
        forStudentCount: username => eligible(username),
        forVotes: username => hasAcademic ? eligible(username) : 'TRUE'
    };
}

function assertRange({ start, end, previousStart }) {
    for (const value of [start, end, previousStart]) {
        if (!(value instanceof Date) || !Number.isFinite(value.getTime())) throw new TypeError('Invalid analytics date range.');
    }
    if (previousStart >= start || start >= end) throw new TypeError('Invalid analytics date range.');
}

export function createResourceStudioAnalyticsStore({ getPool, ensurePlatformSchema }) {
    async function getResourceStudioAnalytics({ filters = {}, start, end, previousStart, sort = 'clicks' } = {}) {
        assertRange({ start, end, previousStart });
        if (!Object.hasOwn(SORTS, sort)) throw new TypeError('Invalid analytics sort.');
        await ensurePlatformSchema();
        const base = buildResourceFilter(filters);
        const cohort = buildStudentScope(filters, base.values.length);
        const values = [...base.values, ...cohort.values];
        const params = extra => [...values, ...extra];
        const index = offset => `$${values.length + offset}`;
        const currentStart = index(1);
        const currentEnd = index(2);
        const previousStartParam = index(3);
        const eventScope = cohort.forEvent('click.username');
        const studentScope = cohort.forStudentCount('click.username');
        const voteScope = cohort.forVotes('vote.username');

        const metricSql = `${base.cte}
            SELECT
                (SELECT COUNT(*) FROM filtered_resources) AS resources,
                (SELECT COUNT(*) FROM filtered_resources
                 WHERE created_at >= ${currentStart} AND created_at < ${currentEnd}) AS added_resources,
                (SELECT COUNT(*) FROM filtered_resources
                 WHERE created_at >= ${previousStartParam} AND created_at < ${currentStart}) AS previous_added_resources,
                (SELECT COUNT(*) FROM portal_resource_feedback AS vote
                 JOIN filtered_resources AS resource ON resource.id = vote.resource_id
                 WHERE vote.helpful = TRUE AND ${voteScope}) AS likes,
                (SELECT COUNT(*) FROM portal_resource_clicks AS click
                 JOIN filtered_resources AS resource ON resource.id = click.resource_id
                 WHERE click.clicked_at >= ${currentStart} AND click.clicked_at < ${currentEnd}
                   AND ${eventScope}) AS clicks,
                (SELECT COUNT(DISTINCT click.username) FROM portal_resource_clicks AS click
                 JOIN filtered_resources AS resource ON resource.id = click.resource_id
                 WHERE click.clicked_at >= ${currentStart} AND click.clicked_at < ${currentEnd}
                   AND ${studentScope}) AS students,
                (SELECT COUNT(*) FROM portal_resource_clicks AS click
                 JOIN filtered_resources AS resource ON resource.id = click.resource_id
                 WHERE click.clicked_at >= ${previousStartParam} AND click.clicked_at < ${currentStart}
                   AND ${eventScope}) AS previous_clicks,
                (SELECT COUNT(DISTINCT click.username) FROM portal_resource_clicks AS click
                 JOIN filtered_resources AS resource ON resource.id = click.resource_id
                 WHERE click.clicked_at >= ${previousStartParam} AND click.clicked_at < ${currentStart}
                   AND ${studentScope}) AS previous_students,
                (SELECT COUNT(DISTINCT report.resource_id) FROM portal_link_reports AS report
                 JOIN filtered_resources AS resource ON resource.id = report.resource_id
                 WHERE report.status = 'open') AS new_reports,
                (SELECT COUNT(DISTINCT report.resource_id) FROM portal_link_reports AS report
                 JOIN filtered_resources AS resource ON resource.id = report.resource_id
                 WHERE report.status = 'reviewing') AS reviewing_reports,
                (SELECT COUNT(*) FROM filtered_resources WHERE link_status = 'broken') AS broken_links,
                (SELECT COUNT(*) FROM filtered_resources
                 WHERE COALESCE(subject_image_url, '') = ''
                   AND COALESCE(cover_status, 'pending') = 'pending') AS missing_covers,
                (SELECT COUNT(*) FROM filtered_resources AS resource
                 JOIN (SELECT link_url FROM portal_resources GROUP BY link_url HAVING COUNT(*) > 1) AS duplicate_url
                   ON duplicate_url.link_url = resource.link_url) AS duplicates`;

        const seriesSql = `${base.cte}
            SELECT FLOOR((EXTRACT(EPOCH FROM click.clicked_at) + ${COLOMBO_OFFSET_SECONDS}) / 86400)::BIGINT AS day,
                COUNT(*) FILTER (WHERE click.clicked_at >= ${currentStart} AND click.clicked_at < ${currentEnd} AND ${eventScope}) AS clicks,
                COUNT(DISTINCT click.username) FILTER (WHERE click.clicked_at >= ${currentStart} AND click.clicked_at < ${currentEnd} AND ${studentScope}) AS students,
                COUNT(*) FILTER (WHERE click.clicked_at >= ${previousStartParam} AND click.clicked_at < ${currentStart} AND ${eventScope}) AS previous_clicks,
                COUNT(DISTINCT click.username) FILTER (WHERE click.clicked_at >= ${previousStartParam} AND click.clicked_at < ${currentStart} AND ${studentScope}) AS previous_students
            FROM portal_resource_clicks AS click
            JOIN filtered_resources AS resource ON resource.id = click.resource_id
            WHERE click.clicked_at >= ${previousStartParam} AND click.clicked_at < ${currentEnd}
            GROUP BY day ORDER BY day`;

        const resourceSeriesSql = `${base.cte}
            SELECT FLOOR((EXTRACT(EPOCH FROM resource.created_at) + ${COLOMBO_OFFSET_SECONDS}) / 86400)::BIGINT AS day,
                COUNT(*) FILTER (WHERE resource.created_at >= ${currentStart} AND resource.created_at < ${currentEnd}) AS added,
                COUNT(*) FILTER (WHERE resource.created_at >= ${previousStartParam} AND resource.created_at < ${currentStart}) AS previous_added
            FROM filtered_resources AS resource
            WHERE resource.created_at >= ${previousStartParam} AND resource.created_at < ${currentEnd}
            GROUP BY day ORDER BY day`;

        const breakdownSql = `${base.cte}
            SELECT 'category' AS kind, resource.category AS value, COALESCE(category.label, resource.category) AS label,
                   COUNT(*) AS resources, 0 AS clicks
            FROM filtered_resources AS resource
            LEFT JOIN portal_resource_categories AS category ON category.slug = resource.category
            GROUP BY resource.category, category.label
            UNION ALL
            SELECT 'platform' AS kind, resource.link_type AS value, resource.link_type AS label,
                   COUNT(DISTINCT resource.id) AS resources, COUNT(click.id) AS clicks
            FROM filtered_resources AS resource
            LEFT JOIN portal_resource_clicks AS click
              ON click.resource_id = resource.id AND click.clicked_at >= ${currentStart} AND click.clicked_at < ${currentEnd}
                 AND ${eventScope}
            GROUP BY resource.link_type`;

        const leadersSql = `${base.cte},
            activity AS (
                SELECT click.resource_id,
                    COUNT(*) FILTER (WHERE click.clicked_at >= ${currentStart} AND click.clicked_at < ${currentEnd} AND ${eventScope}) AS clicks,
                    COUNT(*) FILTER (WHERE click.clicked_at >= ${previousStartParam} AND click.clicked_at < ${currentStart} AND ${eventScope}) AS previous_clicks,
                    COUNT(DISTINCT click.username) FILTER (WHERE click.clicked_at >= ${currentStart} AND click.clicked_at < ${currentEnd} AND ${studentScope}) AS students
                FROM portal_resource_clicks AS click
                JOIN filtered_resources AS resource ON resource.id = click.resource_id
                WHERE click.clicked_at >= ${previousStartParam} AND click.clicked_at < ${currentEnd}
                  AND ${eventScope}
                GROUP BY click.resource_id
            ),
            votes AS (
                SELECT vote.resource_id, COUNT(*) FILTER (                WHERE vote.helpful = TRUE AND ${voteScope}) AS likes
                FROM portal_resource_feedback AS vote
                JOIN filtered_resources AS resource ON resource.id = vote.resource_id
                GROUP BY vote.resource_id
            )
            SELECT resource.id::TEXT AS id, resource.subject_title AS title, resource.link_label AS label,
                   resource.category, resource.link_type AS platform, resource.semester, resource.study_year,
                   COALESCE(activity.clicks, 0) AS clicks, COALESCE(activity.previous_clicks, 0) AS previous_clicks,
                   COALESCE(activity.students, 0) AS students, COALESCE(votes.likes, 0) AS likes
            FROM filtered_resources AS resource
            LEFT JOIN activity ON activity.resource_id = resource.id
            LEFT JOIN votes ON votes.resource_id = resource.id
            ORDER BY ${SORTS[sort]}, resource.id
            LIMIT 10`;

        const query = (sql, args) => getPool().query(sql, args);
        const [metrics, series, resourceSeries, breakdown, leaders] = await Promise.all([
            query(metricSql, params([start, end, previousStart])),
            query(seriesSql, params([start, end, previousStart])),
            query(resourceSeriesSql, params([start, end, previousStart])),
            query(breakdownSql, params([start, end])),
            query(leadersSql, params([start, end, previousStart]))
        ]);
        const byKind = { category: [], platform: [] };
        for (const row of breakdown.rows) {
            if (Object.hasOwn(byKind, row.kind)) byKind[row.kind].push(row);
        }
        return {
            metrics: metrics.rows[0] || {},
            series: series.rows,
            resourceSeries: resourceSeries.rows,
            categories: byKind.category,
            platforms: byKind.platform,
            leaders: leaders.rows
        };
    }

    async function getResourceStudioFilterOptions() {
        await ensurePlatformSchema();
        const pool = getPool();
        const resourceQuery = `SELECT 'platform' AS kind, link_type AS value
            FROM portal_resources WHERE active = TRUE AND COALESCE(admin_only, FALSE) = FALSE
            GROUP BY link_type
            UNION ALL
            SELECT 'semester' AS kind, semester::TEXT AS value
            FROM portal_resources WHERE active = TRUE AND semester IS NOT NULL GROUP BY semester`;
        const [resourceOptions, placementOptions] = await Promise.all([
            pool.query(resourceQuery),
            process.env.RESOURCE_PLACEMENTS === 'on'
                ? pool.query(`SELECT semester::TEXT AS value FROM portal_resource_placements GROUP BY semester`)
                : Promise.resolve({ rows: [] })
        ]);
        const platforms = new Set();
        const semesters = new Set();
        for (const row of resourceOptions.rows) {
            if (row.kind === 'platform' && PLATFORM_TYPES.has(row.value)) platforms.add(row.value);
            if (row.kind === 'semester' && /^\d{1,2}$/.test(String(row.value))) semesters.add(Number(row.value));
        }
        for (const row of placementOptions.rows) {
            if (/^\d{1,2}$/.test(String(row.value))) semesters.add(Number(row.value));
        }
        return { platforms: [...platforms], semesters: [...semesters].sort((a, b) => a - b) };
    }

    return { getResourceStudioAnalytics, getResourceStudioFilterOptions };
}
