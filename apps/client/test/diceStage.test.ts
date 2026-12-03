import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// WebGL gibt es in Node nicht: Renderer und Umgebungskarte durch Attrappen ersetzen.
const created: FakeRenderer[] = [];

class FakeCanvas {
  style: Record<string, string> = {};
  className = '';
  parentElement: FakeHost | null = null;
  addEventListener = vi.fn();
  remove() {
    if (this.parentElement) this.parentElement.children.delete(this);
    this.parentElement = null;
  }
}

class FakeHost {
  children = new Set<FakeCanvas>();
  appendChild(c: FakeCanvas) {
    c.remove();
    c.parentElement = this;
    this.children.add(c);
  }
}

class FakeRenderer {
  domElement = new FakeCanvas();
  shadowMap = { enabled: false, type: 0 };
  toneMapping = 0;
  outputColorSpace = '';
  setPixelRatio = vi.fn();
  setSize = vi.fn();
  dispose = vi.fn();
  forceContextLoss = vi.fn();
  extensions = { has: () => true };
  /** Material-Zustand wie bei three: nach Freigabe fehlt `currentProgram`. */
  programs = new Map<object, { isReady(): boolean } | undefined>();
  properties = { get: (m: object) => ({ currentProgram: this.programs.get(m) }) };
  compile = vi.fn(() => {
    this.visibleWhileCompiling = this.probe?.visible ?? null;
    return new Set(this.programs.keys());
  });
  probe: { visible: boolean } | null = null;
  visibleWhileCompiling: boolean | null = null;
  constructor() {
    created.push(this);
  }
}

vi.mock('three', async (orig) => {
  const real = await orig<typeof import('three')>();
  class FakePmrem {
    fromScene() {
      return { texture: { dispose: vi.fn() } };
    }
    dispose() {}
  }
  return { ...real, WebGLRenderer: FakeRenderer, PMREMGenerator: FakePmrem };
});

const stageModule = () => import('../src/lib/diceStage');

describe('Würfel-Bühne', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    created.length = 0;
  });
  afterEach(async () => {
    (await stageModule()).releaseStage();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('nutzt Renderer und WebGL-Kontext für mehrere Würfe weiter', async () => {
    const { acquireStage, parkStage } = await stageModule();
    const host = new FakeHost() as unknown as HTMLElement;
    const a = acquireStage(host, 800, 600);
    parkStage();
    const b = acquireStage(host, 1024, 768);
    expect(b.renderer).toBe(a.renderer);
    expect(created).toHaveLength(1);
    expect(created[0]!.setSize).toHaveBeenLastCalledWith(1024, 768);
  });

  it('nimmt die Leinwand nach dem Wurf aus dem Bild und gibt sie erst nach langer Ruhe frei', async () => {
    const { acquireStage, parkStage, IDLE_RELEASE_MS } = await stageModule();
    const host = new FakeHost();
    acquireStage(host as unknown as HTMLElement, 800, 600);
    expect(host.children.size).toBe(1);
    parkStage();
    expect(host.children.size).toBe(0);
    vi.advanceTimersByTime(IDLE_RELEASE_MS - 1);
    expect(created[0]!.dispose).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(created[0]!.dispose).toHaveBeenCalled();
    expect(created[0]!.forceContextLoss).toHaveBeenCalled();
    acquireStage(host as unknown as HTMLElement, 800, 600);
    expect(created).toHaveLength(2);
  });

  it('ein neuer Wurf hält die Freigabe auf', async () => {
    const { acquireStage, parkStage, IDLE_RELEASE_MS } = await stageModule();
    const host = new FakeHost() as unknown as HTMLElement;
    acquireStage(host, 800, 600);
    parkStage();
    vi.advanceTimersByTime(IDLE_RELEASE_MS / 2);
    acquireStage(host, 800, 600);
    vi.advanceTimersByTime(IDLE_RELEASE_MS);
    expect(created[0]!.dispose).not.toHaveBeenCalled();
  });

  it('übersetzt Shader auch für noch unsichtbare Teile und blendet sie danach wieder aus', async () => {
    const { acquireStage, precompile } = await stageModule();
    const { Mesh, PerspectiveCamera } = await import('three');
    const stage = acquireStage(new FakeHost() as unknown as HTMLElement, 800, 600);
    const hidden = new Mesh();
    hidden.visible = false;
    stage.scene.add(hidden);
    created[0]!.probe = hidden;
    await precompile(stage, new PerspectiveCamera());
    expect(created[0]!.visibleWhileCompiling).toBe(true);
    expect(hidden.visible).toBe(false);
  });

  it('wartet auf Shader und übersteht zwischendurch freigegebene Materialien', async () => {
    const { acquireStage, precompile } = await stageModule();
    const { PerspectiveCamera } = await import('three');
    const stage = acquireStage(new FakeHost() as unknown as HTMLElement, 800, 600);
    let checks = 0;
    const slow = {};
    const disposed = {};
    created[0]!.programs.set(slow, { isReady: () => ++checks > 2 });
    created[0]!.programs.set(disposed, undefined);
    const done = precompile(stage, new PerspectiveCamera());
    await vi.advanceTimersByTimeAsync(100);
    await expect(done).resolves.toBeUndefined();
    expect(checks).toBe(3);
  });
});
