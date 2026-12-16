const {harness,click,poll}=require('./verify.cjs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('assert/strict'),fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'../..');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try {
  const {page,errors}=await harness(browser);
  for(const file of ['okayama-checklist.css','kaohsiung-radar.css'])await page.addStyleTag({content:fs.readFileSync(path.join(root,file),'utf8')});
  await page.evaluate(()=>{
   window.items=new Map();window.bagOrder=[];window.toDateKey=()=> '2026-12-16';
   window.originalEndingSave=window.saveProgress;
   window.saveProgress=async()=>{await originalEndingSave();window.savedItems=[...items]};
   Object.defineProperty(navigator,'geolocation',{value:{watchPosition(){return 1},clearWatch(){}}});
  });
  for(const file of ['stories/岡山神社/scenario.js','okayama-checklist.js','kaohsiung-radar.js'])await page.addScriptTag({content:fs.readFileSync(path.join(root,file),'utf8')});
  await page.evaluate(()=>Chat.setState('okayama',{started:true,player:{stage:2,index:7,messages:[],deviceProgress:{}}}));
  async function jump(label){
   await page.evaluate(()=>Chat.session('okayama').chapters());
   await page.locator('#chat-okayama-chapters').getByRole('button',{name:label,exact:true}).evaluate(el=>el.click());
   await poll(page,()=>!document.querySelector('#chat-okayama-chapters').open);
  }
  for(const label of ['重置','第一章']) {
   await page.evaluate(()=>{
    items.set('大高雄雷達終結者',{kind:'kaohsiung-radar',acquiredAt:'2026-01-01'});
    items.set('遺構清點清單',{kind:'okayama-checklist'});
    items.set('其他道具',{kind:'other'});
   });
   await jump(label);
   assert.equal(await page.evaluate(()=>items.has('遺構清點清單')),false);
   assert.equal(await page.evaluate(()=>items.get('大高雄雷達終結者').acquiredAt),'2026-01-01');
   assert(await page.evaluate(()=>items.has('其他道具')));
   assert.equal(await page.evaluate(()=>savedItems.some(([name])=>name==='遺構清點清單')),false);
  }
  for(const [label,stage,read,checklist] of [
   ['第三章',3,true,false],['第一章（剛獲得道具）',1,false,true],['第二章',2,true,true],['第二章（開始解謎）',2,true,true],['第三章',3,true,false],
  ]){
   await jump(label);
   const actual=await page.evaluate(()=>{const p=Chat.state('okayama').player;return {stage:p.stage,read:!!p.deviceProgress?.['okayama-radar-read'],checkRead:!!p.deviceProgress?.['okayama-checklist-read'],checklist:items.has('遺構清點清單'),complete:!!p.completed}});
   assert.deepEqual(actual,{stage,read,checkRead:read,checklist,complete:false});
  }
  // A failed jump must restore both state and removed checklist status.
  await page.evaluate(()=>{window.failSave=true;Chat.session('okayama').chapters()});
  await page.locator('#chat-okayama-chapters').getByRole('button',{name:'第二章',exact:true}).evaluate(el=>el.click());
  await poll(page,()=>document.querySelector('#chat-okayama-chapters .chat-chapter-status').textContent.includes('未能儲存'));
  assert.equal(await page.evaluate(()=>items.has('遺構清點清單')),false);
  assert.equal(await page.evaluate(()=>Chat.state('okayama').player.stage),3);
  await page.evaluate(()=>{window.failSave=false;document.querySelector('#chat-okayama-chapters').close()});
  await jump('第二章（開始解謎）');
  await page.evaluate(()=>{
   for(const label of ['A','B','C'])Chat.state('okayama').player.deviceProgress['okayama-radar-'+label]=1;
   GoShinChecklist.open();
  });
  const counts=[2,1,5,2,1];
  for(let i=0;i<5;i++)await page.locator('.okayama-checklist input').nth(i).fill(String(counts[i]));
  // Atomic answer + item removal: saving failure keeps item and checklist open.
  await page.evaluate(()=>window.failSave=true);
  await click(page,'.checklist-submit');
  await page.waitForSelector('#okayama-checklist-submit-notice[open]');
  assert.equal(await page.locator('#okayama-checklist-submit-notice p').textContent(),'未能儲存，請再試一次。');
  assert(await page.evaluate(()=>items.has('遺構清點清單')));
  assert(await page.locator('.okayama-checklist').isVisible());
  await click(page,'#okayama-checklist-submit-notice button');
  await page.evaluate(()=>window.failSave=false);
  await click(page,'.checklist-submit');
  await page.waitForSelector('#okayama-checklist-submit-notice[open]');
  assert.equal(await page.locator('#okayama-checklist-submit-notice p').textContent(),'核對完成！請回到聊天室繼續劇情。');
  assert.equal(await page.evaluate(()=>items.has('遺構清點清單')),false);
  assert.equal(await page.evaluate(()=>savedItems.some(([name])=>name==='遺構清點清單')),false);
  assert(await page.locator('.okayama-checklist').isHidden());
  await click(page,'#okayama-checklist-submit-notice button');
  await page.evaluate(()=>Chat.session('okayama').open(true));
  assert.equal(await page.locator('#chat-okayama .chat-event-button').count(),0);
  await page.locator('#chat-okayama [data-screen="chat"] .chat-options').getByRole('button',{name:'繼續劇情',exact:true}).evaluate(el=>el.click());
  await poll(page,()=>Chat.state('okayama').player.stage===3);
  async function playChoice(field){
   await page.clock.runFor(30000);
   assert.equal(await page.evaluate(()=>Chat.state('okayama').player.index),3);
   assert(await page.locator('#chat-okayama .chat-read-gate').isVisible());
   await click(page,'#chat-okayama .chat-read-gate');
   const choices=page.locator('#chat-okayama .chat-choices button');
   assert.deepEqual(await choices.allTextContents(),['你的自戀程度噁心到我了。','你管這叫做「解謎」？']);
   await choices.nth(field).evaluate(el=>{el.click();el.click()});
   const sent=await page.evaluate(()=>Chat.state('okayama').player.messages.filter(m=>m.key==='3:4'));
   assert.equal(sent.length,1);assert.equal(sent[0].a,field===0?'你的自戀程度噁心到我了。':'你管這叫做「解謎」？');assert.equal(sent[0].b,'');
   const save=await page.evaluate(()=>Chat.data());
   await page.evaluate(async data=>{await Chat.load({chats:data});await Chat.session('okayama').open(true)},save);
   assert.equal(await page.evaluate(()=>Chat.state('okayama').player.messages.filter(m=>m.key==='3:4').length),1);
   await page.clock.runFor(30000);
   assert.equal(await page.evaluate(()=>Chat.state('okayama').player.completed||false),false);
   await click(page,'#chat-okayama .chat-read-gate');
   assert(await page.evaluate(()=>Chat.state('okayama').player.completed));
  }
  await playChoice(0);
  await page.clock.runFor(2999);assert.equal(await page.locator('#chat-okayama-complete[open]').count(),0);
  await page.clock.runFor(1);assert.equal(await page.locator('#chat-okayama-complete[open]').count(),1);
  assert.equal(await page.locator('#chat-okayama-complete p').textContent(),'恭喜你已完成岡山神社的解謎');
  await click(page,'#chat-okayama-complete button');
  const finished=await page.evaluate(()=>Chat.data());
  await page.evaluate(async data=>{await Chat.load({chats:data});GoShinRadar.open()},finished);
  await page.clock.runFor(4000);assert.equal(await page.locator('#chat-okayama-complete[open]').count(),0);
  assert.deepEqual(await page.locator('.radar-target-label').allTextContents(),['岡山公園','岡山壽天宮','岡山農工']);
  assert.equal(await page.locator('.radar-hint-select option').count(),6);
  assert.equal(await page.locator('.radar-completion-status').textContent(),'恭喜你已完成岡山神社的解謎');
  assert(await page.locator('.radar-completion-status').isVisible());
  await page.screenshot({path:'/tmp/okayama-completed-radar.png'});
  await page.setViewportSize({width:390,height:844});await page.screenshot({path:'/tmp/okayama-completed-radar-mobile.png'});
  await page.evaluate(()=>GoShinRadar.close());
  await jump('第三章');await page.evaluate(()=>Chat.session('okayama').open(true));
  await playChoice(1);
  await jump('第二章（開始解謎）');
  await page.clock.runFor(4000);assert.equal(await page.locator('#chat-okayama-complete[open]').count(),0);
  await page.evaluate(()=>GoShinRadar.open());
  assert.deepEqual(await page.locator('.radar-target-label').allTextContents(),['A','B','C']);
  assert(await page.locator('.radar-hint-select').isHidden());assert(await page.locator('.radar-completion-status').isHidden());
  assert.deepEqual(errors,[]);
  console.log('PASS: chapter rebuild/read-state/item restoration + rollback, answer removal transaction, both choices/reload, exact 3s completion notice, radar completion/hints/place names, reset cancels notice');
 } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});
