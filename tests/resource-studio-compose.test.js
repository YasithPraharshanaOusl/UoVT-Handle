import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { academicOptions, readComposition } from '../lib/studio-create-data.js';
import { existingResource } from '../lib/studio-link-check.js';
import { STUDIO_PICTURES, readSubjectImage } from '../lib/subject-image.js';
import { composerPage } from '../lib/studio-create.js';
import { createResourceStore } from '../lib/resource-store.js';

const nodes = await academicOptions({
    query: async () => ({
        rows: [1, 2].map((n) => ({
            uid: n,
            uname: 'University ' + n,
            fid: n,
            fname: 'Science',
            did: n,
            dname: 'Computing',
            cid: n,
            cname: 'BSc IT',
            duration_years: 4,
            semesters_per_year: n === 1 ? 2 : 3,
            term_label: n === 1 ? 'Semester' : 'Trimester'
        }))
    })
});
const catalog = {
    placements: true,
    categories: [{ slug: 'video' }],
    nodes,
    lecturers: [{ id: 10, department: 1, course: 1 }]
};
const input = {
    title: 'Mechanics',
    url: 'https://youtu.be/AbCd1234567',
    label: 'Watch',
    linkType: 'default',
    category: 'video',
    mode: 'selected',
    hidden: false,
    period: 1,
    rows: [
        { key: 'c:1', period: 1 },
        { key: 'c:2', period: 3 }
    ]
};
const parse = (changes, options) => readComposition({ ...input, ...changes }, { ...catalog, ...options });

test('same-name degrees get distinct placements with their own calendars, never redundant direct grants', () => {
    const result = parse({ description: 'Lecture 04' });
    assert.deepEqual(result.visibility.degreeCourseIds, []);
    assert.equal(result.resource.description, 'Lecture 04');
    assert.equal(result.resource.link.type, 'yt');
    assert.deepEqual(
        result.placements.map((p) => [p.departmentId, p.degreeCourseId, p.studyYear, p.semester]),
        [
            ['1', '1', 1, 1],
            ['2', '2', 1, 3]
        ]
    );
    assert.equal(parse({ rows: [{ key: 'c:2', period: 9 }] }).period, 10);
    assert.equal(parse({ rows: [input.rows[0], { key: 'c:1', period: 2 }] }).placements.length, 2);
    assert.ok(parse({ rows: [input.rows[0], input.rows[0]] }).error);
});

test('use existing direct scopes for common, broad, admin and flag-off access', () => {
    const broad = parse({
        rows: [
            { key: 'u:1', period: 'common' },
            { key: 'f:2', period: 'common' }
        ]
    });
    assert.equal(broad.period, 0);
    assert.deepEqual(broad.visibility.universityIds, [1]);
    assert.deepEqual(broad.visibility.facultyIds, [2]);
    const off = parse(
        {
            rows: [
                { key: 'd:1', period: 'pre' },
                { key: 'c:2', period: 'pre' }
            ]
        },
        { placements: false }
    );
    assert.equal(off.period, 9);
    assert.deepEqual(off.visibility.departmentIds, [1]);
    assert.deepEqual(off.visibility.degreeCourseIds, [2]);
    assert.equal(off.placements.length, 0);
    assert.ok(parse({}, { placements: false }).error);
    assert.equal(parse({ mode: 'admin', rows: [] }).visibility.adminOnly, true);
    assert.equal(parse({ mode: 'all', rows: [] }).visibility.all, true);
});

test('reject stale, overlapping, out-of-range, malformed or mismatched teaching selections', () => {
    for (const rows of [
        [],
        [null],
        [{ key: 'c:99', period: 2 }],
        [{ key: 'c:1', period: 9 }],
        [{ key: 'u:1', period: 1 }, input.rows[0]],
        [{ key: 'c:2', period: 1, assignmentId: 10 }],
        [{ key: 'c:2', period: 'common', subject: 'Test' }],
        [input.rows[0], { key: 'c:1', period: 'pre' }],
        Array(101).fill(input.rows[0])
    ])
        assert.ok(parse({ rows }).error);
    for (const bad of [
        { url: 'javascript:alert(1)' },
        { image: 'https://user:pass@example.org/x' },
        { category: 'inactive' },
        { mode: 'all' },
        { hidden: 'false' },
        { description: 'x'.repeat(601) }
    ])
        assert.ok(parse(bad).error);
    assert.equal(parse({ rows: [{ key: 'c:1', period: 2, assignmentId: 10 }] }).placements[0].assignmentId, 10);
});

test('editor data cannot close the JSON script and the nine cover choices all resolve', async () => {
    const marker = '</script><img src=x>';
    assert.ok(!composerPage({ by: marker }).includes(marker));
    assert.equal(STUDIO_PICTURES.length, 9);
    for (const { value } of STUDIO_PICTURES) {
        assert.equal(readSubjectImage(value).value, value);
        assert.ok((await readFile(new URL('../pages' + value, import.meta.url))).length > 0);
    }
    assert.equal(readSubjectImage('/subject-images/unknown.svg').ok, false);
});

test('a timestamp or alternate YouTube address cannot overwrite existing grants', async () => {
    const client = {
        query: async () => ({ rows: [{ id: 91, link_url: 'https://www.youtube.com/watch?v=AbCd1234567&t=17' }] })
    };
    assert.equal((await existingResource(client, input.url)).id, 91);
    assert.equal(await existingResource(client, 'https://youtu.be/AbCd1234568'), undefined);
});

test('a failed manual cover or visibility write rolls back resource and access', async () => {
    const statements = [];
    const client = {
        release() {},
        async query(sql, params) {
            statements.push(sql);
            if (sql.includes('INSERT INTO portal_resources')) return { rows: [{ id: 98 }] };
            if (sql.startsWith('UPDATE portal_resources')) {
                assert.deepEqual(params, [98, false, STUDIO_PICTURES[0].value]);
                throw new Error('Cover write failed');
            }
            return { rows: [] };
        }
    };
    const store = createResourceStore({
        getPool: () => ({ connect: async () => client }),
        ensureLegacyImport: async () => {},
        validateVisibility: () => []
    });
    const data = parse({ mode: 'all', rows: [], hidden: true, image: STUDIO_PICTURES[0].value });
    await assert.rejects(
        store.saveResource(data.category, data.period, data.resource, data.visibility, {
            createOnly: true,
            studio: data.studio
        }),
        /Cover write failed/
    );
    assert.equal(statements.at(-1), 'ROLLBACK');
    assert.ok(!statements.includes('COMMIT'));
});
