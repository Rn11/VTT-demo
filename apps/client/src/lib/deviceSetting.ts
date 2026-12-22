import { create } from 'zustand';

interface DeviceSwitch {
  on: boolean;
  set(on: boolean): void;
}

/** Schalter, der nur auf diesem Gerät gilt (localStorage). */
export function deviceSwitch(key: string, fallback: () => boolean) {
  const initial = (): boolean => {
    try {
      const v = localStorage.getItem(key);
      if (v) return v === 'on';
    } catch {
      /* Speicher gesperrt: Vorgabe nehmen */
    }
    return fallback();
  };
  return create<DeviceSwitch>((set) => ({
    on: initial(),
    set(on) {
      try {
        localStorage.setItem(key, on ? 'on' : 'off');
      } catch {
        /* gilt dann nur bis zum Neuladen */
      }
      set({ on });
    },
  }));
}
