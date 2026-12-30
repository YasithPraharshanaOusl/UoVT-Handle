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
export default function(req,res) {
 applyPublicCache(req,res);
 res.send(`<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="Understand the differences between ULLMS and other learning platforms.">
<title>${pageTitle('Compare learning platforms')}</title>
<link href="/css/global.css" rel="stylesheet"><link href="/css/content.css" rel="stylesheet"><link href="/css/compare.css" rel="stylesheet"></head>
<body><nav.comp></nav.comp>
<main class="platform-compare" id="top">
<p><a href="/">Home</a> / Platform comparison</p>
<h1>Compare learning platforms</h1>
<p>Different platforms serve different educational needs. ULLMS is an independent student-built academic resource hub, designed to complement formal learning systems rather than replace them.</p>
<h2>Platforms at a glance</h2>
<div class="compare-table" tabindex="0" role="region" aria-label="Learning platform comparison">
<table><caption>Comparison by primary purpose and typical use</caption><thead><tr><th scope="col">Platform</th><th scope="col">Purpose</th><th scope="col">Typical features</th><th scope="col">Typical users</th><th scope="col">Learn more</th></tr></thead><tbody>${platforms.map(p=>'<tr><th scope="row">'+p[0]+'</th>'+p.slice(1).map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')}</tbody></table></div>
<h2>Where ULLMS fits</h2><p>ULLMS helps students discover and access organised academic resources. For formal course delivery, graded assessments and institutional learning records, consult your institution's designated learning management system.</p>
<p>Features vary by version, configuration and subscription. This overview is not a ranking or an endorsement. Follow the platform links for current product information.</p>
<p><a href="/about">About ULLMS</a> · <a href="/services">Explore student services</a></p>
</main><footer.comp></footer.comp></body></html>`);
}
