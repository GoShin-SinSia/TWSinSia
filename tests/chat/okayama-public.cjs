/* Actual card.html and firebase.js, Firebase transport replaced by an in-memory test double. No cloud writes. */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('assert/strict'),path=require('path'),fs=require('fs');
const root=path.resolve(__dirname,'../..');
async function poll(page,fn,arg){for(let i=0;i<500;i++){if(await page.evaluate(fn,arg))return;await new Promise(r=>setTimeout(r,10));}throw Error('page init timed out')}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  window.firebaseTestUser={uid:'ordinary-public-user',displayName:'測試帳號',email:'test@example.test',photoURL:''};
  window.firebaseTestData={};
  window.firebaseWrites=[];
 });
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url()),file=decodeURIComponent(url.pathname).replace(/^\//,'');
  if(url.hostname==='www.gstatic.com'&&file.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',body:'export const initializeApp=()=>({});'});
  if(url.hostname==='www.gstatic.com'&&file.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',body:`
   const auth={currentUser:window.firebaseTestUser};let callback;
   export const getAuth=()=>auth;export class GoogleAuthProvider{}
   export const signInWithPopup=async()=>{};export const signOut=async()=>{auth.currentUser=null;return callback(null)};
   export const onAuthStateChanged=(a,cb)=>{callback=cb;window.testAuthSwitch=async uid=>{auth.currentUser=uid?{uid,displayName:uid,email:uid+'@example.test',photoURL:''}:null;return callback(auth.currentUser)};cb(auth.currentUser)};`});
  if(url.hostname==='www.gstatic.com'&&file.endsWith('firebase-firestore.js'))return route.fulfill({contentType:'text/javascript',body:`export const getFirestore=()=>({});export const doc=(db,...parts)=>parts;export const getDoc=async()=>({exists:()=>true,data:()=>window.firebaseTestData});export const setDoc=async(ref,data)=>{window.firebaseWrites.push({ref,data:structuredClone(data)})};`});
  if(url.hostname!=='chat.test')return route.abort();
  const full=path.join(root,file||'card.html');
  if(!fs.existsSync(full)||!fs.statSync(full).isFile())return route.fulfill({status:404,body:'missing'});
  const type={'.html':'text/html','.js':'text/javascript','.css':'text/css','.csv':'text/csv','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml'}[path.extname(full)]||'application/octet-stream';
  return route.fulfill({contentType:type,body:fs.readFileSync(full)});
 });

 await page.addInitScript(()=>{
   let counter=0;window.geoCallbacks=new Map();
   Object.defineProperty(navigator,'geolocation',{value:{
     watchPosition(ok,error){const id=++counter;window.geoCallbacks.set(id,{ok,error});window.latestGeo=id;return id},
     clearWatch(id){window.geoCallbacks.delete(id)}
   }});
   window.moveTo=(latitude,longitude)=>window.geoCallbacks.get(window.latestGeo)?.ok({coords:{latitude,longitude},timestamp:Date.now()});
 });
 await page.goto('http://chat.test/card.html');
 await poll(page,()=>typeof Chat!=='undefined'&&!!window._firebaseUser);

 assert.equal(await page.evaluate(()=>isTestMode()),false);
 assert(await page.locator('#toggle-test-mode').isHidden());
 await page.clock.install({time:new Date('2026-12-17T00:00:00Z')});
 await page.clock.pauseAt(new Date('2026-12-17T00:00:01Z'));
 await page.evaluate(()=>{switchTab('quest');openModal(SPOTS.find(s=>s.id===105))});
 assert.equal(await page.evaluate(()=>Chat.isAvailable('okayama')),true);
 assert((await page.locator('#modal-stories').innerText()).includes('請先到此神社打卡'));
 assert.equal(await page.evaluate(()=>Chat.canStart('okayama')),false);
 // Fixture for an ordinary account that has previously visited/stamped Okayama.
 await page.evaluate(()=>{collected.add(105);renderQuests();openModal(SPOTS.find(s=>s.id===105))});
 assert(await page.locator('#modal-actions').getByRole('button',{name:'重置劇情',exact:true}).isHidden());
 await page.getByRole('button',{name:'開始解謎',exact:true}).click();
 await page.waitForSelector('#chat-okayama-start-notice[open]');
 await page.locator('#chat-okayama-start-notice button').click();
 await page.clock.runFor(10000);assert.equal(await page.evaluate(()=>!!Chat.state('okayama').player),false);
 await page.evaluate(()=>{closeModal();switchTab('bag');renderBag()});
 await page.locator('.chat-bag-item').click();
 await poll(page,()=>!!Chat.state('okayama').player);
 await page.clock.runFor(2999);assert.equal(await page.evaluate(()=>Chat.state('okayama').player.messages.length),0);
 await page.clock.runFor(1);
 await page.locator('.chat-conversation').filter({hasText:'岡山神社'}).click();
 await page.evaluate(async()=>{window.publicRows=await Promise.all([1,2,3].map(async n=>csvToObjects(await fetchCSVText(`stories/岡山神社/岡山神社${n}.csv`))))});
 async function advance(){
  for(let i=0;i<100;i++){
   const step=await page.evaluate(()=>{const p=Chat.state('okayama').player;return {gate:p.gate,done:p.completed,type:publicRows[p.stage-1][p.index]['類型'],wait:Math.max(50,(p.dueAt||Date.now())-Date.now()+50)}});
   if(step.done)return;
   if(step.gate){await page.locator('#chat-okayama .chat-read-gate').evaluate(el=>el.click());continue}
   if(step.type==='hint')return;
   if(step.type==='npc'){await page.clock.fastForward(step.wait);continue}
   if(step.type==='player'||step.type==='os'){await page.locator('#chat-okayama [data-screen=chat] .chat-options button').evaluate(el=>el.click());continue}
   if(step.type==='choose'){await page.locator('#chat-okayama .chat-choices button').last().evaluate(el=>el.click());continue}
   throw Error('Unexpected public row '+step.type);
  }
  throw Error('Public playback did not reach a stop');
 }
 async function openBag(){await page.evaluate(()=>{Chat.closeViews();switchTab('bag');renderBag()})}
 async function openConversation(){await openBag();await page.locator('.chat-bag-item').click();await page.locator('.chat-conversation').filter({hasText:'岡山神社'}).click()}
 async function finishTutorial(key){
  await page.waitForFunction(()=>document.querySelector('.dialogue-speaker')?.textContent==='Molly' && document.querySelector('.dialogue-card')?.disabled===false);
  for(let i=0;i<20&&await page.locator('.dialogue-card').count();i++)await page.locator('.dialogue-card').evaluate(el=>el.click());
  await poll(page,key=>!!Chat.state('okayama').player.deviceProgress?.[key],key);
 }
 await advance();
 assert(await page.evaluate(()=>items.has('大高雄雷達終結者')&&items.has('遺構清點清單')));
 await openBag();await page.locator('[data-bag-key="item:大高雄雷達終結者"]').click();
 assert(await page.locator('.radar-simulation').isHidden());
 await finishTutorial('okayama-radar-read');
 await page.locator('.radar-device-header button').click();
 await page.locator('[data-bag-key="item:遺構清點清單"]').click();await finishTutorial('okayama-checklist-read');
 await page.locator('.checklist-header button').click();
 await openConversation();
 await page.locator('#chat-okayama [data-screen=chat] .chat-options').getByRole('button',{name:'繼續劇情',exact:true}).click();
 await poll(page,()=>Chat.state('okayama').player.stage===2);await advance();
 console.log('PASS: normal account stamp gate, chat 3s arrival, chapter 1 and both tutorials, chapter 2');
 // Ordinary controls: game, choice, and radar hints, without test-mode tools.
 await page.locator('#chat-okayama .chat-event-button').click();
 for(let i=0;i<20;i++)await page.locator('.molly-handsome-target').click();
 await page.clock.runFor(50);await page.waitForSelector('.okayama-hint-choice[open]');
 await page.locator('.okayama-hint-choice [data-hint="鳥居"]').click();
 await page.waitForSelector('#okayama-hint-notice[open]');await page.locator('#okayama-hint-notice button').click();
 await openBag();await page.locator('[data-bag-key="item:大高雄雷達終結者"]').click();
 assert(await page.locator('.radar-simulation').isHidden());
 await page.locator('.radar-hint-select').selectOption('鳥居');assert.equal(await page.locator('.radar-hint-dot').count(),1);
 // Feed GPS fixes at the real target coordinates; use the ordinary 50m check-in buttons.
 for(const [label,latitude,longitude] of [['A',22.79652,120.29290],['B',22.79814,120.29104],['C',22.80287,120.29028]]){
  await page.evaluate(coords=>moveTo(coords.latitude,coords.longitude),{latitude,longitude});
  await page.locator(`.radar-checkin[aria-label="${label} 打卡"]`).click();
  await poll(page,label=>!!Chat.state('okayama').player.deviceProgress['okayama-radar-'+label],label);
 }
 await page.locator('.radar-device-header button').click();
 await page.locator('[data-bag-key="item:遺構清點清單"]').click();
 for(const [i,n] of [2,1,4,2,1].entries())await page.locator('.okayama-checklist input').nth(i).fill(String(n));
 await page.locator('.checklist-submit').click();await page.waitForSelector('#okayama-checklist-submit-notice[open]');
 assert.equal(await page.evaluate(()=>items.has('遺構清點清單')),false);
 await page.locator('#okayama-checklist-submit-notice button').click();
 await openConversation();assert.equal(await page.locator('#chat-okayama .chat-event-button').count(),0);
 await page.locator('#chat-okayama [data-screen=chat] .chat-options').getByRole('button',{name:'繼續劇情',exact:true}).click();
 await poll(page,()=>Chat.state('okayama').player.stage===3);await advance();
 await page.clock.runFor(3050);await page.waitForSelector('#chat-okayama-complete[open]');
 assert.equal(await page.locator('#chat-okayama-complete p').textContent(),'恭喜你已完成岡山神社的解謎');
 await page.locator('#chat-okayama-complete button').click();
 await openBag();await page.locator('[data-bag-key="item:大高雄雷達終結者"]').click();
 assert.equal(await page.locator('.radar-hint-select option').count(),6);
 assert.deepEqual(await page.locator('.radar-target-label').allTextContents(),['岡山公園','岡山壽天宮','岡山農工']);
 assert.equal(await page.locator('.radar-target.is-checked').count(),0);
 assert(await page.locator('.radar-simulation').isHidden());
 await page.evaluate(()=>Chat.session('okayama').chapters());assert.equal(await page.locator('#chat-okayama-chapters[open]').count(),0);
 assert.equal(await page.evaluate(()=>isTestMode()),false);
 assert(await page.evaluate(()=>firebaseWrites.some(w=>w.data.chats?.okayama?.player?.completed)));
 await page.locator('.radar-device-header button').click();await page.evaluate(()=>{switchTab('quest');renderQuests()});
 assert.equal(await page.locator('#quest-summary').innerText(),'已完成 1／3 座');
 await page.screenshot({path:'/tmp/okayama-public-completed.png'});
 assert.deepEqual(errors,[]);
 console.log('PASS: ordinary account full Okayama flow, game/hint, real GPS distance check-ins, correct answer/removal, chapter 3/choose/completion, radar unlocks, progress count and tester-only tools');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});
