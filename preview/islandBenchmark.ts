import { RainField } from '../src/render/RainField';
import type { Game } from '../src/Game';
import type { PresetName } from '../src/config';
import { FrameMeter } from './FrameMeter';

if (new URLSearchParams(location.search).has('benchmark')) {
  const attach=()=>{
    const game=(window as unknown as {game?:Game}).game;
    if (!game) { requestAnimationFrame(attach);return; }
    const panel=document.createElement('section');panel.setAttribute('aria-label','Island benchmark');
    panel.style.cssText='position:fixed;left:12px;bottom:100px;z-index:9999;max-width:380px;padding:14px;background:#15343de8;color:#f4ecd4;border:1px solid #d2b86d;border-radius:12px;font:13px system-ui';
    panel.innerHTML=`<strong>Island benchmark</strong><p>Use Play first. Each run warms up for one second, then measures ten seconds.</p>
<label>View <select id="bench-scene"><option value="jungle">Dense jungle</option><option value="coast">Coast and wildlife</option><option value="storm">Storm over jungle</option></select></label>
<label>Preset <select id="bench-preset"><option>low</option><option selected>medium</option><option>high</option><option>ultra</option></select></label>
<p><button id="bench-run">Frame and measure</button> <button id="bench-save">Save report</button> <button id="bench-reset">Restore view</button></p><output id="bench-result">Ready</output>
<p>Measurements use this browser and device. Temperature and battery drain are unavailable here.</p><a href="./wildlife.html" style="color:#e3c383">Wildlife gallery</a>`;
    document.body.append(panel);
    const saved={preset:game.settings.preset,photoLight:game.photoLight,storm:game.water.shared.uStorm.value,rain:game.water.shared.uRain.value,overcast:game.lighting.overcast,autoQuality:game.settings.autoQuality,motionRes:game.settings.motionRes,goal:{...game.rig.goal}};
    let storm=false,last=performance.now();
    const rain=new RainField();game.scene.add(rain.lines);
    const lightUpdate=game.lighting.update.bind(game.lighting);
    game.lighting.update=(...args)=>{if(storm)game.lighting.overcast=1;lightUpdate(...args);};
    const beforeRender=game.scene.onBeforeRender;
    game.scene.onBeforeRender=(...args)=>{beforeRender.apply(game.scene,args);if(storm){game.water.shared.uStorm.value=1;game.water.shared.uRain.value=1;}};
    const meter=new FrameMeter(),scene=panel.querySelector<HTMLSelectElement>('#bench-scene')!,preset=panel.querySelector<HTMLSelectElement>('#bench-preset')!,out=panel.querySelector<HTMLOutputElement>('output')!;
    panel.querySelector<HTMLButtonElement>('#bench-run')!.onclick=()=>{
      game.introFollow=false;game.cinematics.skip();game.settings.autoQuality=false;game.settings.motionRes=false;game.settings.preset=preset.value as PresetName;game.applySettings();game.photoLight=.5;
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
      game.settings.autoQuality=saved.autoQuality;game.settings.motionRes=saved.motionRes;game.settings.preset=saved.preset;game.applySettings();game.photoLight=saved.photoLight;game.water.shared.uStorm.value=saved.storm;game.water.shared.uRain.value=saved.rain;
      Object.assign(game.rig.goal,saved.goal);meter.running=false;
    };
    function frame(now:number){const dt=Math.min(.1,(now-last)/1000);last=now;rain.update(dt,storm?1:0,storm?1:0);meter.tick(now,game!.renderer);out.textContent=meter.text();requestAnimationFrame(frame);}
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(attach);
}
