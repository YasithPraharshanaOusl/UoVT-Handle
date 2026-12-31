import test from 'node:test';
import assert from 'node:assert/strict';
import { themeStudioData, registerThemeStudio } from '../lib/theme-studio.js';

test('Theme Studio reads all fourteen themes and respects disabled configuration',async()=>{
    const data=await themeStudioData({getSystemSettings:async()=>({specialDaySchedule:{disabled:['new-year']}})},new Date('2027-01-01T01:00:00Z'));
    assert.equal(data.themes.length,14);
    assert.equal(data.themes.find(t=>t.id==='new-year').status,'Disabled');
    assert.equal(data.year,2027);
    assert.equal(new Set(data.themes.map(t=>t.id)).size,14);
});
test('Theme Studio registers its protected workspace route',()=>{
    const routes=[];
    registerThemeStudio({all:(path,handler)=>routes.push({path,handler})});
    assert.equal(routes.length,1);
    assert.equal(routes[0].path,'/team/theme-studio/:section?');
});
