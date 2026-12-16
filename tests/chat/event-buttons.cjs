const {harness,click,poll}=require('./verify.cjs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('assert/strict'),fs=require('fs'),path=require('path');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try {
  const {page,errors}=await harness(browser);
  await page.route('**/buttons.csv',route=>route.fulfill({body:'編號,類型,訊息A,訊息B,秒數,紅字\n1,npc,開場,,0,\n2,button_nonblock,可重複事件,,,\n3,button_block,等待事件,,,\n4,hint,等待任務,,,',contentType:'text/csv'}));
  await page.evaluate(async()=>{
   Chat.register({id:'buttons',spotId:998,title:'按鈕測試',stages:[{file:'buttons.csv',isComplete:()=>false,buttons:{
    '2':()=>{window.nonblockCount=(window.nonblockCount||0)+1},
    '3':()=>new Promise((resolve,reject)=>{window.finishButton=resolve;window.failButton=reject})
   }}]});
   Chat.setState('buttons',{started:true,player:{stage:1,index:1,messages:[{key:'1:1',type:'npc',a:'開場',b:''}],unread:true,gate:true}});
   await Chat.session('buttons').open(true);
  });
  assert.equal(await page.locator('#chat-buttons .chat-event-button').count(),0);
  await click(page,'#chat-buttons .chat-read-gate');
  assert.equal(await page.evaluate(()=>Chat.state('buttons').player.index),2);
  assert.equal(await page.locator('#chat-buttons .chat-event-button').count(),2);
  await click(page,'#chat-buttons [data-row-id="2"]');
  await poll(page,()=>window.nonblockCount===1);
  assert.equal(await page.evaluate(()=>Chat.state('buttons').player.index),2);
  await click(page,'#chat-buttons [data-row-id="3"]');
  assert(await page.locator('#chat-buttons [data-row-id="3"]').isDisabled());
  await page.evaluate(()=>finishButton({status:'cancelled'}));
  await poll(page,()=>!document.querySelector('#chat-buttons [data-row-id="3"]').disabled);
  assert.equal(await page.evaluate(()=>Chat.state('buttons').player.index),2);
  await click(page,'#chat-buttons [data-row-id="3"]');
  await page.evaluate(()=>failButton(Error('expected test error')));
  await poll(page,()=>!!document.querySelector('#chat-buttons [data-screen="chat"] .chat-options [role=alert]'));
  assert.equal(await page.evaluate(()=>Chat.state('buttons').player.index),2);
  await click(page,'#chat-buttons [data-row-id="3"]');
  await page.evaluate(()=>finishButton({status:'completed'}));
  await poll(page,()=>Chat.state('buttons').player.index===3);
  assert((await page.locator('#chat-buttons [data-screen="chat"] .chat-options').textContent()).includes('等待任務'));
  assert.equal(await page.locator('#chat-buttons .chat-event-button').count(),1);
  const saved=await page.evaluate(()=>Chat.data());
  await page.evaluate(data=>Chat.load({chats:data}),saved);
  await page.evaluate(()=>Chat.session('buttons').open(true));
  assert.equal(await page.locator('#chat-buttons .chat-event-button').count(),1);
  // Stale async completion after reset must not advance the replacement player.
  await page.evaluate(async()=>{
   const p=Chat.state('buttons').player;p.index=2;
   Chat.session('buttons').stop();await Chat.session('buttons').start();await Chat.session('buttons').open(true);
  });
  await click(page,'#chat-buttons [data-row-id="3"]');
  await page.evaluate(async()=>{window.oldFinish=finishButton;const saved=Chat.data();await Chat.load({chats:saved});oldFinish(true)});
  await page.clock.runFor(50);
  assert.equal(await page.evaluate(()=>Chat.state('buttons').player.index),2);
  // Real Okayama CSV alias + chapter registration + gate + ordering.
  await page.addScriptTag({content:fs.readFileSync(path.join(__dirname,'../../stories/岡山神社/scenario.js'),'utf8')});
  await page.evaluate(async()=>{
   Chat.setState('okayama',{started:true,player:{stage:2,index:6,messages:[{key:'2:6',type:'npc',a:'出發吧',b:''}],gate:true,unread:true}});
   await Chat.session('okayama').open(true);
  });
  await click(page,'#chat-okayama .chat-read-gate');
  assert.equal(await page.evaluate(()=>Chat.state('okayama').player.index),7);
  const order=await page.locator('#chat-okayama [data-screen="chat"] .chat-options').evaluate(el=>[...el.children].map(n=>n.textContent));
  assert.deepEqual(order,['我要提示！','請在成功送出清單後，回來領取通關證明。']);
  assert.equal(await page.locator('#chat-okayama .chat-event-button').isDisabled(),false);
  await page.screenshot({path:'/tmp/okayama-chapter2-buttons.png'});
  await page.evaluate(async()=>{
   const session=Chat.session('okayama');
   window.savedAnswer=await session.recordDeviceProgress('okayama-checklist-submitted',session.state);
  });
  assert(await page.evaluate(()=>savedAnswer));
  assert.equal(await page.locator('#chat-okayama .chat-event-button').count(),0);
  assert.equal(await page.locator('#chat-okayama [data-screen="chat"] .chat-options button').textContent(),'繼續劇情');
  const completeSave=await page.evaluate(()=>Chat.data());
  await page.evaluate(async data=>{await Chat.load({chats:data});await Chat.session('okayama').open(true)},completeSave);
  assert.equal(await page.locator('#chat-okayama .chat-event-button').count(),0);

  assert.deepEqual(errors,[]);
  console.log('PASS: event buttons block/nonblock, completion/cancellation/error, reload/reset, Okayama chapter 2 order');
 } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});
