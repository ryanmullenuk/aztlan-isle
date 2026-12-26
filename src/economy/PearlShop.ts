/**
 * Pearl packs: consumable purchases (StoreKit) that add pearls to the island.
 *
 * Each pack is its normal amount plus a 25% bonus (shown as the normal amount crossed out and the
 * bonus amount beside it: the player really gets the bonus, every time). The app reports a bought
 * pack as a transaction; the game adds its pearls and saves, then tells the app to finish the
 * transaction. A transaction the game never confirmed (the app was closed mid-purchase) comes back
 * the next time, and one already credited is never credited twice.
 */
export interface PearlPack {
  id: string;
  /** The pack's normal amount, before the bonus. */
  base: number;
  /** Pearls the player receives (base plus the 25% bonus). */
  pearls: number;
  /** Shown until the App Store gives the price in the player's currency. */
  fallbackPrice: string;
  tag?: string;
}

export const PEARL_BONUS = 0.25;
const pack = (id: string, base: number, fallbackPrice: string, tag?: string): PearlPack =>
  ({ id: `games.redhead.aztlanisle.pearls.${id}`, base, pearls: Math.round(base * (1 + PEARL_BONUS)), fallbackPrice, tag });

export const PEARL_PACKS: PearlPack[] = [
  pack('small', 40, '£0.99'),
  pack('medium', 140, '£2.99', 'Most popular'),
  pack('large', 360, '£6.99', 'Best value'),
];

/** A bought pack waiting to be added to the island. */
export interface PearlGrant { tx: string; product: string }

interface StoreBridge { postMessage(message: unknown): Promise<unknown> }
interface PackReply { prices?: Record<string, string>; grant?: PearlGrant; grants?: PearlGrant[]; message?: string }

const CREDITED_KEY = 'aztlan-pearl-tx';

function bridge(): StoreBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { webkit?: { messageHandlers?: { store?: StoreBridge } } }).webkit?.messageHandlers?.store;
}

export class PearlShop {
  prices: Record<string, string> = {};
  busy = false;
  /** Add pearls to the island and save it (the game wires this up). False if they couldn't be saved. */
  credit: (pearls: number) => boolean = () => false;
  /** A bought pack couldn't be saved yet: it stays with the App Store and comes back at the next launch. */
  onHeld: () => void = () => {};
  /** A pack's pearls arrived (to celebrate). */
  onGranted: (pearls: number) => void = () => {};
  onChange: () => void = () => {};
  /** Grants that came before the island was ready for them. */
  private waiting: PearlGrant[] = [];
  private ready = false;

  get canBuy(): boolean {
    return !!bridge();
  }

  price(p: PearlPack): string {
    return this.prices[p.id] ?? p.fallbackPrice;
  }

  /** The island is loaded: pearls can be added now (and any waiting are). */
  start(): void {
    this.ready = true;
    const w = this.waiting.splice(0);
    for (const g of w) void this.grant(g);
  }

  /** Ask the app for the packs' prices (and any purchases still to be added). */
  async load(): Promise<void> {
    const r = await this.send({ cmd: 'packs', ids: PEARL_PACKS.map((p) => p.id) });
    if (r?.prices) this.prices = r.prices;
    this.onChange();
  }

  /** Buy a pack. Returns a line for the player ('' when bought or cancelled). */
  async buy(p: PearlPack): Promise<string> {
    if (!this.canBuy) return 'Pearls are bought in the Aztlan Isle app on the App Store.';
    const r = await this.send({ cmd: 'buyPack', id: p.id });
    return r?.message ?? '';
  }

  /** Transactions the app hands over: from a reply, or pushed by the app (`window.aztlanStore`). */
  receive(r: PackReply): void {
    if (r.prices) { this.prices = { ...this.prices, ...r.prices }; this.onChange(); }
    for (const g of [...(r.grants ?? []), ...(r.grant ? [r.grant] : [])]) void this.grant(g);
  }

  private async grant(g: PearlGrant): Promise<void> {
    const p = PEARL_PACKS.find((k) => k.id === g.product);
    if (!p) return;
    if (!this.ready) { if (!this.waiting.some((w) => w.tx === g.tx)) this.waiting.push(g); return; }
    const done = this.credited();
    if (!done.includes(g.tx)) {
      // Not saved: don't finish the transaction, or the pearls the player paid for would be gone.
      if (!this.credit(p.pearls)) { this.onHeld(); return; }
      this.remember(g.tx);
      this.onGranted(p.pearls);
    }
    // Only now may the App Store forget it: the pearls are on the island and saved.
    await this.send({ cmd: 'finish', tx: g.tx });
  }

  private credited(): string[] {
    try { return JSON.parse(localStorage.getItem(CREDITED_KEY) ?? '[]') as string[]; } catch { return []; }
  }

  private remember(tx: string): void {
    try { localStorage.setItem(CREDITED_KEY, JSON.stringify([...this.credited(), tx].slice(-100))); } catch { /* storage unavailable */ }
  }

  private async send(message: Record<string, unknown>): Promise<PackReply | null> {
    const b = bridge();
    if (!b) return null;
    const quiet = message.cmd === 'finish';
    if (!quiet) { this.busy = true; this.onChange(); }
    try {
      const r = (await b.postMessage(message)) as PackReply | null;
      if (r && !quiet) this.receive(r);
      return r;
    } catch (e) {
      return { message: e instanceof Error ? e.message : String(e) };
    } finally {
      if (!quiet) { this.busy = false; this.onChange(); }
    }
  }
}
