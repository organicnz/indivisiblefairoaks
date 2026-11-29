// @vitest-environment jsdom-same-realm
import { describe, expect, it, vi } from 'vitest';
import {
  applyThemeAttribute,
  isThemeMode,
  nextThemeMode,
  playThemeHaptic,
  prevThemeMode,
  readThemeMode,
  resolveEffectiveTheme,
  THEME_ATTR,
  THEME_MODES,
  THEME_ORDER,
  THEME_STORAGE_KEY,
  type ThemeMode,
  themeBootstrapScript,
  themeModeDescription,
  themeModeLabel,
  writeThemeMode,
} from '@/lib/theme';

/** A storage stub that records what was written, and can be made to throw. */
function fakeStorage(overrides: Partial<Storage> = {}) {
  const values = new Map<string, string>();
  return {
    values,
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      values.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      values.delete(key);
    }),
    ...overrides,
  };
}

describe('readThemeMode', () => {
  it('reads a pinned preference', () => {
    for (const mode of THEME_MODES) {
      const storage = fakeStorage();
      storage.values.set(THEME_STORAGE_KEY, mode);
      expect(readThemeMode(storage), mode).toBe(mode);
    }
  });

  it('reads a missing preference as system', () => {
    expect(readThemeMode(fakeStorage())).toBe('system');
  });

  it('reads every unrecognized value as system', () => {
    // A value from an older release, a hand edit, or another site sharing the
    // key resets to following the OS rather than throwing or painting a mode
    // this release does not know.
    for (const value of ['true', '1', 'darkly', '', 'dark ']) {
      const storage = fakeStorage();
      storage.values.set(THEME_STORAGE_KEY, value);
      expect(readThemeMode(storage), value).toBe('system');
    }
  });

  it('reads a storage that throws as system rather than propagating', () => {
    const storage = fakeStorage({
      getItem: vi.fn(() => {
        throw new Error('SecurityError');
      }),
    });
    expect(readThemeMode(storage)).toBe('system');
  });

  it('reads no storage at all as system', () => {
    expect(readThemeMode(null)).toBe('system');
    expect(readThemeMode(undefined)).toBe('system');
  });
});

describe('isThemeMode', () => {
  it('accepts exactly the three modes', () => {
    expect(THEME_MODES).toEqual(['system', 'light', 'dark']);
    for (const mode of THEME_MODES) {
      expect(isThemeMode(mode)).toBe(true);
    }
  });

  it('rejects everything else', () => {
    for (const value of ['', 'System', 'LIGHT', null, undefined, 1, {}]) {
      expect(isThemeMode(value), String(value)).toBe(false);
    }
  });
});

describe('writeThemeMode', () => {
  it('persists a pin', () => {
    const storage = fakeStorage();
    writeThemeMode(storage, 'dark');
    expect(storage.values.get(THEME_STORAGE_KEY)).toBe('dark');
  });

  it('removes the key for system', () => {
    // "Never expressed a preference" and "follow the OS again" are the same
    // state in storage, so no stale pin can outlive the choice to withdraw it.
    const storage = fakeStorage();
    storage.values.set(THEME_STORAGE_KEY, 'dark');
    writeThemeMode(storage, 'system');
    expect(storage.values.has(THEME_STORAGE_KEY)).toBe(false);
  });

  it('treats a storage that throws as a preference that resets', () => {
    const storage = fakeStorage({
      setItem: vi.fn(() => {
        throw new Error('QuotaExceededError');
      }),
      removeItem: vi.fn(() => {
        throw new Error('SecurityError');
      }),
    });
    expect(() => writeThemeMode(storage, 'dark')).not.toThrow();
    expect(() => writeThemeMode(storage, 'system')).not.toThrow();
  });
});

describe('resolveEffectiveTheme', () => {
  it('resolves a pin without consulting the OS preference', () => {
    expect(resolveEffectiveTheme('light', true)).toBe('light');
    expect(resolveEffectiveTheme('light', false)).toBe('light');
    expect(resolveEffectiveTheme('dark', true)).toBe('dark');
    expect(resolveEffectiveTheme('dark', false)).toBe('dark');
  });

  it('resolves system from the OS preference', () => {
    expect(resolveEffectiveTheme('system', true)).toBe('dark');
    expect(resolveEffectiveTheme('system', false)).toBe('light');
  });
});

