const {harness,click,poll}=require('./verify.cjs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('assert/strict'),fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'../..');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try {
  const {page,errors}=await harness(browser);
  await page.addStyleTag({content:'* { margin: 0; padding: 0; }'+fs.readFileSync(path.join(root,'molly-handsome.css'),'utf8')});
  for(const file of ['molly-handsome.js','stories/岡山神社/hint-choice.js','stories/岡山神社/scenario.js'])await page.addScriptTag({content:fs.readFileSync(path.join(root,file),'utf8')});
  await page.evaluate(async()=>{
   window.items=new Map();window.bagOrder=[];window.toDateKey=()=> '2026-12-16';
   Chat.setState('okayama',{started:true,startedAt:'2026-01-01',player:{stage:1,index:0,messages:[],deviceProgress:{'okayama-checklist-submitted':1,'okayama-radar-A':1}}});
   Chat.session('okayama').chapters();
  });
  assert.deepEqual(await page.locator('#chat-okayama-chapters .chat-chapter-buttons button').allTextContents(),['重置','第一章','第一章（剛獲得道具）','第二章','第二章（開始解謎）','第三章','完結']);
  await page.locator('#chat-okayama-chapters').getByRole('button',{name:'第二章（開始解謎）',exact:true}).evaluate(el=>el.click());
  await poll(page,()=>Chat.state('okayama').player.stage===2&&Chat.state('okayama').player.index===7);
  assert.deepEqual(await page.evaluate(()=>Object.keys(Chat.state('okayama').player.deviceProgress).sort()),['okayama-checklist-read','okayama-radar-read']);
  assert.equal(await page.evaluate(()=>items.size),2);
  await page.evaluate(()=>Chat.session('okayama').open(true));
  await click(page,'#chat-okayama .chat-event-button');
  await page.waitForSelector('.molly-handsome[open]');
  const target='.molly-handsome-target',bar='.molly-handsome-progress';
  assert.equal(await page.locator(target).textContent(),'Molly 好帥');
  assert.equal(await page.locator('.molly-handsome header').count(),0);
  const desktopBox=await page.locator('.molly-handsome').boundingBox();
  assert(Math.abs(desktopBox.x+desktopBox.width/2-400)<1);
  assert(Math.abs(desktopBox.y+desktopBox.height/2-450)<1);
  const progressBox=await page.locator(bar).boundingBox(), backBox=await page.locator('.molly-handsome [data-close]').boundingBox();
  assert(progressBox.x+progressBox.width<backBox.x);
  assert(Math.abs(progressBox.y+progressBox.height/2-backBox.y-backBox.height/2)<1);
  const pos=()=>page.locator(target).evaluate(el=>el.style.transform);
  assert.equal(await page.locator(target).evaluate(el=>getComputedStyle(el).outlineStyle),'none');
  const before=await pos();await page.clock.runFor(1000);assert.equal(await pos(),before);
  assert.equal(await page.locator(target).getAttribute('tabindex'),'-1');
  await page.locator(target).focus();
  await page.keyboard.press('Enter');await page.keyboard.press('Space');
  await page.locator(target).evaluate(el=>el.click());
  assert.equal(await page.locator(bar).getAttribute('aria-valuenow'),'0');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(()=>document.activeElement.hasAttribute('data-close')),true);
  // A real pointer click counts once, including its following pointerup/click.
  await page.locator(target).click();
  assert.equal(await page.locator(bar).getAttribute('aria-valuenow'),'1');
  assert.equal(await page.locator(target).evaluate(el=>getComputedStyle(el).outlineStyle),'none');
  for(let i=1;i<7;i++)await page.locator(target).evaluate(el=>el.dispatchEvent(new PointerEvent('pointerdown',{button:0,isPrimary:true})));
  assert.equal(await page.locator(bar).getAttribute('aria-valuenow'),'7');
  const moving=await pos();await page.clock.runFor(600);assert.notEqual(await pos(),moving);
  // Check all speed tiers remain inside the arena, including many edge reflections.
  for(let hits=7;hits<19;hits++){
   await page.clock.runFor(1000);
   assert(await page.locator(target).evaluate(el=>{const a=el.parentElement.getBoundingClientRect(),b=el.getBoundingClientRect();return b.left>=a.left&&b.top>=a.top&&b.right<=a.right&&b.bottom<=a.bottom}));
   await page.locator(target).evaluate(el=>el.dispatchEvent(new PointerEvent('pointerdown',{button:0,isPrimary:true})));
  }
  await page.screenshot({path:'/tmp/molly-handsome-desktop.png'});
  await page.locator(target).evaluate(el=>el.dispatchEvent(new PointerEvent('pointerdown',{button:0,isPrimary:true})));
  await page.clock.runFor(50);
  assert.equal(await page.locator('.molly-handsome').count(),0);
  assert.equal(await page.evaluate(()=>Chat.state('okayama').player.index),7);
  await page.waitForSelector('.okayama-hint-choice[open]');
  await page.evaluate(()=>OkayamaHintChoice.close());
  // Can reopen; close cancels, progress restarts, singleton open and reset clean up.
  await page.evaluate(()=>{window.gameResult=null;window.gamePromise=MollyHandsome.open();gamePromise.then(r=>window.gameResult=r);window.sameGame=MollyHandsome.open()===gamePromise});
  assert(await page.evaluate(()=>sameGame));
  await click(page,'.molly-handsome [data-close]');
  assert.equal(await page.evaluate(()=>gameResult.status),'cancelled');
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>{MollyHandsome.open()});
  assert.equal(await page.locator(bar).getAttribute('aria-valuenow'),'0');
  const box=await page.locator('.molly-handsome').boundingBox();
  assert(box.x>=0&&box.x+box.width<=390&&box.height<844);
  assert(Math.abs(box.x+box.width/2-195)<1&&Math.abs(box.y+box.height/2-422)<1);
  await page.screenshot({path:'/tmp/molly-handsome-mobile.png'});
  await page.evaluate(()=>Chat.stopAll());
  assert.equal(await page.locator('.molly-handsome').count(),0);
  await page.clock.runFor(1000);
  assert.deepEqual(errors,[]);
  console.log('PASS: Molly game pointer counting, stationary/moving tiers, bounds, completion/cancel/reopen, mobile, reset checkpoint and cleanup');
 } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});
