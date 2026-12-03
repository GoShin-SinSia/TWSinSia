const {harness,click,poll}=require('./verify.cjs'),assert=require('assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{
 let {page,errors}=await harness(browser);
 const seen=()=>page.evaluate(()=>!!Chat.state('taiwan').player.photoViews?.['burnt-photo']);
 const color=()=>page.locator('#chat-taiwan .chat-photo-view').evaluate(el=>getComputedStyle(el).backgroundColor);
 let loading=page.locator('#chat-taiwan .chat-photo-loading');
 let view=page.locator('#chat-taiwan .chat-profile-photo');
 async function openPhoto(){await click(page,'#chat-taiwan [data-profile]');await click(page,'#chat-taiwan [data-profile-photo]');}
 async function revisit(){await click(page,'#chat-taiwan [data-photo-back]');await click(page,'#chat-taiwan [data-profile-photo]');}
 async function load(saved){await page.evaluate(async saved=>{await Chat.load(saved||{chats:{taiwan:{started:true,player:{stage:3,index:0,profile:'burnt',messages:[],tasks:{},gate:false,unread:false,dueAt:0,typingAt:0}}}});await Chat.session('taiwan').open(true)},saved);}
 for(const viewport of [{width:800,height:900},{width:375,height:812}]){
  await page.setViewportSize(viewport);await load();await openPhoto();
  await poll(page,()=>document.querySelector('[data-screen="profile-photo"]').dataset.photoReady==='true');
  assert(await loading.isVisible());assert.equal(await seen(),false);
  await page.clock.runFor(1500);await click(page,'#chat-taiwan [data-photo-back]');
  await page.clock.runFor(5000);assert.equal(await seen(),false);
  await click(page,'#chat-taiwan [data-profile-photo]');
  await poll(page,()=>document.querySelector('[data-screen="profile-photo"]').dataset.photoReady==='true');
  await page.clock.runFor(2950);assert(await loading.isVisible());assert.equal(await seen(),false);
  await page.clock.runFor(50);await poll(page,()=>!!Chat.state('taiwan').player.photoViews?.['burnt-photo']);
  assert(await loading.isHidden());assert.equal(await color(),'rgb(209, 43, 50)');
  const initial=(await view.getAttribute('viewBox')).split(' ').map(Number);
  assert(Math.abs(initial[0]+initial[2]/2-640.5)<.01);assert(Math.abs(initial[1]+initial[3]/2-360)<.01);
  await page.screenshot({path:`/tmp/tws-chat-verification/burnt-first-${viewport.width}.png`});
  await click(page,'#chat-taiwan [data-photo-zoom="out"]');assert(Number((await view.getAttribute('viewBox')).split(' ')[2])>initial[2]);
  await revisit();assert(await loading.isHidden());assert.equal(await color(),'rgb(255, 255, 255)');
  assert((await view.getAttribute('viewBox')).split(' ').map(Number)[3]>=1024);
  await page.screenshot({path:`/tmp/tws-chat-verification/burnt-repeat-${viewport.width}.png`});
  const saved=await page.evaluate(()=>Chat.data());await load({chats:saved});await openPhoto();
  assert(await loading.isHidden());assert.equal(await color(),'rgb(255, 255, 255)');
  assert((await view.getAttribute('viewBox')).split(' ').map(Number)[3]>=1024);
  // Immediate reset/reopen also covers a queued close event arriving during the new decode.
  // New/reset progress has no first-view flag and gets the full effect again.
  await load();await openPhoto();
  await poll(page,()=>document.querySelector('[data-screen="profile-photo"]').dataset.photoReady==='true');
  assert(await loading.isVisible());assert.equal(await seen(),false);
 }
 // A failed decode never consumes the first reveal; retry still waits three seconds.
 assert.deepEqual(errors,[]);await page.close();({page,errors}=await harness(browser));loading=page.locator('#chat-taiwan .chat-photo-loading');view=page.locator('#chat-taiwan .chat-profile-photo');
 await page.route('**/burnt.png',r=>r.fulfill({status:503,body:'failed'}));
 await load();await openPhoto();await poll(page,()=>document.querySelector('.chat-photo-loading')?.textContent.includes('圖片無法載入'));
 assert.equal(await seen(),false);
 await page.unroute('**/burnt.png');
 await page.getByRole('button',{name:'重新載入',exact:true}).evaluate(el=>el.click());
 await poll(page,()=>document.querySelector('[data-screen="profile-photo"]').dataset.photoReady==='true');
 await page.clock.runFor(3000);assert.equal(await seen(),true);
 // Normal photograph remains immediate and white, regardless of burnt-photo history.
 await page.evaluate(async()=>{const data=Chat.data();data.taiwan.player.profile='relics';await Chat.load({chats:data});await Chat.session('taiwan').open(true)});
 await openPhoto();assert(await loading.isHidden());assert.equal(await color(),'rgb(255, 255, 255)');
 assert.deepEqual(errors,[]);console.log('PASS: first 3s/red/close-up, repeat immediate/white/full, account save reload, reset, cancellation, image failure/retry, normal photo; desktop/mobile');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
