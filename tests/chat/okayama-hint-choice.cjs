const {harness,click,poll}=require('./verify.cjs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('assert/strict'),fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'../..');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try {
  const {page,errors}=await harness(browser);
  await page.addStyleTag({content:fs.readFileSync(path.join(root,'stories/岡山神社/hint-choice.css'),'utf8')});
  await page.evaluate(()=>{window.gameCalls=0;window.MollyHandsome={open:async()=>{window.gameCalls++;return {status:'completed'}},close:()=>{}}});
  for(const file of ['stories/岡山神社/hint-choice.js','stories/岡山神社/scenario.js'])await page.addScriptTag({content:fs.readFileSync(path.join(root,file),'utf8')});
  await page.evaluate(async()=>{
   Chat.setState('okayama',{started:true,player:{stage:2,index:7,messages:[{key:'2:6',type:'npc',a:'測試',b:''}],unread:false,gate:false}});
   await Chat.session('okayama').open(true);
  });
  const event='#chat-okayama .chat-event-button', choice='.okayama-hint-choice';
  await click(page,event);
  await page.waitForSelector(choice+'[open]');
  assert.equal(await page.evaluate(()=>gameCalls),1);
  const box=await page.locator(choice).boundingBox();assert(Math.abs(box.x+box.width/2-400)<1&&Math.abs(box.y+box.height/2-450)<1);
  const buttons=await page.locator(choice+' [data-hint]').evaluateAll(els=>els.map(e=>{const b=e.getBoundingClientRect();return {y:b.y,text:e.textContent}}));
  assert.equal(new Set(buttons.map(b=>b.y)).size,1);
  assert.deepEqual(buttons.map(b=>b.text),['狛犬','鳥居','石燈籠','神轎','手水舍水槽']);
  await click(page,choice+' [data-return]');
  await poll(page,()=>!document.querySelector('#chat-okayama .chat-event-button').disabled);
  // Reload keeps the unclaimed entitlement, so the game is skipped.
  const saved=await page.evaluate(()=>Chat.data());
  await page.evaluate(async data=>{await Chat.load({chats:data});await Chat.session('okayama').open(true)},saved);
  await click(page,event);await page.waitForSelector(choice+'[open]');
  assert.equal(await page.evaluate(()=>gameCalls),1);
  // Failed save keeps the choice open and preserves entitlement.
  await page.evaluate(()=>window.failSave=true);
  await click(page,choice+' [data-hint="狛犬"]');
  await page.waitForSelector(choice+' .okayama-hint-error:not([hidden])');
  assert.equal(await page.evaluate(()=>!!Chat.state('okayama').player.deviceProgress['okayama-hint-狛犬']),false);
  await page.evaluate(()=>window.failSave=false);
  await click(page,choice+' [data-hint="狛犬"]');
  await page.waitForSelector('#okayama-hint-notice[open]');
  assert.equal(await page.locator('#okayama-hint-notice p').textContent(),'已經將「狛犬」加入到雷達中了');
  assert.equal(await page.locator(choice).count(),0);
  await click(page,'#okayama-hint-notice button');
  await poll(page,()=>!document.querySelector('#chat-okayama .chat-event-button').disabled);
  await click(page,event);await page.waitForSelector(choice+'[open]');
  assert.equal(await page.evaluate(()=>gameCalls),2);
  assert(await page.locator(choice+' [data-hint="狛犬"]').isDisabled());
  assert.equal(await page.locator(choice+' .is-selected').count(),1);
  await page.screenshot({path:'/tmp/okayama-hint-choice-desktop.png'});
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:'/tmp/okayama-hint-choice-mobile.png'});
  const mb=await page.locator(choice).boundingBox();assert(mb.x>=0&&mb.x+mb.width<=390);
  await click(page,choice+' [data-return]');
  await poll(page,()=>!document.querySelector('#chat-okayama .chat-event-button').disabled);
  await page.evaluate(()=>{
   const progress=Chat.state('okayama').player.deviceProgress;
   for(const [i,name] of ['狛犬','鳥居','石燈籠','神轎'].entries()) {
    progress['okayama-hint-'+name]=Date.now();progress['okayama-hint-earned-'+(i+1)]=Date.now();
   }
  });
  await click(page,event);await page.waitForSelector(choice+'[open]');
  assert.equal(await page.locator(choice+' [data-hint]:disabled').count(),4);
  await click(page,choice+' [data-hint="手水舍水槽"]');
  await page.waitForSelector('#okayama-hint-notice[open]');
  assert.equal(await page.locator('#okayama-hint-notice p').textContent(),'已經將「手水舍水槽」加入到雷達中了');
  assert(await page.evaluate(()=>!!Chat.state('okayama').player.deviceProgress['okayama-hint-earned-5']));
  await click(page,'#okayama-hint-notice button');
  await page.evaluate(()=>Chat.stopAll());
  assert.equal(await page.locator(choice).count(),0);
  assert.equal(await page.locator('#okayama-hint-notice').count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS: hint choice layout, saved entitlement/reload, save failure retry, notification, disabled prior choice, repeat game, stop cleanup');
 } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});
