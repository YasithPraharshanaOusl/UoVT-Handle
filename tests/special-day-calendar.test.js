import test from 'node:test';
import assert from 'node:assert/strict';
import { getPublishedCalendar, mergePublishedCalendar, parseOfficialCalendar, getInternationalSuggestions } from '../lib/special-day-calendar.js';
import { getSpecialDayTimeline, normalizeSpecialDaySchedule, localDateTimeMs, validSpecialDayRange } from '../lib/special-day-effects.js';

const instant = value => new Date(localDateTimeMs(value));
test('verified local dates activate Poya automatically; manual overrides win', async () => {
  const published = await getPublishedCalendar(2027, { fetchImpl: () => { throw Error('no network needed'); } });
  assert.deepEqual([published.dates.vesak, published.dates.poson, published.dates.asala], ['2027-05-19','2027-06-18','2027-07-18']);
  const schedule = mergePublishedCalendar({}, 2027, published);
  assert.ok(getSpecialDayTimeline(schedule, instant('2027-05-19T12:00')).events.some(e => e.id === 'vesak'));
  const override = mergePublishedCalendar({ 2027: { vesak: '2027-05-20' } }, 2027, published);
  assert.ok(!getSpecialDayTimeline(override, instant('2027-05-19T12:00')).events.some(e => e.id === 'vesak'));
});
test('exact time ranges survive normalization and activate at inclusive start and exclusive end', () => {
  const range = { start: '2027-05-18T19:30', end: '2027-05-20T22:00' };
  const schedule = normalizeSpecialDaySchedule({ ranges: { 2027: { vesak: range } } });
  assert.deepEqual(schedule.ranges[2027].vesak, range);
  const before = getSpecialDayTimeline(schedule, instant('2027-05-18T19:29'));
  assert.equal(before.nextChangeAt, localDateTimeMs(range.start));
  assert.ok(!before.events.some(e => e.id === 'vesak'));
  assert.ok(getSpecialDayTimeline(schedule, instant(range.start)).events.some(e => e.id === 'vesak'));
  assert.ok(!getSpecialDayTimeline(schedule, instant(range.end)).events.some(e => e.id === 'vesak'));
  assert.equal(validSpecialDayRange({start: range.end, end:range.start},2027,'vesak'), false);
  assert.equal(validSpecialDayRange({start:'2027-02-30T12:00',end:range.end},2027,'vesak'),false);
});
test('New Year countdown begins on December 27, hits local midnight and ends next midnight', () => {
  assert.ok(!getSpecialDayTimeline({}, instant('2026-12-26T23:59')).events.some(e => e.id === 'new-year'));
  const active = getSpecialDayTimeline({}, instant('2026-12-27T00:00')).events.find(e => e.id === 'new-year');
  assert.equal(active.countdownAt, localDateTimeMs('2027-01-01T00:00'));
  assert.ok(getSpecialDayTimeline({}, instant('2027-01-01T00:00')).events.some(e => e.id === 'new-year'));
  assert.ok(!getSpecialDayTimeline({}, instant('2027-01-02T00:00')).events.some(e => e.id === 'new-year'));
});
test('unpublished dates do not become guesses; Adhi Poya and following day ignored', () => {
  const html = '<h1>Bank Holidays for 2028</h1><table><tr><td>May 8</td><td>Vesak Full Moon Poya Day</td></tr><tr><td>May 9</td><td>Day following Vesak Full Moon Poya Day</td></tr><tr><td>June 5</td><td>Adhi Poson Full Moon Poya Day</td></tr><tr><td>July 5</td><td>Poson Full Moon Poya Day</td></tr></table>';
  assert.deepEqual(parseOfficialCalendar(html,2028), {vesak:'2028-05-08',poson:'2028-07-05'});
  assert.deepEqual(parseOfficialCalendar(html,2029), {});
});
test('international API is optional and never changes official calendar', async () => {
  assert.equal((await getInternationalSuggestions(2027,{key:''})).status,'not-configured');
  const result = await getInternationalSuggestions(2027,{key:'test',fetchImpl: async () => ({ok:true,json:async()=>({response:{holidays:[{name:'Ramadan begins',date:{iso:'2027-02-08'}},{name:'Eid al-Fitr',date:{iso:'2027-03-09'}},{name:'Vesak Full Moon Poya Day',date:{iso:'2027-05-20'}}]}})})});
  assert.deepEqual(result.dates,{ramadan:'2027-02-08',vesak:'2027-05-20'});
});
