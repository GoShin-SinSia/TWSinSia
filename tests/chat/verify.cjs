/* Run with Node and Playwright. BASELINE_DIR optionally records/checks the pre-refactor playback. */
const fs = require('fs'), path = require('path'), assert = require('assert/strict'), crypto = require('crypto');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '../..');
const evidence = '/tmp/tws-chat-verification'; fs.mkdirSync(evidence, {recursive:true});
const baseline = process.env.BASELINE_DIR;
const clockOffsets = new WeakMap();
async function harness(browser, legacy = false) {
  const page = await browser.newPage({viewport:{width:800,height:900}}), errors=[];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('http://chat.test/**', async route => {
    let rel = decodeURIComponent(new URL(route.request().url()).pathname).slice(1);
    if (!rel) return route.fulfill({contentType:'text/html',body:'<!doctype html><html><head></head><body><div id="modal-stories"></div><div id="bag-list"></div><div id="result-banner"></div><button id="chat-task-cheat" hidden></button></body></html>'});
    let file = path.join(legacy ? baseline : root, rel);
    if (!fs.existsSync(file)) file = path.join(root,rel);
    if (!fs.existsSync(file)) return route.fulfill({status:404,body:'missing'});
    let body=fs.readFileSync(file);
    // Live Server injects before every matching SVG but adds only one payload to Content-Length.
    // Exercise its response transformation so article fragments with repeated SVG cannot regress.
    if(!legacy && rel.endsWith('/articles/grand-hotel-photos.html')) {
      const html=body.toString(), injection='<script>'+('/* live reload fixture */'.repeat(80))+'</script>';
      const tag=html.match(/<\/body>/i)?.[0] || html.match(/<\/svg>/i)?.[0];
      if(tag)body=Buffer.from(html.replace(new RegExp(tag,'gi'),injection+tag)).subarray(0,body.length+Buffer.byteLength(injection));
    }
    if (legacy && /台灣神宮4.csv$/.test(rel)) body=Buffer.from(body.toString().replace(/\r?\n43,end[^\n]*$/,''));
    const ext=path.extname(file), contentType=({'.json':'application/json','.html':'text/html','.png':'image/png','.csv':'text/csv'})[ext]||'text/javascript';
    return route.fulfill({body,contentType});
  });
  await page.goto('http://chat.test/');
  await page.clock.install({time:new Date('2026-11-23T00:00:00Z')});
  await page.clock.pauseAt(new Date('2026-11-23T00:00:01Z'));
  await page.addStyleTag({content:':root{--cream:#fdf6e9;--ink:#391e15;--ink-light:#75452e;--red-dark:#943025;--gold-deep:#c4a46b}*{box-sizing:border-box}body{font-family:sans-serif}'+fs.readFileSync(path.join(root,'shrine-chat.css'),'utf8')+fs.readFileSync(path.join(root,'notifications/notice.css'),'utf8')});
  await page.evaluate(() => {
    window._firebaseUser={uid:'tester'};window.saveProgress=async()=>{if(window.failSave)throw Error('test save failure');window.saved=(window.ChatForTests ? ChatForTests.data() : structuredClone(window.taiwanChat));};
    window.renderBag=()=>{};window.isTestMode=()=>true;window.currentModalIsQuest=false;
    window.radar={target:'auto'};window.SPOTS=[{id:301,lat:25,lng:121,radius:50}];
    window.fillRadarTargets=()=>{};window.drawRadar=()=>{};
    window.haversine=(a,b,c,d)=>Math.hypot(a-c,b-d)*111000;
  });
  const files=legacy?['csv.js','shrine-chat.js','shrine-chat-player.js','shrine-profile.js']:['csv.js','notifications/notice.js','chat/registry.js','chat/profile.js','chat/photo-presentation.js','chat/runtime.js','stories/台灣神宮/scenario.js'];
  for (const file of files) await page.addScriptTag({content:fs.readFileSync(path.join(legacy?baseline:root,file),'utf8')});
  await page.evaluate(async legacy=>{
    window.legacy=legacy;
    window.testState=()=>legacy?window.taiwanChat:Chat.state('taiwan');
    window.testOpen=()=>legacy?openTaiwanChat():Chat.session('taiwan').open();
    window.testRows=[];
    for(let i=1;i<=4;i++)testRows.push(csvToObjects(await(await fetch(`stories/台灣神宮/台灣神宮${i}.csv`)).text()));
    if(legacy) window.taiwanChat={started:true};
    else {window.ChatForTests=Chat;Chat.setState('taiwan',{started:true});}
    await testOpen();
  },legacy);
  await page.waitForFunction(()=>testState()?.player);
  return {page,errors};
}
async function snap(page, tag) {
  const result = await page.evaluate(tag=>{
    const p=testState().player, root=document.querySelector('.shrine-chat[open]');
    const row=testRows[p.stage-1][p.index];
    const displayed = root?.querySelector('[data-screen=chat]')?.hidden ? 'list':'chat';
    return {tag,time:Date.now(),dueAt:p.dueAt,typingAt:p.typingAt,stage:p.stage,index:p.index,gate:!!p.gate,nickname:p.nickname||'',removed:!!p.removed,completed:!!p.completed,memory:!!p.memory,
      messages:p.messages.map(m=>[m.key,m.type,m.a,m.b,m.red||'']),
      tasks:Object.fromEntries(Object.entries(p.tasks||{}).map(([k,v])=>[k,!!v.completedAt])),
      screen:displayed, draft:root?.querySelector('.chat-scripted-draft')?.textContent||'',
      blackout:!!document.querySelector('.chat-blackout[open]'),
      os:root?.querySelector(p.removed?'.chat-ending .chat-os-text':'.chat-options .chat-os-text')?.textContent||''};
  },tag);
  const offset=clockOffsets.get(page)||0;result.time-=offset;if(result.dueAt)result.dueAt-=offset;if(result.typingAt)result.typingAt-=offset;return result;
}
async function poll(page,fn,arg){for(let i=0;i<500;i++){if(await page.evaluate(fn,arg))return;await new Promise(r=>setTimeout(r,10));}throw Error('Condition failed: '+await page.evaluate(()=>JSON.stringify({player:{stage:testState()?.player?.stage,index:testState()?.player?.index},errors:[...document.querySelectorAll('.chat-chapter-status,[role=status],.chat-save-error')].map(e=>e.textContent)})));}
async function click(page,selector) {await page.locator(selector).evaluate(el=>el.click());}
async function profileCheck(page, legacy, phase) {
  await click(page,'.shrine-chat[open] [data-profile]');
  const root=page.locator('.shrine-chat[open]');
  const count=await root.locator('.profile-followed-article').count();
  assert.equal(count,phase===2?6:0);
  if(phase===1 && !legacy){
    assert(await root.locator('[data-profile-photo]').isHidden());
    await click(page,'.shrine-chat[open] [data-chat-back]');return;
  }
  const label=await root.locator('[data-profile-photo]').textContent();
  assert(label.startsWith(phase===3?'IMG-03066':'IMG-0306'));
  if(phase===2){
    const content=[];
    for(let i=0;i<6;i++){
      await root.locator('.profile-followed-article').nth(i).evaluate(el=>el.click());
      if(!legacy)await root.locator('[data-article-body][data-loaded=true]').last().waitFor({state:'attached'});
      const article=root.locator('.relics-site:not([hidden])');
      content.push((await article.innerText()).replace(/\s+/g,' ').trim());
      const like=article.locator('.relics-like');await like.evaluate(el=>el.click());assert.equal(await like.getAttribute('aria-pressed'),'true');await like.evaluate(el=>el.click());
      await article.locator('[data-article-back]').evaluate(el=>el.click());
    }
    fs.writeFileSync(path.join(evidence,legacy?'articles-before.json':'articles-after.json'),JSON.stringify(content,null,2));
  }
  await click(page,'.shrine-chat[open] [data-profile-photo]');
  if(phase===3 && !legacy){await poll(page,()=>document.querySelector('[data-screen="profile-photo"]').dataset.photoReady==='true');await page.clock.runFor(3000);clockOffsets.set(page,(clockOffsets.get(page)||0)+3000);}
  const box=await root.locator('.chat-profile-photo').getAttribute('viewBox');
  fs.writeFileSync(path.join(evidence,`${legacy?'before':'after'}-photo${phase}.txt`),box);
  await click(page,'.shrine-chat[open] [data-photo-back]');
  await click(page,'.shrine-chat[open] [data-chat-back]');
}
async function fullPlayback(browser, legacy){
  const {page,errors}=await harness(browser,legacy),trace=[];
  await page.clock.runFor(3000);
  await click(page,'.shrine-chat[open] .chat-conversation');
  const visited=new Set();
  for(let turn=0;turn<400;turn++){
    const info=await page.evaluate(()=>{const p=testState().player,r=testRows[p.stage-1][p.index];return {stage:p.stage,index:p.index,gate:p.gate,completed:p.completed,dueAt:p.dueAt,now:Date.now(),deleting:p.deleting,row:r};});
    trace.push(await snap(page,`${info.stage}:${info.index}:${!!info.gate}`));
    if(info.index===0)console.log(legacy?'before':'after', 'chapter',info.stage);
    if(info.completed)break;
    if(info.gate){await click(page,'.shrine-chat[open] .chat-history .chat-action:not(.chat-translate)');continue;}
    const type=info.row['類型'];
    if(type==='npc'||type==='think'){await page.clock.fastForward(Math.max(50,info.dueAt-info.now+50));continue;}
    if(type==='blank'){await page.clock.runFor(50);await page.clock.fastForward(Number(info.row['秒數'])*1000+50);continue;}
    if(type==='type'){
      await page.clock.runFor(1300);trace.push(await snap(page,'partial-type'));
      await page.clock.fastForward(1000+Array.from(info.row['訊息A']).length*100+200);continue;
    }
    if(type==='click_delete'){
      await click(page,'.shrine-chat[open] [data-screen=chat] .chat-options button');
      trace.push(await snap(page,'blackout-start'));
      await page.clock.runFor(950);trace.push(await snap(page,'blackout-950'));
      await page.clock.runFor(400);trace.push(await snap(page,'partial-delete'));
      await page.clock.runFor(3000);continue;
    }
    if(type==='hint'){
      if(!visited.has(info.stage)){visited.add(info.stage);await profileCheck(page,legacy,info.stage);}
      await page.evaluate(async legacy=>{
        const p=testState().player;
        if(legacy){radar.target='chat-task';await completeChatTask({cheat:true});}
        else {radar.target=Chat.taskKey('taiwan');await Chat.completeTask({cheat:true});}
      },legacy);
      await click(page,'.shrine-chat[open] [data-screen=chat] .chat-options button');
      await poll(page,stage=>testState().player.stage===stage,info.stage+1);continue;
    }
    if(type==='os'||type==='player'){
      const removed=await page.evaluate(()=>testState().player.removed);
      await click(page,removed?'.shrine-chat[open] .chat-ending button':'.shrine-chat[open] [data-screen=chat] .chat-options button');continue;
    }
    throw Error('Unexpected row '+JSON.stringify(info));
  }
  assert(await page.evaluate(()=>testState().player.completed));
  await page.clock.runFor(9950);assert.equal(await page.evaluate(()=>!!testState().player.memory),false);
  await page.clock.runFor(50);assert.equal(await page.evaluate(()=>testState().player.memory),true);
  const notice=page.getByRole('dialog',{name:'獲得物品',exact:true});assert(await notice.isVisible());
  await notice.getByRole('button',{name:'知道了',exact:true}).evaluate(el=>el.click());
  await page.clock.runFor(12000);assert.equal(await page.locator('.chat-memory-dialog[open]').count(),0);
  assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(evidence,legacy?'before-trace.json':'after-trace.json'),JSON.stringify(trace));
  await page.close();return trace;
}
async function main(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{
  let before;
  if(baseline)before=await fullPlayback(browser,true);
  const after=await fullPlayback(browser,false);
  if(before){assert.deepEqual(after,before);assert.deepEqual(JSON.parse(fs.readFileSync(evidence+'/articles-after.json')),JSON.parse(fs.readFileSync(evidence+'/articles-before.json')));}
  const hashes = trace => trace.map(point => ({tag:point.tag,sha256:crypto.createHash('sha256').update(JSON.stringify(point)).digest('hex')}));
  const golden = path.join(__dirname,'taiwan-baseline.json');
  if(before && process.env.RECORD_BASELINE) fs.writeFileSync(golden,JSON.stringify(hashes(before),null,2)+'\n');
  if(fs.existsSync(golden)) assert.deepEqual(hashes(after),JSON.parse(fs.readFileSync(golden)));
  for(const phase of [2]) if(before)assert.equal(fs.readFileSync(`${evidence}/after-photo${phase}.txt`,'utf8'),fs.readFileSync(`${evidence}/before-photo${phase}.txt`,'utf8'));
  console.log(`PASS: all four chapters (${after.length} checkpoints), hints/profile/articles, typing/deletion/blackout, disappearance, exact 10s reward`);
 }finally{await browser.close();}
}
module.exports={harness,click,snap,poll};
if(require.main===module)main().catch(e=>{console.error(e);process.exit(1)});
