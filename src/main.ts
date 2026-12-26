import { loadIslanderModels } from './entities/islanderModels';
import './ui/style.css';
import { Game, appViewport } from './Game';
import { PresetName, SAVE, WORLD } from './config';
import { blockSaves, pearlsInSave, PEARL_CARRY_KEY } from './world/Save';
import { SplashFx } from './ui/SplashFx';
import { cloudReveal } from './ui/CloudReveal';

/** Everyone plays the same hand-designed island; old ?seed= links are tidied away. */
function resolveSeed(): number {
  if (location.search.includes('seed=')) history.replaceState(null, '', location.pathname + location.hash);
  return WORLD.islandSeed;
}

function defaultPreset(): PresetName {
  const touch = matchMedia('(pointer: coarse)').matches;
  return touch ? 'low' : 'high';
}

const text = (t: string) => {
  const el = document.getElementById('loading-text');
  if (el) el.textContent = t;
};

// Keep the splash and game sized to the available app viewport.
appViewport();
addEventListener('resize', () => appViewport());
addEventListener('pageshow', () => appViewport());
// iOS can resize its visible area without a window resize event.
window.visualViewport?.addEventListener('resize', () => window.dispatchEvent(new Event('resize')));
addEventListener('orientationchange', () => {
  appViewport();
  setTimeout(() => window.dispatchEvent(new Event('resize')), 250);
});

/** Must run directly from the Play gesture; unsupported platforms keep standalone mode. */
function enterFullscreen(): void {
  // The iOS app is already full screen; asking again would put up iOS's own close button.
  if (document.documentElement.classList.contains('native-app')) return;
  if (!document.fullscreenEnabled || document.fullscreenElement) return;
  void document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {
    // Fullscreen may be declined by the browser; the game must still start.
  });
}

const splash = new SplashFx();

async function boot(): Promise<void> {
  // Let the studio logo play and fade on a quiet page first (see index.html).
  await (window as unknown as { aztlanBrand?: Promise<void> }).aztlanBrand;
  // Start downloading the islander models now: they arrive while the island is being shaped
  // (the game picks up this same request), rather than only once it has been.
  void loadIslanderModels().catch(() => {});
  text('Shaping the island…');
  splash.generating();
  // Let the text and progress paint before the (synchronous) world generation.
  await new Promise((r) => setTimeout(r, 30));
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  let game: Game;
  try {
    game = new Game(canvas, { seed: resolveSeed(), preset: defaultPreset() });
    splash.generated();
    // A constructor succeeding does not mean the first rendered frame succeeded.
    // Keep loading until rendering has actually completed, including shader compilation.
    await new Promise<void>((resolve, reject) => game.start(resolve, (error) => {
      reject(error);
      if ((window as unknown as { aztlanBooted?: boolean }).aztlanBooted) bootFailed(error);
    }));
  } catch (e) {
    bootFailed(e);
    return;
  }
  (window as unknown as { game: Game }).game = game;
  booted();
  document.addEventListener('fullscreenchange', () => game.resize());
  window.visualViewport?.addEventListener('resize', () => game.resize());
  const btn = document.getElementById('play-btn');
  const loading = document.getElementById('loading');
  let entered = false;
  const go = () => {
    if (entered) return;
    entered = true;
    enterFullscreen();
    game.audio.unlock();
    // Cloud covers the splash, then parts to reveal the island as the arrival begins.
    cloudReveal();
    game.play();
    loading?.classList.add('hidden');
    splash.dispose();
    document.documentElement.classList.remove('splash-open');
    game.resize();
  };
  if (btn) {
    splash.ready(() => {
      if (!(window as unknown as { aztlanBootError?: unknown }).aztlanBootError) btn.classList.remove('hidden');
    });
    btn.addEventListener('click', go, { once: true });
    // Tap anywhere on the splash too: in mobile browsers the Play button can end up under the
    // browser's own address and tab bars.
    loading?.addEventListener('click', go, { once: true });
  } else go();
}

/** Started: clear the one-time fresh-reload marker and its cache-busting ?r= from the address. */
function booted(): void {
  (window as unknown as { aztlanBooted: boolean }).aztlanBooted = true;
  try {
    sessionStorage.removeItem('aztlan-isle-reloaded');
  } catch {
    /* no session storage */
  }
  if (location.search.includes('r=')) {
    const u = new URL(location.href);
    u.searchParams.delete('r');
    history.replaceState(null, '', u.pathname + u.search + u.hash);
  }
}

/**
 * The game failed while starting (most often a saved island it can't read). Say so on the splash
 * instead of hanging, and offer to try again or start a new island; the old save is kept aside as
 * a backup rather than deleted.
 */
function bootFailed(e: unknown): void {
  blockSaves();
  splash.failed();
  document.getElementById('loading')?.classList.remove('hidden');
  document.documentElement.classList.add('splash-open');
  document.getElementById('play-btn')?.classList.add('hidden');
  console.error('Aztlan Isle failed to start', e);
  (window as unknown as { aztlanBootError: unknown }).aztlanBootError = e;
  // A lost graphics context says nothing about the save, so don't suggest giving the island up.
  const contextLost = e instanceof Error && e.name === 'ContextLost';
  text(contextLost ? 'The game needs a quick restart.' : 'Your island could not be loaded.');
  document.getElementById('loading-text')?.classList.remove('hidden');
  const ui = document.querySelector('.splash-ui');
  if (!ui || ui.querySelector('.boot-actions')) return;
  const row = document.createElement('div');
  row.className = 'boot-actions';
  const retry = document.createElement('button');
  retry.className = 'play small';
  retry.textContent = 'Try again';
  retry.onclick = () => location.reload();
  const fresh = document.createElement('button');
  fresh.className = 'play small';
  fresh.textContent = 'Start new island';
  fresh.onclick = () => {
    try {
      const raw = localStorage.getItem(SAVE.key);
      if (raw) {
        try {
          localStorage.setItem(SAVE.key + '-backup', raw);
        } catch {
          if (!confirm('There is no room to keep a backup of your saved island. Start a new island anyway? The old one will be lost.')) return;
        }
        // Pearls (bought or found) go with the player, as they do for any new island.
        const pearls = pearlsInSave(raw);
        if (pearls) {
          const waiting = Number(localStorage.getItem(PEARL_CARRY_KEY)) || 0;
          try { localStorage.setItem(PEARL_CARRY_KEY, String(waiting + pearls)); } catch {
            if (!confirm(`There is no room to carry over your ${pearls} pearls. Start a new island anyway?`)) return;
          }
        }
        localStorage.removeItem(SAVE.key);
      }
    } catch {
      /* storage unavailable */
    }
    location.href = location.pathname;
  };
  row.append(retry);
  if (!contextLost) row.append(fresh);
  const msg = document.createElement('p');
  msg.className = 'splash-hint';
  msg.textContent = e instanceof Error ? e.message.slice(0, 140) : String(e).slice(0, 140);
  ui.append(row, msg);
}

setTimeout(() => void boot(), 50);
