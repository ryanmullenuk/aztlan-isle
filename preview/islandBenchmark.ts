import { GpuTimer } from './GpuTimer';
import { RainField } from '../src/render/RainField';
import type { Game } from '../src/Game';
import { SAVE,type PresetName } from '../src/config';
import { FrameMeter } from './FrameMeter';

if (new URLSearchParams(location.search).has('benchmark')) {
  const attach=()=>{
    const game=(window as unknown as {game?:Game}).game;
    if (!game?.settings || !game.rig || !game.veg || !game.water || !game.lighting) { requestAnimationFrame(attach);return; }
    const panel=document.createElement('section');panel.setAttribute('aria-label','Island benchmark');
    panel.style.cssText='position:fixed;left:12px;bottom:100px;z-index:9999;max-width:380px;padding:14px;background:#15343de8;color:#f4ecd4;border:1px solid #d2b86d;border-radius:12px;font:13px system-ui';
    panel.innerHTML=`<strong>Island benchmark</strong><p>Use Play first. Each run warms up for one second, then measures ten seconds.</p>
<label>View <select id="bench-scene"><option value="jungle">Dense jungle</option><option value="coast">Coast and wildlife</option><option value="orbit">Moving jungle camera</option><option value="storm">Storm over jungle</option></select></label>
<label>Preset <select id="bench-preset"><option>low</option><option selected>medium</option><option>high</option><option>ultra</option></select></label>
<p><button id="bench-run">Frame and measure</button> <button id="bench-save">Save report</button> <button id="bench-reset">Restore view</button></p><output id="bench-result">Ready</output>
<p>Measurements use this browser and device. Temperature and battery drain are unavailable here.</p><a href="./wildlife.html" style="color:#e3c383">Wildlife gallery</a>`;
    panel.querySelectorAll('button,select').forEach(el=>{(el as HTMLElement).style.cssText='color:#f4ecd4;background:#294d53;border:1px solid #c1af77;padding:6px;border-radius:5px;font:inherit';});
    document.body.append(panel);
    const saved={preset:game.settings.preset,photoLight:game.photoLight,storm:game.water.shared.uStorm.value,rain:game.water.shared.uRain.value,overcast:game.lighting.overcast,autoQuality:game.settings.autoQuality,motionRes:game.settings.motionRes,batterySaver:game.settings.batterySaver,goal:{...game.rig.goal}};
    let storm=false,last=performance.now();
    const storedSettings=localStorage.getItem(SAVE.settingsKey);
    const apply=()=>{game.applySettings();if(storedSettings===null)localStorage.removeItem(SAVE.settingsKey);else localStorage.setItem(SAVE.settingsKey,storedSettings);};
    const rain=new RainField();game.scene.add(rain.lines);
    const lightUpdate=game.lighting.update.bind(game.lighting);
    game.lighting.update=(...args)=>{if(storm)game.lighting.overcast=1;lightUpdate(...args);};
    const beforeRender=game.scene.onBeforeRender;
    game.scene.onBeforeRender=(...args)=>{beforeRender.apply(game.scene,args);if(storm){game.water.shared.uStorm.value=1;game.water.shared.uRain.value=1;}};
    const gpu = new GpuTimer(game.renderer.getContext() as WebGL2RenderingContext);
    let orbit = false;
    const meter=new FrameMeter(),scene=panel.querySelector<HTMLSelectElement>('#bench-scene')!,preset=panel.querySelector<HTMLSelectElement>('#bench-preset')!,out=panel.querySelector<HTMLOutputElement>('output')!;
    panel.querySelector<HTMLButtonElement>('#bench-run')!.onclick=()=>{
      if (!game.isPlaying) return;
      gpu.reset();
      orbit = scene.value === 'orbit';
      game.introFollow=false;game.cinematics.skip();game.settings.autoQuality=false;game.settings.motionRes=orbit;game.settings.batterySaver=false;game.settings.preset=preset.value as PresetName;apply();game.photoLight=.5;
      const trees=game.veg.plants.filter(p=>p.kind==='broadleaf');
      const target=trees[Math.floor(trees.length*.38)]??game.world.meadow;
      if(scene.value==='coast'){
        const whale=game.marine.whales[0];game.rig.jumpTo(whale.x,whale.z,80,.7);
      }else game.rig.jumpTo(target.x,target.z,45,.7);
      storm=scene.value==='storm';
      meter.startRun(scene.value,preset.value);
    };
    panel.querySelector<HTMLButtonElement>('#bench-save')!.onclick=()=>meter.download();
    panel.querySelector<HTMLButtonElement>('#bench-reset')!.onclick=()=>{
      storm=false;rain.lines.visible=false;game.lighting.overcast=saved.overcast;
      game.settings.batterySaver=saved.batterySaver;game.settings.autoQuality=saved.autoQuality;game.settings.motionRes=saved.motionRes;game.settings.preset=saved.preset;apply();game.photoLight=saved.photoLight;game.water.shared.uStorm.value=saved.storm;game.water.shared.uRain.value=saved.rain;
      Object.assign(game.rig.goal,saved.goal);meter.running=false;gpu.reset();
    };
    // Count every scene, reflection, shadow and post-processing pass of an actual drawn frame.
    const drawGame=game as unknown as {render(dt:number):void};
    const originalRender=drawGame.render.bind(game);
    game.renderer.info.autoReset=false;
    drawGame.render=(dt)=>{
      game.renderer.info.reset();
      if (!meter.running) return originalRender(dt);
      const elapsed = gpu.begin();
      try { originalRender(dt); } finally { gpu.end(); }
      meter.tick(performance.now(),game.renderer, elapsed);
      if (!meter.running) gpu.reset();
      else if (orbit) game.rig.rotate(.38 * dt);
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && meter.running) { meter.running = false; gpu.reset(); }
    });
    function frame(now:number){const dt=Math.min(.1,(now-last)/1000);last=now;rain.update(dt,storm?1:0,storm?1:0);const text=meter.text();if(out.textContent!==text)out.textContent=text;requestAnimationFrame(frame);}
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(attach);
}
