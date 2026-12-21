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

import { parseCalendarEntries, fetchOfficialCalendar, syncOfficialCalendar, syncDueCalendars, calendarSyncDue, CALENDAR_SYNC_INTERVAL_MS } from '../lib/special-day-calendar.js';
const rows2027 = [
 ['15 January','Tamil Thai Pongal Day'],['22 January','Duruthu Full Moon Poya Day'],
 ['04 February','Independence Day'],['20 February','Navam Full Moon Poya Day'],
 ['06 March','Mahasivarathri Day'],['10 March','Eid-Ul-Fitr (Ramazan Festival Day)'],
 ['22 March','Medin Full Moon Poya Day'],['26 March','Good Friday'],
 ['13 April','Day prior to Sinhala &amp; Tamil New Year Day'],['14 April','Sinhala &amp; Tamil New Year Day'],
 ['20 April','Bak Full Moon Poya Day'],['01 May','May Day'],
 ['19 May','Vesak Full Moon Poya Day'],['20 May','Day following Vesak Full Moon Poya Day'],
 ['18 June','Poson Full Moon Poya Day'],['18 July','Esala Full Moon Poya Day'],
 ['28 October','Deepawali Festival Day'],['25 December','Christmas Day']
];
const html2027 = '<h1>Central Bank of Sri Lanka - Bank Holidays for 2027</h1><table>' + rows2027.map(([date,name]) => '<tr><td>' + date + ', Friday</td><td>' + name + '&nbsp; B. P. M.</td></tr>').join('') + '</table>';
const goodFetch = async () => ({ ok:true, text:async()=>html2027 });

test('collector reads full holiday rows, flags, both date orders and strict source year', async () => {
    const entries = parseCalendarEntries(html2027,2027);
    assert.equal(entries.length,18);
    assert.equal(entries[0].name,'Tamil Thai Pongal Day');
    assert.equal(entries[0].bank,true);
    assert.equal(entries[0].public,true);
    assert.equal(entries[0].mercantile,true);
    assert.equal(parseCalendarEntries(html2027.replace('15 January','January 15'),2027)[0].date,'2027-01-15');
    assert.deepEqual(parseCalendarEntries(html2027,2026),[]);
    const published = await fetchOfficialCalendar(2027,{fetchImpl:goodFetch});
    assert.equal(published.dates['sinhala-tamil-new-year'],'2027-04-14');
    assert.equal(published.dates.vesak,'2027-05-19');
    assert.equal(published.dates.ramadan,undefined);
    assert.equal(published.dates['christmas-day'],undefined); // retain Dec 20–26 theme window
    await assert.rejects(fetchOfficialCalendar(2028,{fetchImpl:goodFetch}));
});
test('sync persists only a validated snapshot, failed fetch preserves previous calendar', async () => {
    let saved, attempt;
    const store = { updateSystemSettings:async changes => {
      if(changes.specialDayCalendar) saved=changes.specialDayCalendar;
      attempt=changes.specialDayCalendarAttempt;
    }};
    assert.equal((await syncOfficialCalendar(store,2027,{fetchImpl:goodFetch})).status,'success');
    assert.equal(saved.entries.length,18);
    assert.equal(attempt.status,'success');
    const previous = saved;
    assert.equal((await syncOfficialCalendar(store,2027,{fetchImpl:async()=>{throw Error('offline')}})).status,'failed');
    assert.equal(saved,previous);
    assert.equal(attempt.status,'failed');
    const published = await getPublishedCalendar(2027,{saved:{2027:saved},fetchImpl:()=>{throw Error('public read must not fetch')}});
    assert.equal(published.status,'saved');
    assert.equal(mergePublishedCalendar({2027:{vesak:'2027-05-20'}},2027,published)[2027].vesak,'2027-05-20');
});
test('scheduled sync is due only at 21 days and only checks current/next years', async()=>{
    const now=new Date('2027-01-01T00:00:00Z');
    assert.equal(calendarSyncDue({at:new Date(now.getTime()-CALENDAR_SYNC_INTERVAL_MS+1).toISOString()},now.getTime()),false);
    assert.equal(calendarSyncDue({at:new Date(now.getTime()-CALENDAR_SYNC_INTERVAL_MS).toISOString()},now.getTime()),true);
    const calls=[];
    const store={getSystemSettings:async()=>({specialDayCalendarAttempts:{2027:{at:now.toISOString()}}}),updateSystemSettings:async x=>calls.push(x)};
    let requests=0;
    const result=await syncDueCalendars(store,{now,fetchImpl:async()=>{requests++;throw Error('not published')}});
    assert.equal(requests,1);
    assert.equal(result[0].year,2028);
    assert.equal(calls[0].specialDayCalendarAttempt.status,'failed');
});

import { createSettingsStore } from '../lib/settings-store.js';
test('calendar and attempt persist in independent database keys without changing manual schedule', async () => {
    const rows = new Map([['special_day_schedule',JSON.stringify({2027:{vesak:'2027-05-20'}})]]);
    const pool = {
      query:async()=>({rows:[...rows].map(([setting_key,setting_value])=>({setting_key,setting_value}))}),
      connect:async()=>({query:async(sql,args)=>{if(args)rows.set(args[0],args[1]);},release(){}})
    };
    const store = createSettingsStore({getPool:()=>pool,ensurePlatformSchema:async()=>{}});
    assert.equal((await syncOfficialCalendar(store,2027,{fetchImpl:goodFetch})).status,'success');
    assert.ok(rows.has('special_day_calendar_2027'));
    assert.ok(rows.has('special_day_calendar_attempt_2027'));
    const before=await store.getSystemSettings();
    assert.equal(before.specialDayCalendars[2027].entries.length,18);
    assert.equal(before.specialDaySchedule[2027].vesak,'2027-05-20');
    assert.equal(before.specialDayCalendarAttempts[2027].status,'success');
    await syncOfficialCalendar(store,2027,{fetchImpl:async()=>{throw Error('offline')}});
    const after=await store.getSystemSettings();
    assert.deepEqual(after.specialDayCalendars,before.specialDayCalendars);
    assert.deepEqual(after.specialDaySchedule,before.specialDaySchedule);
    assert.equal(after.specialDayCalendarAttempts[2027].status,'failed');
});
