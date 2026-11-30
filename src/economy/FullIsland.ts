/**
 * The Full Island: one purchase that opens every settlement stage after the first three.
 *
 * Camp, Hamlet and Village are free. From Healthy village on (wells and healers, the pyre and the
 * Ancestor Altar, then the market, temple, palace and wonders) the village needs the Full Island.
 * The purchase is made with Apple (StoreKit) by the iPhone, iPad and Mac apps through the "store"
 * message handler; the browser edition has no store and points to the App Store instead.
 */
export const FULL_ISLAND = {
  productId: 'games.redhead.aztlanisle.fullisland',
  /** The last free settlement stage (3 = Skilled village, the "Village" title). */
  freeStage: 3,
  /** Shown until the App Store says the price in the player's own currency. */
  fallbackPrice: '£3.99',
  appStoreUrl: 'https://apps.apple.com/app/id6819087430',
};

/** What the app's store reports. */
export interface StoreState {
  owned?: boolean;
  /** The price in the player's currency ("£3.99", "$3.99"). */
  price?: string;
  /** A line to show the player (a purchase waiting for approval, an error). */
  message?: string;
}

interface StoreBridge { postMessage(message: unknown): Promise<unknown> }

const OWNED_KEY = 'aztlan-full-island';

function bridge(): StoreBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { webkit?: { messageHandlers?: { store?: StoreBridge } } }).webkit?.messageHandlers?.store;
}

export class FullIsland {
  /** Bought (as the app's store last said). */
  owned = false;
  price = FULL_ISLAND.fallbackPrice;
  busy = false;
  /** Testing builds can open everything without buying (the game wires this to a testing switch). */
  tester: () => boolean = () => false;
  /** Called whenever ownership or the price changes. */
  onChange: () => void = () => {};

  constructor() {
    // The app remembers a purchase, so the island is open straight away (even offline) while the
    // store confirms it. The browser edition has no store, so nothing there can claim ownership.
    if (bridge()) {
      try { this.owned = localStorage.getItem(OWNED_KEY) === '1'; } catch { /* storage unavailable */ }
    }
    if (typeof window !== 'undefined') {
      // The app calls this when a purchase arrives by itself (Ask to Buy approved, a refund, a
      // purchase made on another device).
      (window as unknown as { aztlanStore?: (s: StoreState) => void }).aztlanStore = (s) => this.apply(s);
    }
  }

  /** The whole island is open. */
  get unlocked(): boolean {
    return this.owned || this.tester();
  }

  /** This device can buy it (the app, not the browser edition). */
  get canBuy(): boolean {
    return !!bridge();
  }

  /** Does reaching this settlement stage need the Full Island? */
  locks(stage: number): boolean {
    return stage > FULL_ISLAND.freeStage && !this.unlocked;
  }

  /** The highest settlement stage the island can reach now. */
  get cap(): number {
    return this.unlocked ? Infinity : FULL_ISLAND.freeStage;
  }

  /** Ask the app what is owned, and the price. */
  async refresh(): Promise<void> {
    await this.send('state');
  }

  /** Buy it. Returns a line to tell the player ('' when there is nothing to say, as on cancel). */
  async buy(): Promise<string> {
    if (!this.canBuy) return 'The Full Island is bought in the Aztlan Isle app on the App Store.';
    const s = await this.send('buy');
    // Success is celebrated by the game itself (see Game.onFullIslandChange); only problems are said here.
    return s?.message ?? '';
  }

  /** Restore an earlier purchase (a new device, or after reinstalling). */
  async restore(): Promise<string> {
    if (!this.canBuy) return 'Purchases are restored in the Aztlan Isle app.';
    const s = await this.send('restore');
    return s?.message ?? (this.owned ? 'Your Full Island has been restored.' : 'No earlier purchase was found for this Apple Account.');
  }

  private async send(cmd: 'state' | 'buy' | 'restore'): Promise<StoreState | null> {
    const b = bridge();
    if (!b || this.busy) return null;
    this.busy = true;
    this.onChange();
    try {
      const reply = (await b.postMessage({ cmd })) as StoreState | null;
      if (reply) this.apply(reply);
      return reply;
    } catch (e) {
      return { message: e instanceof Error ? e.message : String(e) };
    } finally {
      this.busy = false;
      this.onChange();
    }
  }

  apply(s: StoreState): void {
    if (typeof s.owned === 'boolean' && s.owned !== this.owned) {
      this.owned = s.owned;
      try { localStorage.setItem(OWNED_KEY, s.owned ? '1' : '0'); } catch { /* storage unavailable */ }
    }
    if (s.price) this.price = s.price;
    this.onChange();
  }
}
