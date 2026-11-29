(() => {
  const invoke = (cmd,args) => window.__TAURI_INTERNALS__.invoke(cmd,args);
  const report = (stage,detail) => invoke('smoke_report',{stage,detail});
  addEventListener('error',e=>void report('error',e.message));
  addEventListener('unhandledrejection',e=>void report('error',String(e.reason)));
  let step=0, running=false;
  const timer=setInterval(async()=>{
    if(running)return; running=true;
    try {
      const alert=document.querySelector('[role=alert]');
      if(alert) throw Error(alert.textContent);
      const frame=document.querySelector('iframe');
      const game=frame?.contentWindow;
      const button=frame?.contentDocument.querySelector('.ejs_start_button');
      if(step===0 && button){await report('player-ready',{origin:location.origin,background:getComputedStyle(document.body).backgroundColor});step=1;button.click();}
      if(step===1 && document.querySelector('.player-phase')?.textContent.includes('Playing')){
        const png=await game.EJS_emulator.gameManager.screenshot();
        const bmp=await createImageBitmap(new Blob([png],{type:'image/png'}));
        const canvas=new OffscreenCanvas(bmp.width,bmp.height),ctx=canvas.getContext('2d');ctx.drawImage(bmp,0,0);
        const pixels=ctx.getImageData(0,0,bmp.width,bmp.height).data;
        if(!pixels.some((v,i)=>i%4!==3&&v>10))throw Error('Game rendered a blank frame');
        await report('frame-rendered',{width:bmp.width,height:bmp.height,bytes:png.length});
        step=2;[...document.querySelectorAll('button')].find(b=>b.textContent==='Save state').click();
      }
      if(step===2 && document.querySelector('[role=status]')?.textContent.includes('State saved')){
        step=3;const data=await invoke('builtin_load',{id:'smoke',slot:'manual'});
        if(data.byteLength<100)throw Error('Native save was empty');
        await report('save-loaded',{bytes:data.byteLength});
        // Remove React's close listener to simulate a nonresponding renderer.
        window.__TAURI_INTERNALS__.callbacks.clear();
        step=4;clearInterval(timer);
        await report('playing',{native:true});
      }
    }catch(e){clearInterval(timer);await report('error',String(e));}
    finally{running=false;}
  },250);
})();
