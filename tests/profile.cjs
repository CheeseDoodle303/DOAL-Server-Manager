const {app} = require('electron');
const {setTimeout: delay} = require('node:timers/promises');
module.exports = async ({win,js,server,replay,started}) => {
  const dashboardMs = performance.now() - started;
  app.getAppMetrics();
  const samples = [];
  for (let n=0;n<7;n++) {
    await delay(1000);
    const processes = app.getAppMetrics();
    samples.push({
      cpu: processes.reduce((sum,p)=>sum+p.cpu.percentCPUUsage,0),
      ram: processes.reduce((sum,p)=>sum+p.memory.workingSetSize,0)/1024
    });
  }
  const mean = key => samples.reduce((sum,p)=>sum+p[key],0)/samples.length;
  const rendered = condition => js(`new Promise((resolve,reject)=>{
    const start=performance.now();
    const observer=new MutationObserver(frame);
    observer.observe(document.body,{childList:true,subtree:true,characterData:true});
    const timer=setTimeout(()=>{observer.disconnect();reject(Error('Render timed out'))},9000);
    function frame(){
      if (${condition}) {clearTimeout(timer);observer.disconnect();resolve(performance.now()-start)}
    }
    frame();
  })`);
  const nav=performance.now();
  await js("document.querySelector('.server-row-button').click()");
  await rendered("document.querySelector('.console-output')");
  const navigationMs=performance.now()-nav;
  const start=performance.now();
  for(let i=0;i<1200;i++) win.webContents.send('servers:console-output',{
    serverId:server.id,timestamp:Date.now(),stream:'stdout',text:'Info '+i+' '+'x'.repeat(256)
  });
  await rendered("document.querySelector('.console-line:last-child')?.textContent.includes('Info 1199 ')");
  const burstMs=performance.now()-start;
  const filterMs=await js(`(async()=>{
    const input=document.querySelector('[aria-label="Search console"]');
    const start=performance.now();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Info 1199 ');
    input.dispatchEvent(new Event('input',{bubbles:true}));
    while(document.querySelectorAll('.console-line').length!==1){
      if(performance.now()-start>5000)throw Error('Filter timeout');
      await new Promise(resolve=>setTimeout(resolve,1));
    }
    if(!document.querySelector('.console-line').textContent.includes('Info 1199 ')) throw Error('Wrong line');
    return performance.now()-start;
  })()`);
  // Off-screen history remains accessible after the live tail is filtered.
  await js(`(() => {
    const input=document.querySelector('[aria-label="Search console"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Info 9 ');
    input.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  await rendered("document.querySelector('.console-line')?.textContent.includes('Info 9 ')");
  console.log('DOAL metrics',JSON.stringify({replay,dashboardMs,idleWorkingSetMiB:mean('ram'),idleCPU:mean('cpu'),navigationMs,burstMs,filterMs}));
};
