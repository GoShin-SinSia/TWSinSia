const {harness,click,poll}=require('./verify.cjs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('assert/strict'),fs=require('fs'),path=require('path');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{
 const {page,errors}=await harness(browser);
 const legacy=(stage,index,extra={})=>({version:2,started:true,player:{stage,index,messages:[{key:'1:1',type:'npc',a:'測試',b:'test',red:''}],tasks:{},gate:false,unread:false,dueAt:0,typingAt:0,...extra}});
 // Migrate existing saves at each profile boundary, preserve original row/message progress.
 const stages=[
  legacy(2,38),
  legacy(2,39,{nickname:'加藤',tasks:{'taiwan-stage1-underground':{completedAt:1}}}),
  legacy(3,0,{nickname:'加藤',tasks:{'taiwan-stage2-other-place':{activatedAt:1,completedAt:1}}}),
  legacy(3,46,{nickname:'加藤',tasks:{'taiwan-stage2-other-place':{activatedAt:1,completedAt:1}}}),
 ];
 const profiles=['initial','relics','relics','burnt'];
 for(let i=0;i<stages.length;i++){
  await page.evaluate(data=>Chat.load({taiwanChat:data}),stages[i]);
  assert.equal(await page.evaluate(()=>Chat.state('taiwan').player.profile),profiles[i]);
  assert.equal(await page.evaluate(()=>Chat.state('taiwan').player.index),stages[i].player.index);
  await page.evaluate(()=>Chat.session('taiwan').open(true));
  await click(page,'#chat-taiwan [data-profile]');
  assert.equal(await page.locator('#chat-taiwan [data-profile-photo]').isVisible(),i>0);
  if(i>0)assert((await page.locator('#chat-taiwan [data-profile-photo]').textContent()).startsWith(i===3?'IMG-03066':'IMG-0306'));

 }
 await page.evaluate(async()=>{const snapshot=Chat.data();await Chat.load({chats:snapshot,taiwanChat:{started:true}})});
 assert.equal(await page.evaluate(()=>Chat.state('taiwan').player.profile),'burnt');
 await page.evaluate(()=>Chat.load({chats:{taiwan:null},taiwanChat:{started:true}}));
 assert.equal(await page.evaluate(()=>Chat.state('taiwan')),null);
 console.log('PASS: legacy migration, hint profile timing, new save precedence/reset');
 // Leaving an active blank resets the full visible wait; automatic typing resumes without duplicate sends.
 await page.evaluate(data=>Chat.load({chats:{taiwan:data}}),legacy(3,42,{nickname:'加藤',tasks:{'taiwan-stage2-other-place':{activatedAt:1,completedAt:1}}}));
 await page.evaluate(()=>Chat.session('taiwan').open(true));
 await page.clock.runFor(3000);
 await click(page,'#chat-taiwan [data-profile]');
 await page.clock.fastForward(9000);
 assert.equal(await page.evaluate(()=>testState().player.index),42);
 await click(page,'#chat-taiwan [data-chat-back]');
 await page.clock.runFor(6950);assert.equal(await page.evaluate(()=>testState().player.index),42);
 await page.clock.runFor(50);assert.equal(await page.evaluate(()=>testState().player.index),43);
 await page.evaluate(data=>Chat.load({chats:{taiwan:data}}),legacy(4,14,{nickname:'加藤',profile:'burnt'}));
 await page.evaluate(()=>Chat.session('taiwan').open(true));
 await page.clock.runFor(1250);
 await click(page,'#chat-taiwan [data-profile]');
 await page.clock.fastForward(10000);assert.equal(await page.evaluate(()=>testState().player.index),14);
 await click(page,'#chat-taiwan [data-chat-back]');
 await page.clock.runFor(50);await page.clock.fastForward(5000);
 assert.equal(await page.evaluate(()=>testState().player.messages.filter(m=>m.key==='4:15').length),1);
 const replaySaved=await page.evaluate(()=>Chat.data());await page.evaluate(data=>Chat.load({chats:data}),replaySaved);
 assert.equal(await page.evaluate(()=>testState().player.messages.filter(m=>m.key==='4:15').length),1);
 console.log('PASS: blank restarts after leaving, typing replay sends exactly once, reload preserves message');

 // Same engine, independent second shrine, shared list and independent task target.
 await page.addScriptTag({content:fs.readFileSync(path.join(__dirname,'fixtures/scenario.js'),'utf8')});
 await page.evaluate(data=>Chat.load({chats:{taiwan:data,fixture:{started:true}}}),legacy(2,39,{nickname:'加藤',tasks:{'taiwan-stage1-underground':{completedAt:1}}}));
 await page.evaluate(()=>Chat.session('fixture').open());
 await page.clock.fastForward(3000);
 await click(page,'#chat-fixture .chat-conversation:last-child');
 await click(page,'#chat-fixture .chat-history .chat-action:not(.chat-translate)');
 await click(page,'#chat-fixture [data-screen=chat] .chat-options button');
 await page.clock.runFor(50);await page.clock.fastForward(1100);
 assert.equal(await page.evaluate(()=>Chat.state('fixture').player.nickname),'另一位角色');
 assert.equal(await page.evaluate(()=>Chat.taskTargets().length),2);
 await page.evaluate(async()=>{radar.target=Chat.taskKey('fixture');await Chat.completeTask({cheat:true});});
 assert.equal(await page.evaluate(()=>!!Chat.state('taiwan').player.tasks['taiwan-stage2-other-place'].completedAt),false);
 await click(page,'#chat-fixture [data-screen=chat] .chat-options button');
 await poll(page,()=>Chat.state('fixture').player.stage===2);
 await page.clock.runFor(50);await page.clock.fastForward(2000);
 await click(page,'#chat-fixture [data-screen=chat] .chat-options button');
 assert.equal(await page.evaluate(()=>Chat.state('fixture').player.completed),true);
 assert.equal(await page.evaluate(()=>!!Chat.state('fixture').player.memory),false);
 assert.equal(await page.evaluate(()=>!!Chat.state('taiwan').player.completed),false);
 console.log('PASS: second shrine uses existing types, separate state/task/completion, shared list');
 // GPS and save failures must not mark the target complete.
 await page.evaluate(async data=>{await Chat.load({chats:{taiwan:data}});radar.target=Chat.taskKey('taiwan')},stages[1]);
 assert.equal(await page.evaluate(()=>Chat.completeTask({lat:0,lng:0})),false);
 await page.evaluate(()=>{window.failSave=true});
 assert.equal(await page.evaluate(()=>Chat.completeTask({cheat:true})),false);
 assert.equal(await page.evaluate(()=>!!Chat.state('taiwan').player.tasks['taiwan-stage2-other-place'].completedAt),false);
 await page.evaluate(()=>{window.failSave=false});
 assert.equal(await page.evaluate(()=>Chat.completeTask({cheat:true})),true);
 console.log('PASS: GPS range, save failure rollback and retry');
 // Data errors stop playback; no accidental EOF completion/reward.
 await page.evaluate(()=>{Chat.register({id:'broken',title:'壞檔',spotId:998,stages:[{label:'第一章',file:'tests/chat/fixtures/no-end.csv',onEnd:api=>api.finish()}]});Chat.setState('broken',{started:true});return Chat.session('broken').open()});
 assert((await page.locator('#chat-broken .chat-save-error').innerText()).includes('必須以 hint、hint_read 或 end 結束'));
 assert.equal(await page.evaluate(()=>!!Chat.state('broken').player?.completed),false);
 console.log('PASS: malformed EOF rejected without ending or reward');
 // Jump menu reuses hooks and starts exact reward delay at completion.
 await page.evaluate(()=>{window.collected=new Set();Chat.session('taiwan').chapters()});
 await page.getByRole('button',{name:'重置',exact:true}).evaluate(el=>el.click());
 await poll(page,()=>!Chat.session('taiwan').busy && Chat.state('taiwan')===null);
 assert.equal(await page.evaluate(()=>Chat.canStart('taiwan')),false);
 await page.evaluate(()=>Chat.session('taiwan').chapters());
 await page.getByRole('button',{name:'第一章',exact:true}).evaluate(el=>el.click());
 await poll(page,()=>!Chat.session('taiwan').busy && Chat.state('taiwan')?.unlocked);
 assert.equal(await page.evaluate(()=>Chat.canStart('taiwan')),true);
 assert.equal(await page.evaluate(()=>!!Chat.state('taiwan').started),false);
 assert.equal(await page.evaluate(()=>!!Chat.state('taiwan').player),false);
 await page.clock.fastForward(30000);
 assert.equal(await page.evaluate(()=>!!Chat.state('taiwan').player),false);
 await page.evaluate(()=>Chat.session('taiwan').renderEntry(document.getElementById('modal-stories')));
 await page.getByRole('button',{name:'開始解謎',exact:true}).evaluate(el=>el.click());
 await poll(page,()=>!!Chat.state('taiwan')?.started && !Chat.session('taiwan').busy);
 await page.locator('[data-chat-start-notice][open]').waitFor();
 assert((await page.locator('[data-chat-start-notice]').innerText()).includes('請到行囊裡打開聊天室，開始解謎。'));
 assert.equal(await page.locator('[data-chat-start-notice]').evaluate(el=>getComputedStyle(el).paddingTop),'40px');
 await page.locator('[data-chat-start-notice] button').evaluate(el=>el.click());
 await page.evaluate(()=>Chat.session('taiwan').open());
 assert.equal(await page.locator('[data-chat-start-notice][open]').count(),0);
 await poll(page,()=>Chat.state('taiwan')?.player?.stage===1);
 assert.equal(await page.evaluate(()=>collected.size),0);
 await page.evaluate(()=>{collected.add(301);Chat.session('taiwan').chapters()});
 await page.getByRole('button',{name:'重置',exact:true}).evaluate(el=>el.click());
 await poll(page,()=>!Chat.session('taiwan').busy && Chat.state('taiwan')===null);
 assert.equal(await page.evaluate(()=>Chat.canStart('taiwan')),true);
 assert.deepEqual(await page.evaluate(()=>[...collected]),[301]);
 await page.evaluate(()=>Chat.session('taiwan').chapters());
 await page.getByRole('button',{name:'第四章',exact:true}).evaluate(el=>el.click());
 await poll(page,()=>Chat.state('taiwan')?.player?.stage===4 && !Chat.session('taiwan').busy);
 assert.equal(await page.evaluate(()=>Chat.state('taiwan').player.profile),'burnt');
 assert.equal(await page.evaluate(()=>Chat.state('taiwan').player.nickname),'加藤');
 assert.equal(await page.evaluate(()=>Object.keys(Chat.state('taiwan').player.tasks).length),3);
 assert.equal(await page.evaluate(()=>!!Chat.state('taiwan').player.removed),false);
 await page.evaluate(()=>Chat.session('taiwan').chapters());
 await page.getByRole('button',{name:'完結',exact:true}).evaluate(el=>el.click());
 await poll(page,()=>Chat.state('taiwan').player.completed && !Chat.session('taiwan').busy);
 await page.clock.fastForward(9950);assert.equal(await page.evaluate(()=>!!Chat.state('taiwan').player.memory),false);
 await page.clock.runFor(50);assert.equal(await page.evaluate(()=>Chat.state('taiwan').player.memory),true);
 await page.getByRole('button',{name:'知道了',exact:true}).evaluate(el=>el.click());
 const saved=await page.evaluate(()=>Chat.data());
 await page.evaluate(saved=>Chat.load({chats:saved}),saved);
 await page.clock.fastForward(11000);
 assert.equal(await page.locator('[data-chat-reward-notice][open]').count(),0);
 await page.evaluate(()=>{const list=document.getElementById('bag-list');list.replaceChildren();Chat.appendBag(list)});
 await page.getByRole('button',{name:'回憶',exact:true}).evaluate(el=>el.click());
 for(const viewport of [{width:800,height:900},{width:375,height:812}]){
  await page.setViewportSize(viewport);
  await page.locator('#chat-taiwan-reward img').evaluate(img=>img.decode());
  assert(await page.locator('#chat-taiwan-reward').evaluate(el=>{const i=el.querySelector('img').getBoundingClientRect(),r=el.getBoundingClientRect();return i.width>0&&Math.abs(i.width/i.height-1.5)<.02&&r.width<=innerWidth&&r.height<=innerHeight}));
 }
 await page.screenshot({path:'/tmp/tws-chat-verification/memory-mobile.png'});
 await page.evaluate(()=>Chat.clear());
 assert.equal(await page.locator('dialog[open]').count(),0);
 assert.deepEqual(await page.evaluate(()=>Chat.data()),{});
 assert.deepEqual(errors,[]);
 console.log('PASS: jump replay, completion reward, reload no duplicate, fit photo desktop/mobile, logout cleanup');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
