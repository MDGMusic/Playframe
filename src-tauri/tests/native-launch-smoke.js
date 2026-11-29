addEventListener('DOMContentLoaded', async () => {
  const invoke = window.__TAURI_INTERNALS__.invoke;
  try {
    await invoke('smoke_report', {stage:'launch-request', detail:location.href});
    const hud = await invoke('smoke_hud_window');
    await invoke('smoke_report', {stage:'hidden-hud-window',detail:hud});
    const benchmark = await invoke('benchmark_frontend');
    await invoke('smoke_report', {stage:'hidden-frontend-benchmark',detail:benchmark});
    const tracking = await invoke('smoke_session_tracking');
    await invoke('smoke_report', {stage:'hidden-session-handoff',detail:tracking});
    const result = await invoke('launch_entry', {id:'smoke'});
    await invoke('smoke_report', {stage:'launch-returned', detail:result});
  } catch (e) { await invoke('smoke_report', {stage:'error', detail:String(e)}); }
});
