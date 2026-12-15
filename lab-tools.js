// Lab-only helpers (not referenced by the game): place one building and photograph it.
(async function () {
  for (let i = 0; i < 300 && !window.aztlanBooted; i++) await new Promise((r) => setTimeout(r, 200));
  document.getElementById('studio-splash')?.remove();
  document.documentElement.classList.remove('brand-open');
  document.getElementById('loading').click();
  const g = window.game;
  g.introFollow = false; g.autoQuality = () => {}; g.setPreset('high'); g.renderer.setPixelRatio(1.5); g.resize();
  const e = g.buildings.eco; e.godMode = true; Object.assign(e.res, { wood: 9999, stone: 9999, belief: 999 }); e.goods.carvedstone = 999;
  g.time.t = 0.38; g.time.speed = 0.0001;
  const B = g.buildings;
  if (!B.list.some((b) => b.key === 'campfire')) {
    outer: for (let r = 0; r < 40; r++) for (let a = 0; a < Math.max(8, r * 8); a++) {
      const ang = (a / Math.max(8, r * 8)) * 6.283, x = Math.round(84 + Math.cos(ang) * r), z = Math.round(128 + Math.sin(ang) * r);
      if (B.siteCheck('campfire', x, z, 0).ok) { B.place('campfire', x, z, 0, true); break outer; }
    }
  }
  window.snap = (name, w = 1400) => new Promise((res) => {
    const post = g.post, orig = post.render.bind(post);
    post.render = function (...a) {
      const r = orig(...a); post.render = orig;
      const c = g.renderer.domElement, o = document.createElement('canvas');
      o.width = w; o.height = Math.round((w * c.height) / c.width);
      o.getContext('2d').drawImage(c, 0, 0, o.width, o.height);
      fetch('http://127.0.0.1:5199/' + name, { method: 'POST', body: o.toDataURL('image/jpeg', 0.9) }).then(() => res([c.width, c.height]));
      return r;
    };
  });
  window.show = async (key, { tier = 1, near = [84, 128], dist = 11, yaw = 0.6, tilt = 0.95, name, rot = 0, keep = false } = {}) => {
    if (!keep) for (const b of [...B.list]) if (b.key !== 'campfire') B.remove(b, false);
    let placed = null;
    for (let r = 0; r < 70 && !placed; r++) {
      const n = Math.max(8, r * 8);
      for (let a = 0; a < n && !placed; a++) {
        const ang = (a / n) * Math.PI * 2, x = Math.round(near[0] + Math.cos(ang) * r), z = Math.round(near[1] + Math.sin(ang) * r);
        if (B.siteCheck(key, x, z, rot).ok) placed = B.place(key, x, z, rot, true);
      }
    }
    if (!placed) return 'no site';
    if (tier > 1) { placed.tier = tier - 1; placed.upgrading = true; B.finish(placed); }
    for (const p of g.colony.list) { p.x = placed.x + 30; p.z = placed.z + 30; }
    g.rig.goal.tilt = tilt; g.rig.jumpTo(placed.x, placed.z, dist, yaw);
    await new Promise((r) => setTimeout(r, 1800));
    await window.snap(name || key);
    return [placed.cx, placed.cz, placed.x, placed.z];
  };
  window.labReady = true;
})();
