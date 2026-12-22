import { useCallback, useState } from 'react';
import { CATEGORIES, type CategoryId, type HiddenCategories } from './domain/categories.ts';
import type { SpeedUnit } from './ui/telemetry/speed.ts';

export interface Settings {
  speedUnit: SpeedUnit;
  showTelemetry: boolean;
  /** The small cameras next to the main one. */
  showOtherCameras: boolean;
  /** The calendar and the list of clips. */
  showSidebar: boolean;
  hiddenCategories: HiddenCategories;
}

const STORAGE_KEY = 'teslacam-viewer.settings';

function defaults(): Settings {
  const usesMiles = /-(US|GB)$/.test(navigator.language);
  return {
    speedUnit: usesMiles ? 'mph' : 'kmh',
    showTelemetry: true,
    showOtherCameras: true,
    showSidebar: true,
    hiddenCategories: new Set(),
  };
}

function isCategoryId(value: unknown): value is CategoryId {
  return CATEGORIES.some((category) => category.id === value);
}

function load(): Settings {
  const settings = defaults();
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<string, unknown>;
    if (stored.speedUnit === 'kmh' || stored.speedUnit === 'mph') {
      settings.speedUnit = stored.speedUnit;
    }
    for (const key of ['showTelemetry', 'showOtherCameras', 'showSidebar'] as const) {
      const value = stored[key];
      if (typeof value === 'boolean') settings[key] = value;
    }
    if (Array.isArray(stored.hiddenCategories)) {
      settings.hiddenCategories = new Set(stored.hiddenCategories.filter(isCategoryId));
    }
  } catch {
    // Damaged or blocked storage: continue with the defaults.
  }
  return settings;
}

function save(settings: Settings): void {
  try {
    const stored = { ...settings, hiddenCategories: [...settings.hiddenCategories] };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // Storage can be blocked. Settings then last until the page is closed.
  }
}

/** Preferences that are kept between visits. */
export function useSettings(): [Settings, (changes: Partial<Settings>) => void] {
  const [settings, setSettings] = useState(load);
  const change = useCallback((changes: Partial<Settings>) => {
    setSettings((previous) => {
      const next = { ...previous, ...changes };
      save(next);
      return next;
    });
  }, []);
  return [settings, change];
}
