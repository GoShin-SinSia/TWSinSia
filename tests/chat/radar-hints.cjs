const {harness}=require('./verify.cjs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('assert/strict'),fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'../..');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try {
  const {page,errors}=await harness(browser);
  await page.addStyleTag({content:fs.readFileSync(path.join(root,'kaohsiung-radar.css'),'utf8')});
  await page.evaluate(()=>{
   window.items=new Map([['大高雄雷達終結者',{kind:'kaohsiung-radar'}]]);
   Object.defineProperty(navigator,'geolocation',{value:{watchPosition(ok){window.hintGeo=ok;return 1},clearWatch(){}}});
  });
  for(const file of ['stories/岡山神社/scenario.js','kaohsiung-radar.js'])await page.addScriptTag({content:fs.readFileSync(path.join(root,file),'utf8')});
  await page.evaluate(()=>{
   Chat.setState('okayama',{started:true,player:{stage:2,index:7,messages:[],deviceProgress:{'okayama-radar-read':1,'okayama-hint-earned-1':1}}});
   GoShinRadar.open();
  });
  const menu=page.locator('.radar-hint-select'),dots=page.locator('.radar-hint-dot');
  assert(await menu.isHidden());assert.equal(await dots.count(),0);
  await page.evaluate(()=>{
   GoShinRadar.close();
   for(const name of ['狛犬','鳥居','石燈籠','神轎','手水舍水槽'])Chat.state('okayama').player.deviceProgress['okayama-hint-'+name]=Date.now();
   GoShinRadar.open();
  });
  assert.deepEqual(await menu.locator('option').allTextContents(),['不顯示提示','狛犬','鳥居','石燈籠','神轎','手水舍水槽']);
  const expected={狛犬:[[22.798145,120.29104]],鳥居:[[22.79667,120.29256]],石燈籠:[[22.79817,120.29135],[22.80287,120.29028]],神轎:[[22.79891,120.29126]],手水舍水槽:[[22.79817,120.29135]]};
  for(const [name,points] of Object.entries(expected)) {
   await menu.selectOption(name);assert.equal(await dots.count(),points.length);
   for(let i=0;i<points.length;i++){
    const [lat,lng]=points[i],style=await dots.nth(i).evaluate(e=>({x:parseFloat(e.style.left),y:parseFloat(e.style.top)}));
    assert(Math.abs(style.x-(50+(lng-120.29159)*111320*Math.cos(22.799695*Math.PI/180)/10))<1e-4);
    assert(Math.abs(style.y-(50-(lat-22.799695)*111320/10))<1e-4);
   }
  }
  await menu.selectOption('石燈籠');
  const shrineButtons=page.locator('.radar-shrine-nav button');
  assert.deepEqual(await shrineButtons.allTextContents(),['岡山神社','鳳山神社','高雄神社']);
  assert(await shrineButtons.nth(1).isDisabled());assert(await shrineButtons.nth(2).isDisabled());
  const currentDots=await dots.evaluateAll(nodes=>nodes.map(n=>n.style.cssText));
  await shrineButtons.nth(0).click();
  assert.equal(await menu.inputValue(),'石燈籠');
  assert.deepEqual(await dots.evaluateAll(nodes=>nodes.map(n=>n.style.cssText)),currentDots);

  assert.equal(await page.locator('.radar-hint-note').textContent(),'在門口就能看得到');
  const sizes=await page.evaluate(()=>({dot:document.querySelector('.radar-hint-dot').getBoundingClientRect().width,abc:document.querySelector('.radar-target').getBoundingClientRect().width}));
  assert.equal(sizes.dot,10);
  assert(sizes.dot<=sizes.abc/2);
  await page.evaluate(()=>hintGeo({coords:{latitude:22.79817,longitude:120.29135}}));
  const layers=await page.evaluate(()=>[getComputedStyle(document.querySelector('.radar-self')).zIndex,getComputedStyle(document.querySelector('.radar-hints')).zIndex].map(Number));
  assert(layers[0]>layers[1]);
  await page.screenshot({path:'/tmp/okayama-radar-hints-desktop.png'});
  await page.setViewportSize({width:390,height:844});
  const bounds=await page.locator('.radar-device-display').boundingBox(),note=await page.locator('.radar-hint-note').boundingBox();
  assert(note.x>=bounds.x&&note.x+note.width<=bounds.x+bounds.width);
  await page.screenshot({path:'/tmp/okayama-radar-hints-mobile.png'});
  await menu.selectOption('');assert.equal(await dots.count(),0);
  // New account/state must not inherit old hint options or markers.
  await page.evaluate(()=>{GoShinRadar.close();Chat.setState('okayama',{started:true,player:{deviceProgress:{'okayama-radar-read':1}}});GoShinRadar.open()});
  assert(await menu.isHidden());assert.equal(await dots.count(),0);
  await page.evaluate(()=>{
   GoShinRadar.close();const p=Chat.state('okayama').player;p.completed=true;
   for(const label of ['A','B','C'])p.deviceProgress['okayama-radar-'+label]=1;
   GoShinRadar.open();
  });
  assert.equal(await page.locator('.radar-target.is-checked').count(),0);
  for(const [latitude,longitude] of [[22.79652,120.29290],[22.79814,120.29104],[22.80287,120.29028]]) {
   await page.evaluate(coords=>hintGeo({coords}),{latitude,longitude});
   assert.equal(await page.locator('.radar-checkin:not([hidden])').count(),0);
  }
  assert(await page.evaluate(()=>['A','B','C'].every(label=>Chat.state('okayama').player.deviceProgress['okayama-radar-'+label]===1)));
  // Completion alone disables check-in, even with an incomplete legacy record.
  await page.evaluate(()=>{delete Chat.state('okayama').player.deviceProgress['okayama-radar-A'];hintGeo({coords:{latitude:22.79652,longitude:120.29290}});document.querySelector('.radar-checkin').click()});
  assert.equal(await page.locator('.radar-checkin:not([hidden])').count(),0);
  assert.equal(await page.evaluate(()=>!!Chat.state('okayama').player.deviceProgress['okayama-radar-A']),false);
  assert.deepEqual(errors,[]);
  console.log('PASS: unlocked-only radar hints, all coordinates, category switching, small dots, lantern note, self layering, mobile and state isolation');
 } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});
