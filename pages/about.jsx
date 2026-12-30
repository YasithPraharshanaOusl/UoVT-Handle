// About page: only the frame. The text comes from GET /api/site-content (set in Admin > Site pages, built by lib/site-content.js); pages/js/site-main.js fills it in.
import { applyPublicCache } from '../lib/public-cache.js';
import { pageTitle } from '../lib/ui-config.js';

const platforms = [
 ['ULLMS','Academic resource hub','Organised learning links, notes, videos and past papers','Students seeking supplementary resources','<a href="/services">Explore services</a>'],
 ['Moodle','Learning management system','Courses, assignments, quizzes and gradebook','Institutions managing formal learning','<a href="https://moodle.org/">Moodle</a>'],
 ['Canvas LMS','Learning management system','Course content, assignments and grading','Schools and universities','<a href="https://www.instructure.com/canvas">Canvas</a>'],
 ['Google Classroom','Classroom management','Assignments, materials and classroom communication','Teachers and classes','<a href="https://edu.google.com/workspace-for-education/products/classroom/">Google Classroom</a>'],
 ['Open edX','Online course platform','Structured online courses, assessments and progress','Online course providers','<a href="https://openedx.org/">Open edX</a>'],
 ['Blackboard','Learning management system','Course delivery, assessments and grading','Educational institutions','<a href="https://www.anthology.com/">Anthology</a>']
];
const featureGroups = [["Learning resources",["Lecture notes and documents","111111"],["External resource links","111111"],["Video learning materials","111111"],["Search and browse academic resources","111?11"]],["Academic organisation",["Course or subject grouping","111111"],["Semester-based resource browsing","1?????"],["Peer-led resource collections","1?????"]],["Teaching and assessment",["Assignment submission","?11111"],["Quizzes and assessments","?11p11"],["Gradebook","?11111"],["Activity completion tracking","?11?11"]],["Management and access",["User roles and permissions","111111"],["Resource publishing","111111"],["Bulk resource import","1pp?pp"],["Scheduled content availability","?11111"],["Learning progress reports","?11p11"]],["Student experience",["Mobile web access","111111"],["Sinhala interface option","1p????"],["Resource likes and bookmarks","1?????"]]];
const states = { '1': ['✓','Available'], p: ['◐','Limited or configuration dependent'], '?': ['?','Not verified'], '0': ['—','Not available'] };
const extendedGroups = [["Resource operations",["Automatic URL type detection","1?????"],["Resource cover management","1?????"],["Duplicate link checks","1?????"],["Bulk import validation preview","1?????"],["Student card preview before publishing","1?????"]],["Platform administration",["Dedicated translator workspace","1?????"],["Translation review and publication","1?????"],["Department representative roles","1?????"],["Student support ticket workflow","1?????"],["Seasonal interface themes","1?????"]],["Formal learning capabilities",["Course authoring","?11111"],["Assessment feedback","?11111"],["Course completion certificates","?pp?1p"],["Question banks","?11?11"],["Rubrics","?111?1"]]];
function featureMatrix(groups = featureGroups) {
 return groups.map(([group,...features]) => '<tbody><tr class="compare-group"><th colspan="7" scope="colgroup"><span>'+group+'</span></th></tr>'+features.map(([label,values])=>'<tr><th scope="row">'+label+'</th>'+Array.from(values,v=>{const [symbol,meaning]=states[v];return '<td><span class="compare-status" data-status="'+v+'" aria-label="'+meaning+'" title="'+meaning+'">'+symbol+'</span></td>';}).join('')+'</tr>').join('')+'</tbody>').join('');
}

const columns = platforms.map(([name,type,summary,,link]) => '<th scope="col" title="'+summary+'">'+link.replace(/>[^<]*<\/a>/, '>'+name+'</a>').replace('>Explore services</a>', '>'+name+'</a>')+'<small class="compare-tag">'+type+'</small></th>').join('');

export default async function(req, res) {
    applyPublicCache(req, res);
    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="description" content="University Learning Links Management Space (ULLMS) — an independent academic learning platform created by Yasith Praharshana at YP Creation Studio.">
    <title>${pageTitle('About ULLMS')}</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/content.css" rel="stylesheet">
    <link href="/css/banners.css" rel="stylesheet">
    <link href="/css/compare.css" rel="stylesheet">
    <link href="/css/about.css" rel="stylesheet">
</head>
<body>
    <nav.comp></nav.comp>
    <main id="siteMain" data-site-page="about" aria-busy="true"><p class="site-main-status" role="status">Loading…</p><noscript><p>This page needs JavaScript to show its text.</p></noscript></main>
<section id="platform-comparison" class="platform-compare" data-platform-comparison aria-labelledby="comparison-title">
<div class="compare-head"><h2 id="comparison-title">Compare learning platforms</h2>
<div class="compare-legend">${Object.entries(states).filter(([key])=>key!=='0').map(([key,[symbol,meaning]])=>'<span><span class="compare-status" data-status="'+key+'" aria-hidden="true">'+symbol+'</span> '+meaning+'</span>').join('')}</div></div>
<p>ULLMS is an independent academic learning links and resource platform, designed to complement formal learning systems rather than replace them. For course delivery, graded assessments and academic records, use your institution's learning management system.</p>
<div id="feature-comparison" class="compare-table" tabindex="0" role="region" aria-label="Feature comparison matrix">
<table><caption>Indicative feature comparison — availability varies by edition and configuration</caption>
<thead id="platform-overview"><tr><th scope="col">Feature</th>${columns}</tr></thead>
<tbody class="compare-audience"><tr><th scope="row">Made for</th>${platforms.map(p=>'<td>'+p[3]+'</td>').join('')}</tr></tbody>${featureMatrix()}</table></div>
<p class="compare-note">A question mark means not verified, not absent. This is a general overview, not a ranking, endorsement or tested audit; features vary by version and subscription, so check each platform's own site.</p>
<section id="extended-comparison" hidden>
<h3>Extended feature comparison</h3>
<p>Additional operational and academic capabilities. Unknown entries require product-specific verification; they do not imply absence.</p>
<div class="compare-table" tabindex="0" role="region" aria-label="Extended feature comparison">
<table><caption>Additional comparison criteria</caption><thead><tr><th scope="col">Feature</th>${platforms.map((p,i)=>'<th scope="col">'+p[0]+(i===0?'<small class="compare-tag">Student-built</small>':'')+'</th>').join('')}</tr></thead>${featureMatrix(extendedGroups)}</table></div>
</section>
</section>
    <footer.comp></footer.comp>
    <script src="/js/site-main.js" defer></script><script src="/js/overview-hero.js" defer></script>
    <script src="/js/story-switch.js" defer></script>
    <script src="/js/compare.js" defer></script>
</body>
</html>`);
}