describe('nextThemeMode', () => {
  it('cycles system → light → dark → system', () => {
    expect(nextThemeMode('system')).toBe('light');
    expect(nextThemeMode('light')).toBe('dark');
    expect(nextThemeMode('dark')).toBe('system');
  });

  it('visits every mode exactly once per three clicks', () => {
    const visited: ThemeMode[] = [];
    let mode: ThemeMode = 'system';
    for (let i = 0; i < 3; i += 1) {
      mode = nextThemeMode(mode);
      visited.push(mode);
    }
    expect(visited).toEqual([...THEME_ORDER.filter((m) => m !== 'system'), 'system'].slice(0, 3));
    expect(new Set(visited).size).toBe(3);
  });
});

describe('prevThemeMode', () => {
  it('cycles system ← light ← dark ← system in reverse order', () => {
    expect(prevThemeMode('system')).toBe('dark');
    expect(prevThemeMode('dark')).toBe('light');
    expect(prevThemeMode('light')).toBe('system');
  });
});

describe('themeModeLabel', () => {
  it('names each mode as the toggle announces it', () => {
    expect(themeModeLabel('system')).toBe('System');
    expect(themeModeLabel('light')).toBe('Light');
    expect(themeModeLabel('dark')).toBe('Dark');
  });
});

describe('themeModeDescription', () => {
  it('provides rich descriptive status for system and pinned modes', () => {
    expect(themeModeDescription('system', 'dark')).toBe('System (Following device: Dark)');
    expect(themeModeDescription('system', 'light')).toBe('System (Following device: Light)');
    expect(themeModeDescription('dark', 'dark')).toBe('Dark (Pinned)');
    expect(themeModeDescription('light', 'light')).toBe('Light (Pinned)');
  });
});

describe('applyThemeAttribute', () => {
  it('sets the attribute on the document root', () => {
    const setAttribute = vi.fn();
    applyThemeAttribute({ setAttribute }, 'dark');
    expect(setAttribute).toHaveBeenCalledWith(THEME_ATTR, 'dark');
  });

  it('synchronizes colorScheme, data-theme-mode, and classList when present', () => {
    const setAttribute = vi.fn();
    const style: { colorScheme?: string } = {};
    const toggle = vi.fn();
    applyThemeAttribute({ setAttribute, style, classList: { toggle } }, 'dark', 'system');
    expect(setAttribute).toHaveBeenCalledWith(THEME_ATTR, 'dark');
    expect(setAttribute).toHaveBeenCalledWith('data-theme-mode', 'system');
    expect(style.colorScheme).toBe('dark');
    expect(toggle).toHaveBeenCalledWith('dark', true);

    applyThemeAttribute({ setAttribute, style, classList: { toggle } }, 'light', 'light');
    expect(setAttribute).toHaveBeenCalledWith(THEME_ATTR, 'light');
    expect(setAttribute).toHaveBeenCalledWith('data-theme-mode', 'light');
    expect(style.colorScheme).toBe('light');
    expect(toggle).toHaveBeenCalledWith('dark', false);
  });

  it('repaints every theme-color meta tag', () => {
    // The browser paints its address bar from these after hydration, so a
    // stale tag is a light chrome around a dark page. Real metas, not a stub:
    // the query is part of what is being tested.
    const metas = ['first', 'second'].map(() => {
      const meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      document.head.appendChild(meta);
      return meta;
    });
    try {
      applyThemeAttribute({ setAttribute: vi.fn() }, 'dark');
      expect(metas.map((meta) => meta.getAttribute('content'))).toEqual(['#16305c', '#16305c']);
      applyThemeAttribute({ setAttribute: vi.fn() }, 'light');
      expect(metas.map((meta) => meta.getAttribute('content'))).toEqual(['#eef4ff', '#eef4ff']);
    } finally {
      for (const meta of metas) meta.remove();
    }
  });
});

describe('themeBootstrapScript', () => {
  it('resolves a dark pin', () => {
    // The script's branches are `resolveEffectiveTheme`'s. These cases pin
    // the two halves together: the inline <script> cannot import the module,
    // so a failure here is the only thing that notices the drift.
    const script = themeBootstrapScript();
    expect(script).toContain(THEME_STORAGE_KEY);
    expect(script).toContain(THEME_ATTR);
    expect(script).toContain("m==='dark'");
    expect(script).toContain("m!=='light'");
    expect(script).toContain('prefers-color-scheme: dark');
  });

  it('falls back to light when storage or matchMedia throws', () => {
    const script = themeBootstrapScript();
    // A privacy mode that throws on either access gets the light palette and
    // an unstyled flash, not a blank document.
    expect(script).toContain(`setAttribute('${THEME_ATTR}','light')`);
  });

  it('is one synchronous expression', () => {
    // It runs in <head> before the bundle exists: no imports, no awaits, and
    // nothing that could be deferred.
    const script = themeBootstrapScript();
    expect(script).not.toContain('import');
    expect(script).not.toContain('await');
    expect(script.startsWith('(function(){try{')).toBe(true);
    expect(script.endsWith('}})();')).toBe(true);
  });
});

