/* Actual card.html and firebase.js, Firebase transport replaced by an in-memory test double. No cloud writes. */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('assert/strict'),path=require('path'),fs=require('fs');
const root=path.resolve(__dirname,'../..');
async function poll(page,fn){for(let i=0;i<500;i++){if(await page.evaluate(fn))return;await new Promise(r=>setTimeout(r,10));}throw Error('page init timed out')}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{
 const page=await browser.newPage({viewport:{width:800,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  window.firebaseTestUser={uid:'1pI1VKmggjObiF91VeWahkq4Mwn2',displayName:'測試帳號',email:'test@example.test',photoURL:''};
  window.firebaseTestData={taiwanChat:{version:2,started:true,player:{stage:2,index:39,nickname:'加藤',messages:[{key:'1:1',type:'npc',a:'測試訊息',b:'翻譯'}],tasks:{},gate:false,unread:false,dueAt:0,typingAt:0}}};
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
 await page.goto('http://chat.test/card.html');
 await poll(page,()=>typeof Chat!=='undefined'&&!!Chat.state('taiwan')?.player);
 await page.evaluate(()=>switchTab('quest'));
 assert(await page.locator('#toggle-test-mode').isVisible());
 assert.equal(await page.evaluate(()=>isTestMode()),false);
 await page.locator('#toggle-test-mode').click();
 await page.evaluate(()=>{window.collected.add(101);openModal(SPOTS.find(s=>s.id===101));});
 async function inariChoice(label){
   await page.getByRole('button',{name:'重置劇情',exact:true}).click();
   await page.getByRole('button',{name:label,exact:true}).click();
   await page.waitForSelector('#inari-story-test-menu',{state:'detached'});
 }
 await inariChoice('清空解鎖紀錄');
 assert.equal(await page.evaluate(()=>[...window.unlockedStories.keys()].filter(k=>k.startsWith('101:')).length),0);
 await inariChoice('15號開啟');
 assert.equal(await page.evaluate(()=>window.unlockedStories.has('101:reisai-15')),true);
 assert.equal(await page.evaluate(()=>window.unlockedStories.has('101:senza-25')),false);
 await inariChoice('25號開啟');
 assert.equal(await page.evaluate(()=>STORY_COLLECTION_COMPLETION[101].every(id=>window.unlockedStories.has('101:'+id))),true);
 await inariChoice('清空解鎖紀錄');
 assert.equal(await page.evaluate(()=>STORY_COLLECTION_COMPLETION[101].some(id=>window.unlockedStories.has('101:'+id))),false);
 assert.equal(await page.evaluate(()=>window.collected.has(101)),true);
 await page.evaluate(()=>closeModal());
 await page.evaluate(()=>{switchTab('gps');window.collected.delete(101);setRadarTarget(101);});
 assert(await page.locator('#chat-task-cheat').isVisible());
 assert(await page.locator('#chat-task-cheat').isEnabled());
 await page.locator('#chat-task-cheat').click();
 await page.waitForSelector('#checkin-notice[open]');
 assert.equal(await page.evaluate(()=>window.collected.has(101)),true);
 await page.locator('#checkin-notice button').click();
 await poll(page,()=>!checkInBusy);
 await page.evaluate(()=>{closeStory();switchTab('quest');});
 await poll(page,()=>Chat.state('taiwan')?.player?.profile==='relics');
 await page.evaluate(()=>openModal(SPOTS.find(s=>s.id===301)));
 assert(await page.getByRole('button',{name:'重置劇情',exact:true}).isVisible());
 await page.getByRole('button',{name:'繼續解謎',exact:true}).click();
 assert(await page.locator('#chat-taiwan [data-screen=list]').isVisible());
 assert(await page.locator('#chat-taiwan [data-screen=chat]').isHidden());
 await page.evaluate(()=>{Chat.closeViews();openModal(SPOTS.find(s=>s.id===301))});

 await page.getByRole('button',{name:'重置劇情',exact:true}).click();
 assert(await page.getByRole('button',{name:'完結',exact:true}).isVisible());
 await page.getByRole('button',{name:'取消',exact:true}).click();
 await page.evaluate(()=>{closeModal();switchTab('gps');setRadarTarget(Chat.taskKey('taiwan'))});
 assert(await page.locator('#chat-task-cheat').isVisible());
 await page.locator('#chat-task-cheat').click();
 await poll(page,()=>!!Chat.state('taiwan').player.tasks['taiwan-stage2-other-place'].completedAt);
 const writes=await page.evaluate(()=>firebaseWrites);
 assert(writes.some(x=>x.data.chats?.taiwan?.player?.tasks?.['taiwan-stage2-other-place']?.completedAt));
 assert(writes.every(x=>x.data.taiwanChat===null));
 await page.evaluate(()=>{switchTab('bag');renderBag()});
 await page.getByRole('button',{name:/聊天室.*點擊查看所有對話/}).click();
 assert.equal(await page.locator('#chat-taiwan .chat-return[data-chat-close]').innerText(),'← 返回');
 await page.locator('#chat-taiwan .chat-conversation').click();
 await page.getByRole('button',{name:'查看對方個人頁',exact:true}).click();
 assert.equal(await page.locator('#chat-taiwan .profile-followed-article').count(),6);
 await page.setViewportSize({width:375,height:812});
 await page.screenshot({path:'/tmp/tws-chat-verification/profile-mobile.png'});
 await page.evaluate(()=>testAuthSwitch('ordinary-user'));
 await poll(page,()=>window._firebaseUser?.uid==='ordinary-user'&&Chat.state('taiwan')?.player);
 assert(await page.locator('#toggle-test-mode').isHidden());
 assert.equal(await page.evaluate(()=>isTestMode()),false);
 assert.equal(await page.locator('dialog[open]').count(),0);
 // The bag's shared list opens even when its only saved shrine is unavailable.
 await page.evaluate(()=>switchTab('bag'));
 await page.getByRole('button',{name:/聊天室.*點擊查看所有對話/}).click();
 assert(await page.locator('#chat-taiwan [data-screen=list]').isVisible());
 assert.equal(await page.locator('#chat-taiwan .chat-conversation').count(),0);
 assert(await page.locator('#chat-taiwan [data-screen=chat]').isHidden());
 await page.evaluate(()=>Chat.session('taiwan').open(true));
 assert(await page.locator('#chat-taiwan [data-screen=chat]').isHidden());
 await page.locator('#chat-taiwan [data-chat-close]').first().click();
 await page.evaluate(()=>{switchTab('quest');openModal(SPOTS.find(s=>s.id===301))});
 assert(await page.locator('#modal-stories').getByRole('button',{name:'預告',exact:true}).isEnabled());
 await page.locator('#modal-stories').getByRole('button',{name:'預告',exact:true}).click();
 assert.equal(await page.locator('#quest-trailer iframe').getAttribute('src'),'https://www.youtube-nocookie.com/embed/yK5kPbrOa1I?rel=0');
 assert.equal(await page.locator('#quest-shrine-grid .quest-trailer-button').count(),0);
 assert(await page.evaluate(()=>seenTrailers.has('taiwan-teaser-v1')));
 await page.locator('#quest-trailer .modal-close').click();
 await poll(page,()=>!document.querySelector('#quest-trailer iframe'));
 assert.equal(await page.locator('#quest-trailer iframe').count(),0);
 assert(await page.locator('#modal-stories').getByRole('button',{name:'預告',exact:true}).isEnabled());
 assert.equal(await page.evaluate(()=>Chat.isAvailable('taiwan')),false);
 assert((await page.locator('#quest-shrine-grid').innerText()).includes('維修中'));
 await page.evaluate(()=>{Chat.state('taiwan').player.completed=true;renderQuests();renderBag()});
 assert.equal(await page.locator('#quest-summary').innerText(),'已完成 1／3 座');
 assert.equal(await page.locator('#bag-stats > div').nth(1).locator('strong').innerText(),'1');
 await page.evaluate(()=>{closeModal();switchTab('gps');setRadarTarget(Chat.taskKey('taiwan'))});
 assert(await page.locator('#chat-task-cheat').isHidden());
 assert.equal(await page.evaluate(()=>Chat.completeTask({cheat:true})),false);
 // Placeholder shrines reuse the info card but expose only the development notice.
 await page.evaluate(()=>switchTab('quest'));
 for(const name of ['台中神社','鳳山神社']) {
   const card=page.locator('#quest-shrine-grid').getByRole('button',{name:name+'，開發中',exact:true});
   assert((await card.getAttribute('class')).includes('is-development'));
   await card.click();
   assert.equal(await page.locator('#modal-title').innerText(),name);
   assert(await page.locator('#modal-stories').getByRole('button',{name:'開發中，就要開放了',exact:true}).isDisabled());
   assert.equal(await page.locator('#modal-actions').innerText(),'');
   await page.evaluate(()=>closeModal());
 }
 assert.equal(await page.locator('#quest-summary').innerText(),'已完成 1／3 座');
 // Development stays visible but is excluded from both progress totals in either mode.
 await page.evaluate(()=>{Chat.session('taiwan').config.development=true;switchTab('quest');renderQuests();renderBag();openModal(SPOTS.find(s=>s.id===301))});
 assert(await page.locator('#modal-stories').getByRole('button',{name:'預告',exact:true}).isEnabled());
 assert.equal(await page.locator('#quest-summary').innerText(),'已完成 0／2 座');
 assert.equal(await page.locator('#bag-stats > div').nth(1).locator('strong').innerText(),'0');
 assert.equal(await page.locator('#quest-shrine-grid .is-development').count(),3);
 await page.evaluate(()=>{closeModal();setTestModeUser({uid:'1pI1VKmggjObiF91VeWahkq4Mwn2'})});
 await page.locator('#toggle-test-mode').click();
 assert.equal(await page.evaluate(()=>Chat.isAvailable('taiwan')),true);
 assert.equal(await page.locator('#quest-summary').innerText(),'已完成 0／2 座');
 assert.equal(await page.locator('#quest-shrine-grid .is-maintenance').count(),0);
 assert.equal(await page.locator('#quest-shrine-grid .is-development').count(),0);
 await page.evaluate(()=>openModal(SPOTS.find(s=>s.id===301)));
 assert(await page.getByRole('button',{name:'重置劇情',exact:true}).isVisible());
 await page.evaluate(()=>{Chat.session('taiwan').config.development=false;setTestModeUser(window._firebaseUser);closeModal()});
 // Reopen only inside this test to retain coverage of ordinary stamp gating.
 await page.evaluate(()=>{Chat.session('taiwan').config.maintenance=false});

 // Fresh account: only published shrines, independent stamp vs puzzle progress, numeric order.
 await page.evaluate(async()=>{Chat.clear();collected.clear();quests.clear();unlockedStories.clear();switchTab('quest')});
 assert.equal(await page.locator('#quest-shrine-grid .stamp-card').count(),5);
 assert.deepEqual(await page.locator('#quest-shrine-grid .stamp-name').allTextContents(),await page.evaluate(()=>questShrineEntries().map(e=>e.spot.name)));
 assert.equal(await page.locator('#quest-summary').innerText(),'已完成 0／3 座');
 await page.evaluate(()=>openModal(SPOTS.find(s=>s.id===105)));
 assert.equal(await page.locator('#modal-title').innerText(),'岡山神社');
 assert((await page.locator('#modal-stories').innerText()).includes('請先到此神社打卡'));
 assert.equal(await page.evaluate(()=>Chat.isAvailable('okayama')),true);
 assert(await page.locator('#modal-actions').getByRole('button',{name:'重置劇情',exact:true}).isHidden());
 await page.evaluate(()=>closeModal());
 await page.evaluate(()=>openModal(SPOTS.find(s=>s.id===301)));
 assert((await page.locator('#modal-stories').innerText()).includes('請先到此神社打卡'));
 assert.equal(await page.evaluate(()=>Chat.canStart('taiwan')),false);
 await page.evaluate(()=>{closeModal();collected.add(301);renderQuests();openModal(SPOTS.find(s=>s.id===301))});
 assert(await page.getByRole('button',{name:'開始解謎',exact:true}).isEnabled());
 assert.equal(await page.locator('#quest-summary').innerText(),'已完成 0／3 座');
 await page.evaluate(()=>{closeModal();renderGallery();switchTab('gallery')});
 assert((await page.locator('#gallery-grid .is-collected').count())>=1);
 await page.evaluate(()=>{switchTab('quest');openModal(SPOTS.find(s=>s.id===301))});
 await page.getByRole('button',{name:'開始解謎',exact:true}).click();
 await poll(page,()=>Chat.state('taiwan')?.started);
 assert((await page.locator('#quest-shrine-grid').innerText()).includes('進行中'));
 await page.evaluate(()=>{closeModal();Chat.state('taiwan').player={stage:4,index:42,messages:[],tasks:{},completed:true,profile:'burnt'};renderQuests()});
 assert.equal(await page.locator('#quest-summary').innerText(),'已完成 1／3 座');
 await page.evaluate(()=>renderBag());
 assert.equal(await page.locator('#bag-stats > div').nth(1).locator('strong').innerText(),'1');
 assert(Math.abs(parseFloat(await page.locator('#quest-total-fill').evaluate(el=>el.style.width))-100/3)<.001);
 assert.equal(await page.locator('#quest-shrine-grid .is-collected').count(),1);
 await page.evaluate(()=>{window.noticeTest=showCheckInNotice(SPOTS.find(s=>s.id===301))});
 assert(!(await page.locator('#checkin-notice').innerText()).includes('已解鎖'));
 await page.locator('#checkin-notice').getByRole('button',{name:'知道了',exact:true}).click();await page.evaluate(()=>noticeTest);

 // Inari completes only with the three exact unlocked story IDs, regardless of extra stories.
 await page.evaluate(()=>{Chat.clear();collected.add(101);unlockedStories.clear();unlockedStories.set('101:unrelated','2026-11-28');renderQuests()});
 const collection=['101:reisai-15','101:senza-25','101:kowa-25'];
 for(let i=0;i<collection.length;i++){
  await page.evaluate(key=>{unlockedStories.set(key,'2026-11-28');renderQuests()},collection[i]);
  assert.equal(await page.evaluate(()=>questShrineEntries().find(e=>e.spot.id===101).completed),i===2);
  assert.equal(await page.locator('#quest-summary').innerText(),i===2?'已完成 1／3 座':'已完成 0／3 座');
  await page.evaluate(()=>renderBag());
  assert.equal(await page.locator('#bag-stats > div').nth(1).locator('strong').innerText(),i===2?'1':'0');
 }
 assert(Math.abs(parseFloat(await page.locator('#quest-total-fill').evaluate(el=>el.style.width))-100/3)<.001);
 assert((await page.locator('#quest-shrine-grid .stamp-card').first().innerText()).includes('已完成'));
 // The check must not write new quest progress or change the original calendar conditions.
 assert.equal(await page.evaluate(()=>quests.size),0);
 assert.deepEqual(await page.evaluate(()=>STORIES[101].variants.filter(v=>v.lines.length).map(v=>v.when)),[{day:[15]},{day:[25]},{day:[25]}]);
 console.log('PASS: Inari 1/3 and 2/3 incomplete, exact 3/3 completed, unrelated stories ignored, original date rules unchanged');
 // Actual check-in must notify before playing a non-quest short story.
 await page.evaluate(()=>{Chat.clear();collected.clear();quests.clear();unlockedStories.clear();AI_CONFIG.mode='off';closeModal();switchTab('gps');radar.target='auto';const spot=SPOTS.find(s=>s.id===101);window.pendingCheck=processCheckIn(spot.lat,spot.lng)});
 await page.locator('#checkin-notice').waitFor({state:'visible'});
 assert((await page.locator('#checkin-notice').innerText()).includes('已解鎖此神社的劇情'));
 assert.equal(await page.evaluate(()=>storyState),null);
 await page.getByRole('button',{name:'知道了',exact:true}).click();
 await page.evaluate(()=>pendingCheck);
 // Not all days have a short story; ensure one eligible fixture exercises the same production path.
 await page.evaluate(()=>{if(storyState)closeStory();STORIES[101].variants.push({key:'checkin-test',title:'測試短篇',when:null,lines:[{type:'say',text:'短篇',speaker:'狐狸'}]});unlockedStories.clear();const spot=SPOTS.find(s=>s.id===101);window.pendingCheck=processCheckIn(spot.lat,spot.lng)});
 await page.locator('#checkin-notice').waitFor({state:'visible'});
 assert.equal(await page.evaluate(()=>storyState),null);
 await page.getByRole('button',{name:'知道了',exact:true}).click();await page.evaluate(()=>pendingCheck);
 assert(await page.locator('#story').evaluate(el=>el.classList.contains('open')));
 await page.evaluate(()=>{closeStory();renderQuests()});
 assert.equal(await page.locator('#quest-summary').innerText(),'已完成 0／3 座');
 await page.evaluate(()=>{const spot=SPOTS.find(s=>s.id===301);window.pendingCheck=processCheckIn(spot.lat,spot.lng)});
 await page.locator('#checkin-notice').waitFor({state:'visible'});
 assert((await page.locator('#checkin-notice').innerText()).includes('任務需要前往指定地點'));
 await page.getByRole('button',{name:'知道了',exact:true}).click();await page.evaluate(()=>pendingCheck);
 assert.equal(await page.evaluate(()=>Chat.canStart('taiwan')),true);
 await page.setViewportSize({width:375,height:812});await page.evaluate(()=>switchTab('quest'));
 assert(await page.locator('#tab-quest').evaluate(el=>el.scrollWidth<=innerWidth));
 assert.equal(await page.locator('.quest-account-id').evaluate(el=>getComputedStyle(el).position),'static');
 await page.screenshot({path:'/tmp/tws-chat-verification/quest-page-mobile.png'});
 console.log('PASS: quest shrine cards/count/status, stamp gating, legacy continuation, check-in notice before short story, mobile layout');
 await page.evaluate(()=>{switchTab('gps');radar.target='auto';const spot=SPOTS.find(s=>s.id===101);window.pendingCheck=processCheckIn(spot.lat,spot.lng)});
 await page.locator('#checkin-notice').waitFor({state:'visible'});
 await page.evaluate(()=>testAuthSwitch(null));
 await page.evaluate(()=>pendingCheck);assert.equal(await page.evaluate(()=>storyState),null);

 assert.deepEqual(await page.evaluate(()=>Chat.data()),{});
 // Bag acquisition order survives Firestore object field reordering.
 await page.evaluate(()=>{window.firebaseTestData={items:{'舊道具乙':{date:'2026-11-29'},'舊道具甲':{date:'2026-11-28'}}};return testAuthSwitch('bag-order-user')});
 await poll(page,()=>window._firebaseUser?.uid==='bag-order-user'&&window.items.has('舊道具甲'));
 await page.evaluate(()=>switchTab('bag'));
 const names=()=>page.locator('#bag-list .bag-name').allTextContents();
 assert.deepEqual(await names(),['舊道具甲','舊道具乙']);
 await page.evaluate(()=>{items.set('先拿道具',{acquiredAt:'2026-11-30T00:00:00Z'});renderBag();Chat.setState('okayama',{started:true,startedAt:'2026-11-30T01:00:00Z',player:{stage:1,index:0,profile:'initial',messages:[],tasks:{},gate:false,unread:false,dueAt:0,typingAt:0}});renderBag();items.set('後拿道具',{acquiredAt:'2026-11-30T02:00:00Z'});renderBag();Chat.setState('taiwan',{started:true,startedAt:'2026-11-30T03:00:00Z',player:{stage:1,index:0,profile:'initial',messages:[],tasks:{},gate:false,unread:false,dueAt:0,typingAt:0,memory:true,memoryAcquiredAt:'2026-11-30T04:00:00Z'}});renderBag()});
 const expected=['舊道具甲','舊道具乙','先拿道具','聊天室›','後拿道具','回憶'];
 assert.deepEqual(await names(),expected);
 await page.evaluate(async()=>{await saveProgress();const saved=structuredClone(firebaseWrites.at(-1).data);saved.items=Object.fromEntries(Object.entries(saved.items).reverse());window.firebaseTestData=saved;await testAuthSwitch('reloaded-user')});
 await poll(page,()=>window._firebaseUser?.uid==='reloaded-user'&&window.items.has('後拿道具'));
 await page.evaluate(()=>{switchTab('bag');renderBag()});
 assert.deepEqual(await names(),expected);
 assert.equal(await page.evaluate(()=>firebaseWrites.at(-1).data.bagOrder.length),6);
 await page.evaluate(()=>{items.delete('先拿道具');renderBag();items.set('先拿道具',{acquiredAt:new Date().toISOString()});renderBag()});
 assert.equal((await names()).at(-1),'先拿道具');
 console.log('PASS: bag acquisition order, chat/reward interleaving, saved order after field reordering and account reload');
 await page.evaluate(()=>testAuthSwitch(null));
 assert.deepEqual(await page.evaluate(()=>Chat.data()),{});
 assert.deepEqual(errors,[]);
 console.log('PASS: actual card.html + firebase.js login/migration, Firestore new format, quest entry, radar cheat, bag/profile, ordinary account, logout');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
