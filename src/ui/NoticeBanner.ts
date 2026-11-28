/**
 * The gold-framed notice banner at the top centre of the screen (the approved frame artwork,
 * public/ui/notice-frame.webp, with text, an icon and a picture laid over its dark centre). It
 * slides in from the top with a little scale and fade, the frame catches a golden shimmer and the
 * tick draws itself in; it stays four seconds, then fades away. Notices that arrive together queue
 * and show one after another. It never blocks play: only news about a place can be tapped, to go there.
 *
 * Kept general (an icon, a heading, a line, a highlighted line, an optional picture) so research,
 * population and achievement notices can use it too.
 */
export interface Notice {
  title: string;
  line: string;
  /** Highlighted line beneath (a benefit), or none. */
  benefit?: string | null;
  /** Picture on the right (a data URL or image path), or none. */
  image?: string | null;
  icon?: 'tick' | 'star';
  /** A big moment (a new title, a wish granted): shown on its own, never merged with other news. */
  important?: boolean;
  /** Small line above the title (defaults to "Complete", or "Milestone" when important). */
  kicker?: string;
  /** Tapping the banner does this (takes the camera to the news); without it the banner ignores input. */
  onClick?: () => void;
  /** A short name for it when listed with others ("Hut"), and what it is ("Building Complete"). */
  short?: string;
  group?: string;
}

/** How a group of several reads in one banner's heading. */
const PLURAL: Record<string, string> = {
  'Building Complete': 'Buildings Complete',
  'Upgrade Complete': 'Upgrades Complete',
};

/** Names listed in a combined banner before "+N more". */
const LIST_MAX = 4;

/**
 * Everyday notices arriving together become one banner ("3 Buildings Complete: Hut, Well, Torch");
 * big moments (`important`) keep a banner of their own, in the order they came.
 */
export function combineNotices(list: Notice[]): Notice[] {
  const news = list.filter((n) => !n.important);
  if (news.length < 2) return list;
  const group = news[0].group ?? news[0].title;
  const same = news.every((n) => (n.group ?? n.title) === group);
  const names = news.map((n) => n.short ?? n.title);
  const shown = names.slice(0, LIST_MAX).join(same ? ', ' : ' · ') + (names.length > LIST_MAX ? ` +${names.length - LIST_MAX} more` : '');
  const merged: Notice = {
    title: same && PLURAL[group] ? `${news.length} ${PLURAL[group]}` : 'Village News',
    line: shown,
    kicker: same ? news[0].kicker : undefined,
    icon: news.every((n) => n.icon === 'star') ? 'star' : 'tick',
    group,
  };
  const first = list.indexOf(news[0]);
  const out = list.filter((n) => n.important);
  out.splice(list.slice(0, first).filter((n) => n.important).length, 0, merged);
  return out;
}

/** Seconds a notice stays fully shown, and its entrance and exit. */
const HOLD = 4, ENTER = 0.5, LEAVE = 0.6;

const STAR_SVG = `<svg viewBox="0 0 48 48" aria-hidden="true"><circle class="nb-tick-ring nb-star-ring" cx="24" cy="24" r="20"/><path class="nb-star" d="M24 11l4 8.5 9.3 1.1-6.9 6.4 1.8 9.2L24 31.6l-8.2 4.6 1.8-9.2-6.9-6.4 9.3-1.1z"/></svg>`;

const TICK_SVG = `<svg viewBox="0 0 48 48" aria-hidden="true"><circle class="nb-tick-ring" cx="24" cy="24" r="20"/><path class="nb-tick-mark" d="M14.5 24.5l6.5 6.5 13-14"/></svg>`;

/** Banner widths tried in turn until the words fit (px; never wider than the screen allows). */
const NOTICE_WIDTHS = [440, 500, 560, 620];
/** Taller frames tried after that (the artwork is 1200 × 400). */
const NOTICE_TALLER = [440, 480, 520, 570, 620, 680, 750, 830, 920];

export class NoticeBanner {
  private queue: Notice[] = [];
  private showing = false;
  private el: HTMLDivElement;
  private title: HTMLElement;
  private line: HTMLElement;
  private benefit: HTMLElement;
  private image: HTMLImageElement;
  private icon: HTMLElement;
  private timers: number[] = [];
  /** The frame image has loaded (or given up waiting): notices may show. */
  private ready = false;
  private waiting = false;
  private frameReady: Promise<void>;

