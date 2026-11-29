// Console Deck host bridge. The emulator iframe has no Tauri IPC access.
let token='', initialized=false, active=false;
const reply=(type,extra={})=>parent.postMessage({type,token,...extra},location.origin);
addEventListener('message',async event=>{
 if(event.source!==parent||event.origin!==location.origin)return;
 const msg=event.data||{};
 if(msg.type==='init'&&!initialized){
  initialized=true;token=msg.token;
  const c=msg.config;
  if(!['fceumm','snes9x','gambatte','mgba','picodrive','mupen64plus_next','desmume2015','pcsx_rearmed','stella2014'].includes(c.core)){reply('error',{message:'Unsupported built-in console.'});return;}
  window.EJS_player='#game';window.EJS_core=c.core;
  window.EJS_biosUrl=c.biosUrl;window.EJS_gameUrl=c.romUrl;window.EJS_gameName=c.id;
  window.EJS_pathtodata=new URL('./data/',location.href).href;window.EJS_color='#64d9ff';
  window.EJS_startOnLoaded=false;window.EJS_startButtonName='Start game';
  window.EJS_threads=false;window.EJS_disableAutoLang=true;
  window.EJS_defaultOptions={retroarch_core:c.core,ejs_threads:'disabled'};
  window.EJS_Buttons={playPause:false,restart:false,saveState:false,loadState:false,quickSave:false,quickLoad:false,saveSavFiles:false,loadSavFiles:false,cheat:false,screenRecord:false,netplay:false,cacheManager:false,exitEmulation:false};
  window.EJS_ready=()=>reply('ready');
  window.EJS_onGameStart=()=>{active=true;if(c.touchControls)window.EJS_emulator.toggleVirtualGamepad(true);reply('started');};
  const loader=document.createElement('script');loader.src=new URL('./data/loader.js',location.href).href;loader.onerror=()=>reply('error',{message:'The bundled player runtime is missing. Reinstall the application.'});document.body.append(loader);
  return;
 }
 if(msg.token!==token||!active)return;
 try{
  const e=window.EJS_emulator;
  if(msg.type==='pause')e.pause();
  if(msg.type==='resume'){e.play();e.canvas?.focus();}
  if(msg.type==='touch')e.toggleVirtualGamepad(!!msg.enabled);
  if(msg.type==='restart')e.gameManager.restart();
  if(msg.type==='state'){e.gameManager.saveSaveFiles();const data=e.gameManager.getState();reply('state',{request:msg.request,data});}
  if(msg.type==='load'){e.gameManager.loadState(new Uint8Array(msg.data));reply('loaded');}
 }catch(error){reply('error',{request:msg.request,message:String(error)});}
});
addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();if(active){window.EJS_emulator.pause();reply('paused');}}},true);
addEventListener('error',event=>reply('error',{message:event.message||'The emulator stopped unexpectedly.'}));
addEventListener('unhandledrejection',event=>reply('error',{message:String(event.reason)}));
