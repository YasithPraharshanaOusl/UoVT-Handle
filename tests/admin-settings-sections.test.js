// The Organisation area (six pages) and the two content pages next to it (Document categories, Resource links) share one handler.
import test from 'node:test';
import assert from 'node:assert/strict';
import { settingsSectionOf, SETTINGS_SECTIONS } from '../lib/admin-settings-sections.js';
import { AREAS, sectionTabs } from '../lib/admin-sections.js';
import { ADMIN_LINKS } from '../lib/admin-ui.js';

test('each address word picks one part; the old address shows the overview', () => {
    for (const [slug, item] of Object.entries(SETTINGS_SECTIONS)) {
        const where = settingsSectionOf(slug);
        assert.equal(where.id, item.id);
        assert.equal(where.path, `/team/admin/${slug}`);
    }
    assert.equal(settingsSectionOf(undefined).id, 'all');
    assert.equal(settingsSectionOf('settings').path, '/team/admin/settings');
    assert.equal(settingsSectionOf('__proto__').id, 'all');
});

test('the tab menu of the Organisation area links its six pages and marks the current one', () => {
    const slugs = Object.entries(SETTINGS_SECTIONS).filter(([, item]) => item.area === 'organization').map(([slug]) => slug);
    assert.equal(slugs.length, 6);
    const html = sectionTabs('organization', 'degrees', { requests: 3 });
    for (const slug of slugs) assert.ok(html.includes(`href="/team/admin/${slug}"`), slug);
    assert.equal(html.split('aria-current="page"').length - 1, 1);
    assert.ok(!html.includes('data-no-loading'));
    const quickTabs = sectionTabs('resources', 'import', {}, { noLoading: true });
    assert.equal((quickTabs.match(/data-no-loading/g) || []).length, 2);
    assert.ok(AREAS.organization && AREAS.students, 'both areas are defined');
});

test('the side menu has one entry for each page, and the content pages have their own address in it', () => {
    for (const [slug, item] of Object.entries(SETTINGS_SECTIONS)) {
        const link = ADMIN_LINKS.find(entry => entry.id === item.nav);
        assert.ok(link, slug);
        if (!item.area || slug === 'organization') assert.equal(link.href, `/team/admin/${slug}`, slug);
    }
});