  constructor(parent: HTMLElement = document.body, private base = '') {
    this.el = document.createElement('div');
    this.el.className = 'notice-banner';
    this.el.setAttribute('role', 'status');
    this.el.setAttribute('aria-live', 'polite');
    this.el.innerHTML = `<div class="nb-shimmer"></div><div class="nb-body"><div class="nb-icon"></div><div class="nb-text"><div class="nb-title"></div><div class="nb-line"></div><div class="nb-benefit"></div></div><div class="nb-pic"><img alt=""></div></div>`;
    // The frame by its absolute address, set on the elements themselves: a url() kept in a CSS
    // variable resolves against the stylesheet using it (assets/ in a built game), not the page.
    const frame = new URL(`${base}ui/notice-frame.webp`, document.baseURI).href;
    const css = `url("${frame}")`;
    this.el.style.setProperty('--nb-frame', css);
    this.el.style.backgroundImage = css;
    const shimmer = this.el.querySelector<HTMLElement>('.nb-shimmer')!;
    shimmer.style.setProperty('-webkit-mask-image', css);
    shimmer.style.setProperty('mask-image', css);
    // Fetch it now (a hidden banner's background isn't loaded until it shows), and hold the first
    // notice until it is ready so no banner ever appears without its frame (at most a few seconds).
    const img = new Image();
    img.src = frame;
    this.frameReady = Promise.race([
      (img.decode ? img.decode() : new Promise<void>((ok) => { img.onload = () => ok(); })).catch(() => {}),
      new Promise<void>((ok) => { const t = setTimeout(ok, 4000) as unknown as { unref?: () => void }; t.unref?.(); }),
    ]).then(() => { this.ready = true; });
    this.title = this.el.querySelector('.nb-title')!;
    this.line = this.el.querySelector('.nb-line')!;
    this.benefit = this.el.querySelector('.nb-benefit')!;
    this.image = this.el.querySelector('.nb-pic img')!;
    this.icon = this.el.querySelector('.nb-icon')!;
    parent.appendChild(this.el);
  }

  /** Show a notice now, or after the ones already waiting. */
  push(n: Notice): void {
    this.queue.push(n);
    if (this.showing || this.waiting) return;
    if (this.ready) this.next();
    else {
      this.waiting = true;
      this.frameReady.then(() => { this.waiting = false; if (!this.showing) this.next(); });
    }
  }

  /** How many are shown or waiting (for tests and the toast offset). */
  get pending(): number {
    return this.queue.length + (this.showing ? 1 : 0);
  }

  /**
   * Make the words fit the frame's dark centre, never cutting them short: first let the banner grow
   * a size (the frame keeps its shape, so a wider banner is a taller one too), then let it stand
   * taller, then ease the type down a little; at the very last, taller again until everything shows.
   */
  private fit(): void {
    const body = this.el.querySelector('.nb-body') as HTMLElement, text = this.el.querySelector('.nb-text') as HTMLElement;
    const parts = [this.title, this.line, this.benefit];
    // Overflowing the dark centre, or a word wider than its line: never cut short, so it must grow.
    const over = () => text.scrollHeight > body.clientHeight + 1 || parts.some((t) => !t.hidden && t.scrollWidth > t.clientWidth + 1);
    for (const t of parts) t.style.fontSize = '';
    this.el.style.aspectRatio = '';
    for (const w of NOTICE_WIDTHS) {
      this.el.style.width = `min(${w}px, 94vw)`;
      if (!over()) return;
    }
    // Still too much (a narrow phone): let the frame stand taller (its gold ends stretch a little).
    for (const h of NOTICE_TALLER) {
      this.el.style.aspectRatio = `1200 / ${h}`;
      if (!over()) return;
    }
    // Then smaller type (to 80%), and if even that is not enough, taller again until it all shows.
    const base = parts.map((t) => parseFloat(getComputedStyle(t).fontSize));
    for (let k = 1; k <= 7 && over(); k++) parts.forEach((t, j) => { t.style.fontSize = `${base[j] * (1 - k * 0.03)}px`; });
    for (let h = 960; h <= 2400 && over(); h += 80) this.el.style.aspectRatio = `1200 / ${h}`;
  }

  private next(): void {
    const n = this.queue.shift();
    if (!n) {
      this.showing = false;
      document.body.classList.remove('notice-showing');
      return;
    }
    this.showing = true;
    this.title.textContent = n.title;
    this.line.textContent = n.line;
    this.benefit.textContent = n.benefit ?? '';
    this.benefit.hidden = !n.benefit;
    this.icon.innerHTML = n.icon === 'star' ? STAR_SVG : TICK_SVG;
    // News about a place: tapping the banner goes there.
    this.el.classList.toggle('nb-click', !!n.onClick);
    this.el.onclick = n.onClick ? () => { n.onClick!(); this.el.classList.remove('nb-click'); this.el.onclick = null; } : null;
    if (n.onClick) this.el.title = 'Show me';
    else this.el.removeAttribute('title');
    this.el.classList.toggle('has-pic', !!n.image);
    if (n.image) this.image.src = n.image;
    else this.image.removeAttribute('src');
    document.body.classList.add('notice-showing');
    this.fit();
    // The toasts beneath make way for however tall the banner turned out.
    document.body.style.setProperty('--nb-space', `${Math.round(this.el.offsetTop + this.el.offsetHeight)}px`);
    // Restart the entrance animations (shimmer, tick) for every notice.
    this.el.classList.remove('nb-in', 'nb-out');
    void this.el.offsetWidth;
    this.el.classList.add('nb-in');
    this.timers.push(window.setTimeout(() => this.el.classList.add('nb-out'), (ENTER + HOLD) * 1000));
    this.timers.push(window.setTimeout(() => {
      this.el.classList.remove('nb-in', 'nb-out', 'nb-click');
      this.el.onclick = null;
      this.next();
    }, (ENTER + HOLD + LEAVE) * 1000));
  }

  dispose(): void {
    for (const t of this.timers) clearTimeout(t);
    this.el.remove();
  }
}
