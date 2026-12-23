/** Mindestabstand zwischen zwei gesendeten Stellen (ms). */
export const STICK_SEND_MS = 80;
/** So oft meldet sich ein stillgehaltener Zeigestock (ms); ohne Meldung verschwindet er bei allen. */
export const STICK_BEAT_MS = 1000;

export interface StickSpot {
  sceneId: string;
  at: { x: number; y: number };
}

type Grip = 'key' | 'press';

/** Eigener Zeigestock: solange Taste oder Finger halten, geht die Stelle gedrosselt an alle. */
export class PointerStick {
  private grips: ReadonlySet<Grip> = new Set();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private sentAt = -Infinity;
  /** Szene, auf der der Zeiger gerade zu sehen ist. */
  private shown: string | null = null;

  constructor(
    /** Jetzige Stelle; null = gerade nichts zu zeigen. */
    private locate: () => StickSpot | null,
    private emit: (sceneId: string, at: StickSpot['at'] | null) => void,
  ) {}

  /** Hält ein Finger oder die Maustaste den Zeigestock? */
  get pressed(): boolean {
    return this.grips.has('press');
  }

  hold(grip: Grip, on: boolean): void {
    if (this.grips.has(grip) === on) return;
    this.grips = new Set(on ? [...this.grips, grip] : [...this.grips].filter((g) => g !== grip));
    if (this.grips.size) this.moved();
    else this.stop();
  }

  /** Zeiger bewegt: sofort senden oder, kurz nach der letzten Stelle, gleich danach. */
  moved(): void {
    if (!this.grips.size) return;
    clearTimeout(this.timer);
    const wait = this.sentAt + STICK_SEND_MS - performance.now();
    if (wait <= 0) this.beat();
    else this.timer = setTimeout(this.beat, wait);
  }

  stop(): void {
    clearTimeout(this.timer);
    this.grips = new Set();
    this.takeAway();
  }

  private beat = (): void => {
    const spot = this.locate();
    if (spot?.sceneId !== this.shown) this.takeAway();
    if (spot) {
      this.shown = spot.sceneId;
      this.sentAt = performance.now();
      this.emit(spot.sceneId, spot.at);
    }
    this.timer = setTimeout(this.beat, STICK_BEAT_MS);
  };

  private takeAway(): void {
    const { shown } = this;
    this.shown = null;
    if (shown) this.emit(shown, null);
  }
}