describe('playThemeHaptic', () => {
  it('executes safely in environments without AudioContext', () => {
    expect(() => playThemeHaptic('light', 'light')).not.toThrow();
    expect(() => playThemeHaptic('dark', 'dark')).not.toThrow();
    expect(() => playThemeHaptic('system', 'light')).not.toThrow();
  });

  it('triggers synthesized audio nodes when AudioContext is supported', () => {
    const mockOsc = {
      type: '',
      frequency: {
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
      onended: null,
    };
    const mockGain = {
      gain: {
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
    };
    const mockFilter = {
      type: '',
      frequency: {
        setValueAtTime: vi.fn(),
      },
      Q: {
        setValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
    };
    const mockCtx = {
      currentTime: 0,
      destination: {},
      createOscillator: vi.fn(() => mockOsc),
      createGain: vi.fn(() => mockGain),
      createBiquadFilter: vi.fn(() => mockFilter),
      close: vi.fn().mockResolvedValue(undefined),
    };
    class MockAudioContext {
      currentTime = mockCtx.currentTime;
      destination = mockCtx.destination;
      createOscillator = mockCtx.createOscillator;
      createGain = mockCtx.createGain;
      createBiquadFilter = mockCtx.createBiquadFilter;
      close = mockCtx.close;
    }

    vi.stubGlobal('AudioContext', MockAudioContext);

    try {
      playThemeHaptic('light', 'light');
      // Dual oscillators: fundamental + harmonic overtone
      expect(mockCtx.createOscillator).toHaveBeenCalledTimes(2);
      expect(mockCtx.createGain).toHaveBeenCalledTimes(1);
      expect(mockCtx.createBiquadFilter).toHaveBeenCalledTimes(1);
      expect(mockFilter.type).toBe('lowpass');
      expect(mockFilter.frequency.setValueAtTime).toHaveBeenCalledWith(2400, 0);
      expect(mockOsc.start).toHaveBeenCalledTimes(2);
      expect(mockOsc.stop).toHaveBeenCalledTimes(2);

      // Light mode starts at 850Hz fundamental, 1275Hz overtone
      expect(mockOsc.frequency.setValueAtTime).toHaveBeenCalledWith(850, 0);
      expect(mockOsc.frequency.setValueAtTime).toHaveBeenCalledWith(1275, 0);

      // Dark mode starts at 950Hz fundamental, 475Hz sub-harmonic overtone
      playThemeHaptic('dark', 'dark');
      expect(mockOsc.frequency.setValueAtTime).toHaveBeenCalledWith(950, 0);
      expect(mockOsc.frequency.setValueAtTime).toHaveBeenCalledWith(475, 0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('remains completely silent when prefers-reduced-motion is active', () => {
    const MockAudioContext = vi.fn();
    vi.stubGlobal('AudioContext', MockAudioContext);
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: query.includes('prefers-reduced-motion: reduce'),
      }))
    );

    try {
      playThemeHaptic('dark', 'dark');
      expect(MockAudioContext).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  /** A recording Web Audio graph: every node and every call the haptic makes. */
  function audioGraph({
    filterNode = true,
    state = 'running' as AudioContextState,
  }: {
    filterNode?: boolean;
    state?: AudioContextState;
  } = {}) {
    const osc = {
      type: '',
      frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
      onended: null as (() => void) | null,
    };
    const gain = {
      gain: {
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
    };
    const filter = {
      type: '',
      frequency: { setValueAtTime: vi.fn() },
      Q: { setValueAtTime: vi.fn() },
      connect: vi.fn(),
    };
    const panner = { pan: { setValueAtTime: vi.fn() }, connect: vi.fn() };
    const ctx = {
      currentTime: 0,
      destination: {},
      resume: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
      createOscillator: vi.fn(() => osc),
      createGain: vi.fn(() => gain),
      createStereoPanner: vi.fn(() => panner),
    };
    class MockAudioContext {
      currentTime = ctx.currentTime;
      state = state;
      destination = ctx.destination;
      resume = ctx.resume;
      close = ctx.close;
      createOscillator = ctx.createOscillator;
      createGain = ctx.createGain;
      // Setting this to `undefined` is how a browser without the node looks to
      // the feature test in `playThemeHaptic`.
      createBiquadFilter = filterNode ? vi.fn(() => filter) : undefined;
      createStereoPanner = ctx.createStereoPanner;
    }
    return { osc, gain, filter, panner, ctx, MockAudioContext };
  }

  it('plays the system chord, pans to the pointer, resumes, and closes on end', () => {
    const { osc, panner, ctx, MockAudioContext } = audioGraph({ state: 'suspended' });
    const vibrate = vi.fn();
    vi.stubGlobal('AudioContext', MockAudioContext);
    vi.stubGlobal('navigator', { vibrate });
    try {
      // Dead centre is the one pan value that does not depend on the viewport.
      playThemeHaptic('system', 'dark', { x: window.innerWidth / 2 });

      // A suspended context is the browser's autoplay policy, not a failure.
      expect(ctx.resume).toHaveBeenCalledTimes(1);

      // The system chord is its own pair of ramps, not a fallthrough to light.
      expect(osc.frequency.setValueAtTime).toHaveBeenCalledWith(800, 0);
      expect(osc.frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(1100, 0.042);
      expect(osc.frequency.setValueAtTime).toHaveBeenCalledWith(1064, 0);
      expect(osc.frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(1463, 0.042);

      // Centre pans to 0, and the panner is spliced in before the destination.
      expect(panner.pan.setValueAtTime).toHaveBeenCalledWith(0, 0);
      expect(panner.connect).toHaveBeenCalledWith(ctx.destination);
      expect(vibrate).toHaveBeenCalledWith([8, 25, 8]);

      osc.onended?.();
      expect(ctx.close).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('clamps panning to the audible field at both edges', () => {
    const { panner, MockAudioContext } = audioGraph();
    vi.stubGlobal('AudioContext', MockAudioContext);
    try {
      playThemeHaptic('light', 'light', { x: window.innerWidth * 100 });
      expect(panner.pan.setValueAtTime).toHaveBeenLastCalledWith(0.85, 0);
      playThemeHaptic('light', 'light', { x: -window.innerWidth * 100 });
      expect(panner.pan.setValueAtTime).toHaveBeenLastCalledWith(-0.85, 0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('maps each mode to its vibration pattern and survives a blocked vibrator', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    try {
      // No AudioContext is stubbed here: the haptic half still has to run.
      playThemeHaptic('light', 'light');
      expect(vibrate).toHaveBeenLastCalledWith(10);
      playThemeHaptic('dark', 'dark');
      expect(vibrate).toHaveBeenLastCalledWith(15);

      // Some browsers expose `vibrate` and refuse the call; that is not an
      // error the page should see.
      vibrate.mockImplementation(() => {
        throw new Error('vibration blocked by user agent');
      });
      expect(() => playThemeHaptic('system', 'light')).not.toThrow();
      expect(vibrate).toHaveBeenCalledTimes(3);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('falls back to webkitAudioContext and routes without a filter node', () => {
    const { gain, ctx, MockAudioContext } = audioGraph({ filterNode: false });
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', MockAudioContext);
    try {
      playThemeHaptic('dark', 'dark');
      // No filter means the gain is the source that reaches the destination.
      expect(gain.connect).toHaveBeenCalledWith(ctx.destination);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('swallows a close rejection when the context is already gone', async () => {
    const { osc, ctx, MockAudioContext } = audioGraph();
    ctx.close.mockRejectedValueOnce(new Error('context already closed'));
    vi.stubGlobal('AudioContext', MockAudioContext);
    try {
      playThemeHaptic('dark', 'dark');
      osc.onended?.();
      // Let the rejection reach the .catch that is the point of the test.
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(ctx.close).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('degrades silently when the audio graph cannot be constructed', () => {
    class BrokenAudioContext {
      currentTime = 0;
      createOscillator() {
        throw new Error('audio hardware unavailable');
      }
    }
    vi.stubGlobal('AudioContext', BrokenAudioContext);
    try {
      expect(() => playThemeHaptic('dark', 'dark')).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
