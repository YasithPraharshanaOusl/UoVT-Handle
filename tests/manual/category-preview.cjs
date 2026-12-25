const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1280,height:900}});let errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('file://'+process.cwd()+'/preview/admin-category-management.html');
 await page.screenshot({path:'/tmp/ullms-preview-desktop.png',fullPage:true});
 await page.locator('[data-reorder-id="lectureVideo"] [data-drag-handle]').focus();await page.keyboard.press('ArrowUp');
 await page.waitForTimeout(850);assert.match(await page.locator('[data-reorder-status]').innerText(),/Saved/);assert.match(await page.locator('#sidebar li').first().innerText(),/Lecture videos/);
 await page.locator('[data-reorder-id="lectureVideo"]').getByRole('button',{name:'Edit'}).click();
 await page.locator('[data-icon-search]').fill('book');await page.locator('[data-icon-key="book-open"]').click();
 await page.locator('input[name="label"]').fill('Recorded lectures');await page.getByRole('button',{name:'Save category'}).click();
 assert.match(await page.locator('#sidebar li').first().innerText(),/Recorded lectures/);
 await page.locator('[data-reorder-id="lectureVideo"]').getByRole('button',{name:'Hide'}).click();assert.equal(await page.locator('#sidebar').getByText('Recorded lectures').count(),0);
 await page.getByRole('button',{name:'Add category'}).click();
 await page.locator('input[name="label"]').fill('Test category');await page.locator('select[name="icon_type"]').selectOption('symbol');await page.locator('input[name="icon_value"]').fill('👩🏽‍💻');
 await page.getByRole('button',{name:'Save category'}).click();assert.equal(await page.locator('[data-reorder-id="test-category"]').count(),1);
 // pointer reorder: move second row below fourth
 const a=await page.locator('#rows li').nth(1).locator('[data-drag-handle]').boundingBox();const b=await page.locator('#rows li').nth(3).boundingBox();
 await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();await page.mouse.move(a.x+a.width/2,b.y+b.height-4,{steps:12});await page.mouse.up();await page.waitForTimeout(850);assert.match(await page.locator('[data-reorder-status]').innerText(),/Saved/);
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:'/tmp/ullms-preview-mobile.png',fullPage:true});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 assert.deepEqual(errors,[]);await browser.close(); console.log('PASS: preview keyboard, pointer, save, edit, search, hide, emoji add, mobile overflow, page errors');
})().catch(e=>{console.error(e);process.exit(1)});
