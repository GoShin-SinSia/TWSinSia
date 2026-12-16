const {harness,poll}=require('./verify.cjs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('assert/strict'),fs=require('fs'),path=require('path');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{
  const {page,errors}=await harness(browser);
  await page.addScriptTag({content:fs.readFileSync(path.join(__dirname,'../../stories/岡山神社/scenario.js'),'utf8')});
  await page.evaluate(async()=>{
   window.toDateKey=()=> '2026-12-17';window.testEnabled=true;window.isTestMode=()=>testEnabled;
   window.hintIndex=csvToObjects(await fetchCSVText('stories/岡山神社/岡山神社1.csv')).length-1;
   window.realInventorySave=window.saveProgress;
   window.saveProgress=async()=>{await realInventorySave();window.savedInventory=[...items]};
   window.seedInventory=()=>{window.items=new Map([['遺構清點清單',{kind:'okayama-checklist'}],['大高雄雷達終結者',{kind:'kaohsiung-radar'}],['其他道具',{kind:'other'}]])};
  });
  const cases=[null,{started:false},{started:true},
   {started:true,player:{stage:1,index:0,messages:[],effects:{}}},
   {started:true,player:{stage:2,index:7,messages:[],deviceProgress:{'okayama-checklist-submitted':1}}},
   {started:true,player:{stage:3,index:0,messages:[]}},
  ];
  for(const state of cases){
   await page.evaluate(async state=>{seedInventory();await Chat.load({chats:{okayama:state}})},state);
   assert.equal(await page.evaluate(()=>items.has('遺構清點清單')),false);
   assert(await page.evaluate(()=>items.has('大高雄雷達終結者')&&items.has('其他道具')));
   assert.equal(await page.evaluate(()=>savedInventory.some(([name])=>name==='遺構清點清單')),false);
  }
  // The actual mode toggle path repairs an unstarted inventory and keeps the radar.
  await page.evaluate(()=>{Chat.setState('okayama',{started:false});seedInventory();testEnabled=false;Chat.refreshTestMode()});
  await poll(page,()=>!Chat.session('okayama').busy);
  assert.equal(await page.evaluate(()=>items.has('遺構清點清單')),false);
  // Properly awarded first-hint / chapter-2 checklists survive switching to normal mode.
  for(const stage of [1,2]){
   await page.evaluate(async stage=>{
    seedInventory();testEnabled=true;
    await Chat.load({chats:{okayama:{started:true,player:{stage,index:stage===1?hintIndex:7,messages:[],gate:false,effects:{},deviceProgress:{}}}}});
    testEnabled=false;Chat.refreshTestMode();
   },stage);
   await poll(page,()=>!Chat.session('okayama').busy);
   assert(await page.evaluate(()=>items.has('遺構清點清單')));
  }
  // A failed cleanup save restores the item; retry clears it permanently.
  await page.evaluate(async()=>{
   seedInventory();window.failSave=true;
   await Chat.load({chats:{okayama:{started:false}}});
  });
  assert(await page.evaluate(()=>items.has('遺構清點清單')));
  await page.evaluate(async()=>{window.failSave=false;await Chat.session('okayama').reconcileItems()});
  assert.equal(await page.evaluate(()=>items.has('遺構清點清單')),false);
  assert(await page.evaluate(()=>items.has('大高雄雷達終結者')));
  assert.deepEqual(errors,[]);
  console.log('PASS: stale checklist cleanup on login/mode switch, valid checklist retained, radar/other items preserved, saved removal and failure rollback/retry');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
