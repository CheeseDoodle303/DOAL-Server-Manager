const assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const {app}=require('electron');
module.exports=async({win,js,until})=>{
  win.showInactive();
  const agent=win.webContents.debugger;
  agent.attach('1.3');
  try{
    const samples=[];
    const measure=async round=>{
      // Only used in the test process. Compare retained objects after collection.
      await delay(240);
      await agent.sendCommand('HeapProfiler.collectGarbage');
      const {documents,nodes,jsEventListeners}=await agent.sendCommand('Memory.getDOMCounters');
      const {usedSize}=await agent.sendCommand('Runtime.getHeapUsage');
      const workingMiB=app.getAppMetrics().reduce((n,p)=>n+p.memory.workingSetSize/1024,0);
      samples.push({round,documents,nodes,jsEventListeners,heapMiB:+(usedSize/1048576).toFixed(2),workingMiB:+workingMiB.toFixed(2)});
    };
    for(let round=1;round<=22;round++){
      await js("document.querySelector('.server-row-button').click()");
      await until("!!document.querySelector('.console-output')");
      await js("document.querySelector('.server-management-tab[aria-label=Players]').click()");
      await until("!!document.querySelector('.player-search')");
      await js("[...document.querySelectorAll('.top-tab')].find(b=>b.textContent==='Settings').click()");
      await until("!!document.querySelector('.preferences')");
      await js("document.querySelector('.remote-entry').click()");
      await until("!!document.querySelector('.remote-overlay:modal')");
      await js("document.querySelector('.remote-top button').click()");
      await until("!document.querySelector('.remote-overlay')");
      await js("[...document.querySelectorAll('.top-tab')].find(b=>b.textContent==='Dashboard').click()");
      await until("!!document.querySelector('.server-row-button')");
      if([2,7,12,17,22].includes(round))await measure(round);
    }
    console.log('Retained samples',JSON.stringify(samples));
    assert.equal(samples.at(-1).documents,samples[0].documents,'renderer document retention');
    assert(samples.at(-1).jsEventListeners<=samples[0].jsEventListeners+25,'listener count grew');
    assert(samples.at(-1).nodes<=samples[0].nodes+100,'DOM count grew');
  }finally{agent.detach()}
};
