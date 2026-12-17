import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { UI } from '../src/ui/UI';
import { Game } from '../src/Game';
import { SAVE, TEST_TOOLS } from '../src/config';

function setup() {
  const dom = new JSDOM('<body><button id="gear">Settings</button><div id="hud"></div></body>', {url:'https://aztlan.test'});
  Object.assign(globalThis, {document:dom.window.document, window:dom.window, localStorage:dom.window.localStorage});
  const game:any = { settings:(Game.prototype as any).loadSettings('medium'), islandName:'Aztlan',
    eco:{godMode:false}, fullIsland:{unlocked:true, owned:true, canBuy:false, busy:false, price:'£3.99', onChange(){}}, pearlShop:{canBuy:false}, setIslandName(name:string){this.islandName=name;return {};},
    applySettings(){localStorage.setItem(SAVE.settingsKey,JSON.stringify(this.settings));},
    save(){this.saved=true;}, newIsland(sandbox=false,type='classic'){this.newMode=sandbox?'sandbox':'normal';this.newType=type;} };
  const ui:any=Object.create(UI.prototype);
  Object.assign(ui,{game,root:document.querySelector('#hud'),isleNameEl:document.createElement('span'),
    mapWrap:document.createElement('div'),minimap:document.createElement('div'),
    help:document.createElement('div'),toast(){},startTutorial(){this.tutorialStarted=true;}});
  ui.mapWrap.appendChild(document.createElement('button'));
  ui.buildSettings();
  const q=(selector:string)=>ui.settings.querySelector(selector) as any;
  return {dom,game,ui,q};
}

test('settings tabs show one category at a time and retain controls when navigating',()=>{
  const {q}=setup();
  assert.equal(q('#settings-game').hidden,false);
  assert.equal(q('#settings-graphics').hidden,true);
  q('#settings-tab-sound').click();
  assert.equal(q('#settings-game').hidden,true);
  assert.equal(q('#settings-sound').hidden,false);
  const input=q('[data-k="volume"]');input.value='.4';input.dispatchEvent(new window.Event('input'));
  q('#settings-tab-game').click();q('#settings-tab-sound').click();
  assert.equal(q('[data-k="volume"]'),input);assert.equal(input.value,'0.4');
  assert.equal(q('[data-value="volume"]').value,'40%');
  assert.equal(q('#settings-graphics details').open,false);
});

test('Sound switch inverts mute correctly and chatter preference persists across reload',()=>{
  const {game,q}=setup(),sound=q('[data-k="muted"]'),chatter=q('[data-k="chatter"]');
  assert.equal(sound.checked,true);sound.checked=false;sound.dispatchEvent(new window.Event('input'));
  assert.equal(game.settings.muted,true);
  chatter.checked=false;chatter.dispatchEvent(new window.Event('input'));
  assert.equal((Game.prototype as any).loadSettings('medium').chatter,false);
  localStorage.setItem(SAVE.settingsKey,JSON.stringify({preset:'low',volume:.25}));
  assert.equal((Game.prototype as any).loadSettings('medium').chatter,true);
});

test('all existing settings remain available, auto-quality updates sync on reopen and blur depends on depth of field',()=>{
  const {ui,game,q}=setup();
  for(const key of ['shadows','dayNight','weather','motion','motionRes','pixel','dof','dofStrength','muted','volume','music','showMap','fps','instantBuild','autoQuality'])assert.ok(q(`[data-k="${key}"]`));
  const dof=q('[data-k="dof"]');dof.checked=false;dof.dispatchEvent(new window.Event('input'));
  assert.equal(q('[data-k="dofStrength"]').disabled,true);
  game.settings.preset='low';game.settings.muted=true;ui.toggle(ui.settings,true);
  assert.equal(q('[data-k="preset"]').value,'low');assert.equal(q('[data-k="muted"]').checked,false);
  const preset=q('[data-k="preset"]');preset.value='high';preset.dispatchEvent(new window.Event('change'));
  assert.equal(game.settings.autoQuality,false);assert.equal(game.settings.renderScale,1);
  assert.equal(q('[data-k="autoQuality"]').checked,false);
});

