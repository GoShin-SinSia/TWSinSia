const {harness,click}=require('./verify.cjs'),assert=require('assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{
 const {page,errors}=await harness(browser);
 for(const viewport of [{width:800,height:900},{width:375,height:812}]){
  await page.setViewportSize(viewport);
  await page.evaluate(async()=>{await Chat.load({chats:{taiwan:{started:true,player:{stage:4,index:14,profile:'burnt',messages:[{key:'4:9',type:'npc',a:'どうして、それを知っているんですか……？',b:'你怎麼會知道……？',red:''}],tasks:{},gate:false,unread:false,dueAt:0,typingAt:0}}}});await Chat.session('taiwan').open(true)});
  await page.clock.runFor(50);await page.clock.fastForward(5000);
  assert.equal(await page.evaluate(()=>testState().player.index),15);
  await click(page,'#chat-taiwan [data-screen=chat] .chat-options button');
  await page.clock.runFor(1200);
  const bubble=page.locator('#chat-taiwan .chat-bubble-player').last();
  const original=await bubble.locator('p').innerText();
  for(let i=0;i<4;i++){
   const button=bubble.locator('.chat-translate');await button.scrollIntoViewIfNeeded();
   const handle=await button.elementHandle(),r=await button.boundingBox();
   await page.mouse.move(r.x+r.width/2,r.y+r.height/2);await page.mouse.down();await page.clock.runFor(250);
   assert(await handle.evaluate(el=>el.isConnected),'translation button was replaced during animation');
   await page.mouse.up();
   assert.equal(await button.innerText(),i%2===0?'原文':'翻譯');
   assert.equal(await bubble.locator('p').innerText(),i%2===0?'混帳加藤，給我滾出來。':original);
  }
  assert.equal(await page.evaluate(()=>testState().player.index),16);
  assert((await page.locator('#chat-taiwan .chat-scripted-draft').innerText()).length>0);
 }
 assert.deepEqual(errors,[]);console.log('PASS: just-sent player translation toggles during ongoing type, real pointer-down/up across animation ticks, desktop/mobile');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
