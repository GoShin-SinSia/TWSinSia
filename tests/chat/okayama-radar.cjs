/* Actual card.html and firebase.js, Firebase transport replaced by an in-memory test double. No cloud writes. */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('assert/strict'),path=require('path'),fs=require('fs');
const root=path.resolve(__dirname,'../..');
async function poll(page,fn){for(let i=0;i<500;i++){if(await page.evaluate(fn))return;await new Promise(r=>setTimeout(r,10));}throw Error('page init timed out')}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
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
 await page.locator('#toggle-test-mode').click();
 await page.evaluate(async()=>{
   window.collected.add(105);
   const rows=csvToObjects(await fetchCSVText('stories/岡山神社/岡山神社1.csv'));
   Chat.setState('okayama',{version:3,started:true,player:{stage:1,index:rows.length-1,messages:[],tasks:{},effects:{},gate:false,dueAt:0,typingAt:0,nickname:'Molly'}});
   await Chat.session('okayama').start();
   window.items.set('大高雄雷達終結者',{kind:'kaohsiung-radar'});
   GoShinRadar.open();
 });
 const card=page.locator('.kaohsiung-radar .dialogue-card');
 await page.waitForFunction(()=>document.querySelector('.dialogue-text')?.textContent.includes('你不會介意'));
 assert.equal(await page.locator('.dialogue-portrait').count(),0);
 const radarBefore=await page.locator('.kaohsiung-radar').boundingBox();
 let dialogueBox=await card.boundingBox();
 assert(dialogueBox.x>=0&&dialogueBox.x+dialogueBox.width<=390);
 assert(dialogueBox.width>radarBefore.width);
 assert(Math.abs(dialogueBox.y+dialogueBox.height-(844-12))<2);
 await page.setViewportSize({width:1280,height:900});
 await page.screenshot({path:'/tmp/okayama-dialogue-desktop.png'});
 dialogueBox=await card.boundingBox();
 assert.equal(Math.round(dialogueBox.width),900);
 assert(Math.abs(dialogueBox.y+dialogueBox.height-880)<2);
 await page.setViewportSize({width:390,height:844});
 await page.screenshot({path:'/tmp/okayama-radar-tutorial.png'});
 await card.click();
 await page.getByRole('button',{name:'關閉雷達'}).click();
 assert.equal(await page.evaluate(()=>!!Chat.state('okayama').player.deviceProgress?.['okayama-radar-read']),false);
 await page.evaluate(()=>GoShinRadar.open());
 await page.waitForFunction(()=>document.querySelector('.dialogue-text')?.textContent.includes('你不會介意'));
 for(let i=0;i<8;i++)await card.click();
 assert.equal(await page.evaluate(()=>!!Chat.state('okayama').player.deviceProgress?.['okayama-radar-read']),false);
 assert((await card.innerText()).includes('後面會考'));
 await card.click();
 await page.waitForFunction(()=>!!Chat.state('okayama').player.deviceProgress?.['okayama-radar-read']);
 assert.equal(await card.count(),0);
 const radarAfter=await page.locator('.kaohsiung-radar').boundingBox();
 assert(Math.abs(radarAfter.height-radarBefore.height)<2,'Dialogue must not change radar height');
 // 測試模式拖曳使用相同位置判定；延遲到達的 GPS 回呼不得覆蓋模擬位置。
 const simulation=page.getByRole('checkbox',{name:'拖曳模擬位置'});
 assert(await simulation.isVisible());
 await page.evaluate(()=>{window.oldLocationCallback=window.geoCallbacks.get(window.latestGeo).ok});
 const writesBeforeDrag=await page.evaluate(()=>window.firebaseWrites.length);
 await simulation.check();
 assert.equal(await page.evaluate(()=>window.geoCallbacks.size),0);
 const display=await page.locator('.radar-device-display').boundingBox();
 async function dragSelf(x,y){
   const self=await page.locator('.radar-self').boundingBox();
   await page.mouse.move(self.x+self.width/2,self.y+self.height/2);
   await page.mouse.down();await page.mouse.move(x,y,{steps:8});await page.mouse.up();
 }
 const pointA=await page.locator('.radar-target').first().boundingBox();
 await dragSelf(pointA.x+pointA.width/2,pointA.y+pointA.height/2);
 assert(await page.getByRole('button',{name:'A 打卡',exact:true}).isVisible());
 const mockPosition=await page.locator('.radar-self').getAttribute('style');
 await page.evaluate(()=>oldLocationCallback({coords:{latitude:25,longitude:121}}));
 assert.equal(await page.locator('.radar-self').getAttribute('style'),mockPosition);
 assert.equal(await page.evaluate(()=>window.firebaseWrites.length),writesBeforeDrag,'Dragging must not save gameplay progress');
 await page.screenshot({path:'/tmp/okayama-radar-drag.png'});
 await dragSelf(display.x+2,display.y+2);
 assert(await page.getByRole('button',{name:'A 打卡',exact:true}).isHidden());
 await simulation.uncheck();
 assert.equal(await page.evaluate(()=>window.geoCallbacks.size),1);
 await page.evaluate(()=>moveTo(25,121));
 assert(await page.locator('.radar-self').isHidden());
 await page.evaluate(()=>moveTo(22.79652+51/111194.9266,120.29290));
 assert(await page.getByRole('button',{name:'A 打卡',exact:true}).isHidden());
 await page.evaluate(()=>moveTo(22.79652+49/111194.9266,120.29290));
 assert(await page.getByRole('button',{name:'A 打卡',exact:true}).isVisible());
 const size=await page.getByRole('button',{name:'A 打卡',exact:true}).boundingBox();assert(size.width>=44&&size.height>=44);
 await page.evaluate(()=>{window.originalSave=window.saveProgress;window.saveProgress=async()=>{throw Error('test storage failure')}});
 await page.getByRole('button',{name:'A 打卡',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('.radar-action-status').textContent.includes('未能儲存'));
 assert.equal(await page.locator('.radar-target.is-checked').count(),0);
 await page.evaluate(()=>window.saveProgress=window.originalSave);
 await simulation.check();
 const aForCheckIn=await page.locator('.radar-target').first().boundingBox();
 await dragSelf(aForCheckIn.x+aForCheckIn.width/2,aForCheckIn.y+aForCheckIn.height/2);
 await page.getByRole('button',{name:'A 打卡',exact:true}).click();
 await page.waitForFunction(()=>document.querySelectorAll('.radar-target.is-checked').length===1);
 await simulation.uncheck();
 for(const [label,lat,lng] of [['B',22.79814,120.29104],['C',22.80287,120.29028]]){
   await page.evaluate(([lat,lng])=>moveTo(lat,lng),[lat,lng]);
   await page.getByRole('button',{name:label+' 打卡',exact:true}).click();
   await page.waitForFunction(label=>!!Chat.state('okayama').player.deviceProgress?.['okayama-radar-'+label],label);
 }
 assert.equal(await page.locator('.radar-target.is-checked').count(),3);
 assert.equal(await page.evaluate(()=>window.collected.size),1);
 await page.evaluate(()=>{GoShinRadar.close();GoShinRadar.open()});
 assert.equal(await card.count(),0);
 assert.equal(await simulation.isChecked(),false);
 assert.equal(await page.locator('.radar-target.is-checked').count(),3);
 await page.evaluate(()=>{GoShinRadar.close();Chat.session('okayama').open(true)});
 await page.waitForSelector('#chat-okayama[open]');
 assert.equal(await page.locator('#chat-okayama').getByRole('button',{name:'繼續劇情',exact:true}).count(),0);
 // 由實際清單教學完成閱讀條件，不能靠打開視窗或看到最後一句就通過。
 await page.evaluate(()=>{Chat.closeViews();GoShinChecklist.open()});
 const checklistCard=page.locator('.okayama-checklist .dialogue-card');
 const submit=page.locator('.okayama-checklist .checklist-submit');
 const submitNotice=page.locator('#okayama-checklist-submit-notice');
 await submit.evaluate(el=>el.click());
 assert.equal(await submitNotice.count(),0,'Unread tutorial must not react to submit');
 await page.waitForFunction(()=>document.querySelector('.okayama-checklist .dialogue-text')?.textContent.includes('你來啦'));
 await checklistCard.click();
 await page.getByRole('button',{name:'關閉清單',exact:true}).click();
 assert.equal(await page.evaluate(()=>!!Chat.state('okayama').player.deviceProgress?.['okayama-checklist-read']),false);
 await page.evaluate(()=>{GoShinChecklist.open();GoShinChecklist.close();GoShinChecklist.open()});
 await page.waitForFunction(()=>document.querySelector('.okayama-checklist .dialogue-text')?.textContent.includes('你來啦'));
 const checklistBefore=await page.locator('.okayama-checklist').boundingBox();
 for(let i=0;i<6;i++)await checklistCard.click();
 assert.equal(await page.locator('.okayama-checklist .dialogue-highlight-red').innerText(),'完成三個地點的打卡');
 assert.equal(await page.locator('.okayama-checklist .dialogue-highlight-red').evaluate(el=>getComputedStyle(el).color),'rgb(179, 38, 30)');
 await page.screenshot({path:'/tmp/okayama-checklist-red-mobile.png'});
 await page.setViewportSize({width:1280,height:900});
 assert.equal(Math.round((await checklistCard.boundingBox()).width),900);
 await page.screenshot({path:'/tmp/okayama-checklist-red-desktop.png'});
 await page.setViewportSize({width:390,height:844});
 await checklistCard.click();
 assert.equal(await page.locator('.okayama-checklist .dialogue-highlight-red').count(),0);
 await checklistCard.click();
 assert.equal(await page.evaluate(()=>!!Chat.state('okayama').player.deviceProgress?.['okayama-checklist-read']),false);
 await page.evaluate(()=>{window.saveProgress=async()=>{throw Error('checklist save failure')}});
 await checklistCard.click();
 await page.waitForFunction(()=>document.querySelector('.checklist-dialogue-host')?.textContent.includes('未能儲存'));
 assert.equal(await page.evaluate(()=>!!Chat.state('okayama').player.deviceProgress?.['okayama-checklist-read']),false);
 await page.evaluate(()=>window.saveProgress=window.originalSave);
 await page.locator('.checklist-dialogue-host').getByRole('button',{name:'重試',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('.okayama-checklist .dialogue-text')?.textContent.includes('你來啦'));
 for(let i=0;i<9;i++)await checklistCard.click();
 await page.waitForFunction(()=>!!Chat.state('okayama').player.deviceProgress?.['okayama-checklist-read']);
 assert.equal(await checklistCard.count(),0);
 await submit.click();
 await submitNotice.waitFor({state:'visible'});
 assert((await submitNotice.innerText()).includes('請在閱讀完兩個新道具的使用教學後，回到聊天室繼續劇情。'));
 assert.deepEqual(await submitNotice.evaluate(el=>{
   const style=getComputedStyle(el),button=getComputedStyle(el.querySelector('button'));
   return [style.paddingTop,style.paddingRight,getComputedStyle(el.querySelector('p')).marginBottom,button.paddingTop,button.paddingRight];
 }),['40px','24px','28px','6px','12px']);
 await submit.evaluate(el=>el.click());
 assert.equal(await submitNotice.count(),1);
 await page.screenshot({path:'/tmp/okayama-checklist-submit-notice.png'});
 await submitNotice.getByRole('button',{name:'知道了',exact:true}).click();
 await submitNotice.waitFor({state:'detached'});
 assert(await page.locator('.okayama-checklist').isVisible());
 await submit.click();
 await page.keyboard.press('Escape');
 await submitNotice.waitFor({state:'detached'});
 assert(await page.locator('.okayama-checklist').isVisible());
 await page.evaluate(async()=>{
   window.beforeSubmitPlayer=structuredClone(Chat.state('okayama').player);
   const p=Chat.state('okayama').player;p.stage=2;p.index=0;p.gate=false;
   Chat.session('okayama').stop();await Chat.session('okayama').start();
 });
 await submit.click();await submitNotice.waitFor({state:'visible'});
 await submitNotice.getByRole('button',{name:'知道了',exact:true}).click();
 await page.evaluate(()=>{const p=Chat.state('okayama').player;p.index=7;p.gate=true});
 await submit.click();await submitNotice.waitFor({state:'visible'});
 await submitNotice.getByRole('button',{name:'知道了',exact:true}).click();
 await page.evaluate(()=>{Chat.state('okayama').player.gate=false});
 await submit.click();await submitNotice.waitFor({state:'visible'});
 assert.equal(await submitNotice.locator('p').textContent(),'答案有誤，再接再厲！');
 await submitNotice.getByRole('button',{name:'知道了',exact:true}).click();
 // At 2-hint, none/partial check-ins require the radar reminder; all three release it.
 for(const labels of [[],['A'],['A','B'],['B','C']]) {
   await page.evaluate(labels=>{
     const progress=Chat.state('okayama').player.deviceProgress;
     for(const label of ['A','B','C'])delete progress['okayama-radar-'+label];
     for(const label of labels)progress['okayama-radar-'+label]=Date.now();
   },labels);
   await submit.click();await submitNotice.waitFor({state:'visible'});
   assert.equal(await submitNotice.locator('p').textContent(),'請先完成雷達的全部打卡');
   await submitNotice.getByRole('button',{name:'知道了',exact:true}).click();
 }
 await page.evaluate(()=>{const p=Chat.state('okayama').player;for(const label of ['A','B','C'])p.deviceProgress['okayama-radar-'+label]=Date.now()});
 await submit.click();await submitNotice.waitFor({state:'visible'});
 assert.equal(await submitNotice.locator('p').textContent(),'答案有誤，再接再厲！');
 await submitNotice.getByRole('button',{name:'知道了',exact:true}).click();
 const fillCounts=async values=>{for(let i=0;i<values.length;i++)await page.locator('.okayama-checklist tbody input').nth(i).fill(String(values[i]))};
 for(const values of [[0,1,4,2,1],[2,0,4,2,1],[2,1,3,2,1],[2,1,4,0,1],[2,1,4,2,0]]) {
   await fillCounts(values);await submit.click();await submitNotice.waitFor({state:'visible'});
   assert.equal(await submitNotice.locator('p').textContent(),'答案有誤，再接再厲！');
   assert.equal(await page.evaluate(()=>!!Chat.state('okayama').player.deviceProgress['okayama-checklist-submitted']),false);
   await submitNotice.getByRole('button',{name:'知道了',exact:true}).click();
 }
 await fillCounts([2,1,4,2,1]);
 await page.evaluate(()=>{window.saveProgress=async()=>{throw Error('answer save failure')}});
 await submit.click();await submitNotice.waitFor({state:'visible'});
 assert.equal(await submitNotice.locator('p').textContent(),'未能儲存，請再試一次。');
 assert.equal(await page.evaluate(()=>!!Chat.state('okayama').player.deviceProgress['okayama-checklist-submitted']),false);
 await submitNotice.getByRole('button',{name:'知道了',exact:true}).click();
 await page.evaluate(()=>window.saveProgress=window.originalSave);
 for(const stone of [4,5]) {
   await page.evaluate(()=>delete Chat.state('okayama').player.deviceProgress['okayama-checklist-submitted']);
   await page.evaluate(()=>{items.set('遺構清點清單',{kind:'okayama-checklist'});GoShinChecklist.open()});
   await fillCounts([2,1,stone,2,1]);await submit.click();await submitNotice.waitFor({state:'visible'});
   assert.equal(await submitNotice.locator('p').textContent(),'核對完成！請回到聊天室繼續劇情。');
   assert(await page.evaluate(()=>!!Chat.state('okayama').player.deviceProgress['okayama-checklist-submitted']));
   assert(await page.evaluate(()=>!!window.firebaseWrites.at(-1).data.chats.okayama.player.deviceProgress['okayama-checklist-submitted']));
   await submitNotice.getByRole('button',{name:'知道了',exact:true}).click();
 }
 await page.evaluate(()=>{items.set('遺構清點清單',{kind:'okayama-checklist'});GoShinChecklist.open()});
 await page.evaluate(()=>delete Chat.state('okayama').player.deviceProgress['okayama-checklist-submitted']);
 for(const input of await page.locator('.okayama-checklist tbody input').all())await input.fill('');
 await page.evaluate(async()=>{
   Object.assign(Chat.state('okayama').player,window.beforeSubmitPlayer);
   Chat.session('okayama').stop();await Chat.session('okayama').start();
 });
 assert(Math.abs((await page.locator('.okayama-checklist').boundingBox()).height-checklistBefore.height)<2);
 await page.evaluate(()=>{GoShinChecklist.close();GoShinChecklist.open()});
 assert.equal(await checklistCard.count(),0);
 await page.evaluate(()=>{GoShinChecklist.close();Chat.session('okayama').open(true)});
 assert(await page.locator('#chat-okayama').getByRole('button',{name:'繼續劇情',exact:true}).isVisible());
 await page.evaluate(()=>{Chat.closeViews();window.firebaseTestData=structuredClone(window.firebaseWrites.at(-1).data)});
 await page.evaluate(()=>testAuthSwitch(null));
 await page.evaluate(()=>testAuthSwitch('1pI1VKmggjObiF91VeWahkq4Mwn2'));
 await poll(page,()=>!!Chat.state('okayama')?.player?.deviceProgress?.['okayama-radar-C']);
 if(!await page.evaluate(()=>isTestMode()))await page.locator('#toggle-test-mode').click();
 await page.evaluate(()=>GoShinRadar.open());
 assert.equal(await card.count(),0);
 assert.equal(await simulation.isChecked(),false);
 assert.equal(await page.locator('.radar-target.is-checked').count(),3);
 await page.screenshot({path:'/tmp/okayama-radar-checked.png'});
 await page.evaluate(()=>{GoShinRadar.close();GoShinChecklist.open()});
 assert.equal(await checklistCard.count(),0);
 await page.evaluate(()=>GoShinChecklist.close());
 await page.evaluate(()=>{GoShinRadar.close();Chat.session('okayama').chapters()});
 const checkpoint=page.locator('#chat-okayama-chapters').getByRole('button',{name:'第一章（剛獲得道具）',exact:true});
 await page.evaluate(()=>{
   Chat.state('okayama').startedAt ||= '2026-11-30T00:00:00.000Z';
   window.checkpointStartedAt=Chat.state('okayama').startedAt;
   window.items.delete('大高雄雷達終結者');window.items.delete('遺構清點清單');
   window.items.set('保留測試道具',{kind:'test'});
   window.checkpointSave=window.saveProgress;
   window.saveProgress=async()=>{throw Error('checkpoint save failure')};
 });
 await checkpoint.click();
 await page.waitForFunction(()=>document.querySelector('#chat-okayama-chapters .chat-chapter-status').textContent.includes('未能儲存'));
 assert.equal(await page.evaluate(()=>!!Chat.state('okayama').player.deviceProgress['okayama-radar-C']),true);
 assert.equal(await page.evaluate(()=>window.items.has('大高雄雷達終結者')),false);
 await page.evaluate(()=>window.saveProgress=window.checkpointSave);
 await checkpoint.click();
 await page.waitForSelector('#chat-okayama-chapters[open]',{state:'hidden'});
 assert.equal(await page.evaluate(()=>Chat.state('okayama').player.stage),1);
 assert.equal(await page.evaluate(()=>Object.keys(Chat.state('okayama').player.deviceProgress||{}).length),0);
 assert.equal(await page.evaluate(()=>Chat.state('okayama').startedAt===window.checkpointStartedAt),true);
 assert.equal(await page.evaluate(()=>window.items.has('大高雄雷達終結者')&&window.items.has('遺構清點清單')&&window.items.has('保留測試道具')),true);
 assert.equal(await page.evaluate(()=>window.collected.has(105)),true);
 assert.equal(await page.evaluate(()=>Chat.state('okayama').player.messages.length>20),true);
 await page.evaluate(()=>Chat.session('okayama').open(true));
 await page.waitForSelector('#chat-okayama[open]');
 assert.equal(await page.locator('#chat-okayama [data-screen="chat"] .chat-options').innerText(),await page.evaluate(async()=>{
   const rows=csvToObjects(await fetchCSVText('stories/岡山神社/岡山神社1.csv'));
   return rows.at(-1)['訊息A'];
 }));
 // 反向順序：清單先看完仍不能通過，再完成雷達後才滿足 hint_read。
 await page.evaluate(()=>{Chat.closeViews();GoShinChecklist.open()});
 await page.waitForFunction(()=>document.querySelector('.okayama-checklist .dialogue-text')?.textContent.includes('你來啦'));
 for(let i=0;i<9;i++)await checklistCard.click();
 await page.waitForFunction(()=>!!Chat.state('okayama').player.deviceProgress?.['okayama-checklist-read']);
 assert.equal(await page.evaluate(()=>!!Chat.state('okayama').player.deviceProgress?.['okayama-radar-read']),false);
 await submit.click();await submitNotice.waitFor({state:'visible'});
 await page.evaluate(()=>GoShinChecklist.close());
 await submitNotice.waitFor({state:'detached'});
 await page.evaluate(()=>Chat.session('okayama').open(true));
 assert.equal(await page.locator('#chat-okayama').getByRole('button',{name:'繼續劇情',exact:true}).count(),0);
 await page.evaluate(()=>{Chat.closeViews();GoShinRadar.open()});
 await page.waitForFunction(()=>document.querySelector('.dialogue-text')?.textContent.includes('你不會介意'));
 assert.equal(await page.locator('.radar-target.is-checked').count(),0);
 for(let i=0;i<9;i++)await card.click();
 await page.waitForFunction(()=>!!Chat.state('okayama').player.deviceProgress?.['okayama-radar-read']);
 await page.evaluate(()=>{GoShinRadar.close();Chat.session('okayama').open(true)});
 assert(await page.locator('#chat-okayama').getByRole('button',{name:'繼續劇情',exact:true}).isVisible());
 await page.evaluate(()=>Chat.closeViews());
 await page.evaluate(()=>{GoShinRadar.close();Chat.session('okayama').chapters()});
 await page.locator('#chat-okayama-chapters').getByRole('button',{name:'重置',exact:true}).click();
 await page.waitForFunction(()=>!Chat.state('okayama'));
 assert.equal(await page.evaluate(()=>window.collected.has(105)),true);
 // Notification callback runs once for button, Escape and programmatic close.
 await page.evaluate(()=>{
   window.noticeAcknowledgements=0;
   window.showTestNotice=()=>GoShinNotice.show({id:'generic-test-notice',message:'測試通知',onClose:()=>window.noticeAcknowledgements++});
   showTestNotice();showTestNotice();
 });
 assert.equal(await page.locator('#generic-test-notice').count(),1);
 await page.locator('#generic-test-notice button').click();
 assert.equal(await page.evaluate(()=>window.noticeAcknowledgements),1);
 await page.evaluate(()=>showTestNotice());await page.keyboard.press('Escape');
 assert.equal(await page.evaluate(()=>window.noticeAcknowledgements),2);
 await page.evaluate(()=>{showTestNotice();document.getElementById('generic-test-notice').close()});
 await page.waitForFunction(()=>window.noticeAcknowledgements===3);
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.evaluate(async()=>{
   const host=document.createElement('div');document.body.append(host);window.playerHost=host;
   window.invalidPortrait=await DialoguePlayer.play({container:host,file:'stories/岡山神社/岡山雷達1.csv'});
   window.playAbort=new AbortController();
   window.playResult=DialoguePlayer.play({container:host,file:'stories/岡山神社/岡山雷達1.csv',portrait:{enabled:false},signal:playAbort.signal,typeMs:1000});
 });
 assert.equal(await page.evaluate(()=>window.invalidPortrait.status),'error');
 await page.waitForFunction(()=>document.querySelector('.dialogue-speaker')?.textContent==='Molly');
 await page.locator('.dialogue-card').click();
 assert((await page.locator('.dialogue-text').innerText()).includes('你不會介意'));
 assert.equal(await page.locator('.dialogue-speaker').innerText(),'Molly');
 await page.evaluate(()=>playAbort.abort());
 assert.equal(await page.evaluate(async()=>(await playResult).status),'cancelled');
 // 紅字需逐字出現、重複字串全部標示，HTML 樣式文字仍是純文字。
 await page.route('**/test-red.csv',route=>route.fulfill({contentType:'text/csv',body:'編號,說話者,類型,訊息A,紅字A\n1,Molly,talk,紅字🙂紅字<b>安全</b>,紅字\n2,Molly,talk,下一句,'}));
 await page.evaluate(()=>{
   window.redController=new AbortController();
   window.redResult=DialoguePlayer.play({container:playerHost,file:'test-red.csv',portrait:{enabled:false},typeMs:50,signal:redController.signal});
 });
 await page.waitForFunction(()=>document.querySelector('.dialogue-highlight-red')?.textContent==='紅',{polling:5});
 await page.locator('.dialogue-card').click();
 assert.equal(await page.locator('.dialogue-text').innerText(),'紅字🙂紅字<b>安全</b>');
 assert.equal(await page.locator('.dialogue-highlight-red').count(),2);
 assert.equal(await page.locator('.dialogue-text b').count(),0);
 await page.locator('.dialogue-card').click();
 assert.equal(await page.locator('.dialogue-highlight-red').count(),0);
 await page.evaluate(()=>redController.abort());
 assert.equal(errors.length,0,errors.join('\n'));
 console.log('PASS: red text during typing/reveal, both checklist/radar completion orders, checklist cancel/retry/reload/reset; shared talk player, required portrait setting, type/reveal/cancel, first-view completion and no replay, strict 49/51m check-in, save failure rollback, three red points, reload persistence, reset and two-item hint_read gate');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
