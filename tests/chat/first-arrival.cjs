const {harness,click,poll}=require('./verify.cjs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('assert/strict'),fs=require('fs'),path=require('path');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{
  const {page,errors}=await harness(browser);
  await page.addScriptTag({content:fs.readFileSync(path.join(__dirname,'../../stories/岡山神社/scenario.js'),'utf8')});
  await page.evaluate(()=>{
   window.collected=new Set([105]);
   Chat.setState('taiwan',{started:true,player:{stage:1,index:0,messages:[{key:'1:0',type:'npc',a:'既有加藤對話',b:''}],gate:false,unread:false}});
   window.entry=document.createElement('div');document.body.appendChild(entry);Chat.session('okayama').renderEntry(entry);
  });
  await page.locator('#chat-taiwan [data-screen="list"] [data-chat-close]').evaluate(el=>el.click());
  // Start from the shrine entry, never open Okayama directly or press Continue.
  await page.evaluate(()=>entry.querySelector('button').click());
  await page.waitForSelector('#chat-okayama-start-notice[open]');
  await click(page,'#chat-okayama-start-notice button');
  await page.clock.runFor(20000);
  assert.equal(await page.evaluate(()=>!!Chat.state('okayama')?.player),false,'Start alone must not begin the countdown');
  await page.evaluate(()=>{const bag=document.querySelector('#bag-list');bag.replaceChildren();Chat.appendBag(bag);bag.querySelector('.chat-bag-item').click()});
  await poll(page,()=>!!Chat.state('okayama')?.player);
  await page.clock.runFor(2999);
  assert.equal(await page.evaluate(()=>Chat.state('okayama').player.messages.length),0);
  await page.clock.runFor(1);
  assert.equal(await page.evaluate(()=>Chat.state('okayama').player.messages[0].a),'早安，諸君。');
  assert(await page.locator('.shrine-chat[open] .chat-conversation').filter({hasText:'岡山神社'}).isVisible());
  await page.locator('.shrine-chat[open] .chat-conversation').filter({hasText:'岡山神社'}).evaluate(el=>el.click());
  assert(await page.locator('#chat-okayama .chat-bubble-npc').filter({hasText:'早安，諸君。'}).isVisible());
  // Reload and test-mode refresh also wait for the shared chat to be opened.
  await page.evaluate(()=>Chat.load({chats:{okayama:{started:true},taiwan:Chat.data().taiwan}}));
  await page.evaluate(()=>Chat.refreshTestMode());
  await page.clock.runFor(20000);
  assert.equal(await page.evaluate(()=>!!Chat.state('okayama')?.player),false);
  await page.evaluate(()=>{const bag=document.querySelector('#bag-list');bag.replaceChildren();Chat.appendBag(bag);bag.querySelector('.chat-bag-item').click()});
  await poll(page,()=>!!Chat.state('okayama')?.player);
  await page.clock.runFor(3000);
  assert.equal(await page.evaluate(()=>Chat.state('okayama').player.messages.filter(m=>m.key==='1:1').length),1);
  assert.deepEqual(errors,[]);
  console.log('PASS: existing Kato chat + Start waits; opening shared chat starts Molly at 3s even with existing Kato; reload/mode refresh do not start early');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
