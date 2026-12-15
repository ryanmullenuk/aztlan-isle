import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {MenuInformation} from '../src/ui/MenuInformation';
import {UI} from '../src/ui/UI';

test('menu information can be turned off and restored, including freshly updated titles',()=>{
  const d=new JSDOM('<main><button title="Build a home" aria-label="Build">Build</button><button title="Settings"><svg/></button></main>');
  const root=d.window.document.querySelector('main')!,button=root.querySelector('button')!;
  const info=new MenuInformation(root);info.setEnabled(false);
  assert.equal(root.lastElementChild?.getAttribute('aria-label'),'Settings');
  assert.equal(button.title,'');assert.equal(button.getAttribute('aria-label'),'Build');
  button.title='Requires Village';
  button.dispatchEvent(new d.window.Event('pointerover',{bubbles:true}));
  assert.equal(button.title,'');
  info.setEnabled(true);assert.equal(button.title,'Requires Village');
  d.window.close();
});

test('disabling menu information blocks custom hover help without removing the menu action',()=>{
  const d=new JSDOM('<main><button>Build</button><div hidden></div></main>');
  const root=d.window.document.querySelector('main')!,button=root.querySelector('button')!,tooltip=root.querySelector('div')!;
  Object.assign(globalThis,{window:d.window,document:d.window.document});
  tooltip.className='hidden';
  const ui=Object.create(UI.prototype) as any;
  ui.game={settings:{menuInfo:false}};ui.tooltip=tooltip;
  let reads=0,clicks=0;button.onclick=()=>clicks++;
  ui.addTip(button,()=>{reads++;return 'Information';});
  const enter=()=>{const e=new d.window.Event('pointerenter');Object.defineProperty(e,'pointerType',{value:'mouse'});button.dispatchEvent(e);};
  enter();button.click();assert.equal(reads,0);assert.equal(clicks,1);
  ui.game.settings.menuInfo=true;enter();assert.equal(reads,1);assert.equal(tooltip.textContent,'Information');
  d.window.close();
});
