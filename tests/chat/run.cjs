const {spawnSync}=require('child_process');
const path=require('path');
for(const name of ['verify.cjs','lifecycle.cjs','integration.cjs','photo-viewer.cjs','translation-during-type.cjs']){
  const result=spawnSync(process.execPath,[...(process.env.CHROME_CDP_URL ? ['--require', path.join(__dirname, 'connect-cdp.cjs')] : []), path.join(__dirname,name)],{stdio:'inherit',env:process.env});
  if(result.status!==0)process.exit(result.status||1);
}