test('save/help/new-game handlers survive layout change and new games retain confirmation',()=>{
  const {ui,game,q}=setup();
  q('[data-a="save"]').click();assert.equal(game.saved,true);
  for(const name of ['copy','load','rename'])assert.equal(typeof q(`[data-a="${name}"]`).onclick,'function');
  // A new island: one button opens a pop-up; choose its kind, then confirm in the same pop-up.
  const m=(sel:string)=>document.querySelector(`.island-modal ${sel}`) as HTMLElement;
  const pick=(t:string)=>m(`[data-type="${t}"]`).click();
  q('[data-a="new"]').click();pick('classic');assert.equal(game.newMode,undefined,'started without confirming');
  assert.match(m('.gd-title').textContent!,/Start a new/);
  m('[data-a="back"]').click();
  // The other kinds of island are coming soon: shown, but they can't be started yet.
  pick('archipelago');assert.equal(game.newMode,undefined);
  assert.ok((m('[data-type="archipelago"]') as HTMLButtonElement).disabled);
  m('[data-a="close"]').click();document.querySelector('.island-modal')?.remove();
  // With the testing options, the pop-up offers a Sandbox.
  game.islandName='GODMODE';ui.updateIslandName();
  q('[data-a="new"]').click();
  const sb=m('[data-a="sandbox"]') as HTMLInputElement;sb.click();
  pick('classic');m('[data-a="start"]').click();
  assert.equal(game.newMode,'sandbox');assert.equal(game.newType,'classic');
  q('[data-a="tutorial"]').click();assert.equal(ui.tutorialStarted,true);
});

test('keyboard tabs, modal focus and Escape work without firing gameplay shortcuts',()=>{
  const {ui,q,dom}=setup(),gear=document.querySelector<HTMLButtonElement>('#gear')!;
  gear.focus();ui.toggle(ui.settings,true);
  const game=q('#settings-tab-game');assert.equal(document.activeElement,game);
  let leaked=0;window.addEventListener('keydown',()=>leaked++);
  game.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
  assert.equal(document.activeElement,q('#settings-tab-graphics'));assert.equal(q('#settings-graphics').hidden,false);
  q('[data-a="return"]').focus();q('[data-a="return"]').dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Tab',bubbles:true}));
  assert.equal(document.activeElement,q('[data-a="close"]'));
  q('[data-a="close"]').dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  assert.equal(ui.settings.classList.contains('hidden'),true);assert.equal(document.activeElement,gear);assert.equal(leaked,0);
});


test('Testing tools show in Settings while they are switched on for play-testing',{skip:!TEST_TOOLS&&'release build'},()=>{
 const {ui,game,q}=setup();ui.updateIslandName();
 for(const k of ['god','time','add'])assert.equal(q(`[data-t="${k}"]`).closest('.godrow').classList.contains('hidden'),false,k);
 let added=0;game.addTestIslanders=(n:number)=>(added=n);q('[data-t="count"]').value='12';q('[data-t="add"]').onclick();assert.equal(added,12);
 game.setGodMode=(on:boolean)=>{game.eco.godMode=on;};const god=q('[data-t="god"]');god.checked=true;god.onchange({target:god});assert.equal(game.eco.godMode,true);
});

test('Sandbox and Instant Build only unlock through the GODMODE island name',{skip:TEST_TOOLS&&'testing tools unlock them'},()=>{
 const {ui,game,q}=setup(),instant=q('[data-k="instantBuild"]');
 const hidden=()=>instant.closest('.godrow').classList.contains('hidden');
 const offersSandbox=()=>{q('[data-a="new"]').click();const has=!!document.querySelector('.island-modal [data-a="sandbox"]');document.querySelectorAll('.island-modal').forEach(e=>e.remove());return has;};
 assert.ok(hidden());assert.ok(instant.disabled);assert.equal(offersSandbox(),false);
 game.eco.godMode=true;ui.updateIslandName();assert.ok(hidden(),'an existing sandbox alone must not reveal the controls');assert.equal(offersSandbox(),false);
 game.islandName=' godmode ';ui.updateIslandName();assert.equal(hidden(),false);assert.equal(instant.disabled,false);assert.equal(offersSandbox(),true);
 game.islandName='Aztlan';ui.updateIslandName();assert.ok(hidden());assert.ok(instant.disabled);assert.equal(offersSandbox(),false);
 game.islandName='GODMODE';ui.syncSettingsControls();assert.equal(hidden(),false);
 // GODMODE is part of the Full Island: without it, the name alone opens nothing.
 game.fullIsland.unlocked=false;ui.syncSettingsControls();assert.ok(hidden());assert.equal(offersSandbox(),false);
});

test('flyover switches persist independently and a collapsed checklist allows idle tours', () => {
  const {q, ui} = setup();
  const idle = q('[data-k="idleFlyover"]'), events = q('[data-k="eventFlyover"]');
  assert.equal(idle.checked, true);
  assert.equal(events.checked, false);
  idle.click(); events.click();
  const restored = (Game.prototype as any).loadSettings('medium');
  assert.equal(restored.idleFlyover, false);
  assert.equal(restored.eventFlyover, true);
  ui.root.insertAdjacentHTML('beforeend', '<div class="tl tl-collapsed"><div class="goal-list"></div></div>');
  assert.equal(ui.menuOpen, false);
  ui.root.querySelector('.tl').classList.remove('tl-collapsed');
  assert.equal(ui.menuOpen, true);
});
