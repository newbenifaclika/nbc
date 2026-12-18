(() => {
  'use strict';
  const STORAGE_KEY = 'nbc_theme_v1';
  const PRESETS = [
    { id: 'forest', name: 'Bosque NBC', hex: '#2f9e66' },
    { id: 'spotify', name: 'Esmeralda', hex: '#1db954' },
    { id: 'violet', name: 'Violeta', hex: '#8b5cf6' },
    { id: 'crimson', name: 'Carmesí', hex: '#e11d48' },
    { id: 'amber', name: 'Ámbar', hex: '#f59e0b' },
    { id: 'ocean', name: 'Océano', hex: '#0ea5e9' },
    { id: 'mono', name: 'Monocromo', hex: '#e4e4e7' },
  ];
  const DEFAULTS = {
    preset: 'forest',
    customHex: '#2f9e66',
    surface: 'graphite',
    dynamicCover: true,
  };

  function isValidHex(value) {
    return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim());
  }

  function hexToRgb(hex) {
    const clean = hex.replace('#', '');
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return { h: h * 360, s: s * 100, l: l * 100 };
  }

  function hslToHex(h, s, l) {
    h = ((h % 360) + 360) % 360;
    s = Math.max(0, Math.min(100, s)) / 100;
    l = Math.max(0, Math.min(100, l)) / 100;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    const toHex = n => Math.round((n + m) * 255).toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }

  function relativeLuminance({ r, g, b }) {
    const channel = v => {
      const n = v / 255;
      return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  }

  function sanitizeState(raw) {
    const next = { ...DEFAULTS };
    if (!raw || typeof raw !== 'object') return next;
    const presetMatch = PRESETS.find(p => p.id === raw.preset);
    if (raw.preset === 'custom') {
      next.preset = 'custom';
      next.customHex = isValidHex(raw.customHex) ? raw.customHex.toLowerCase() : DEFAULTS.customHex;
    } else if (presetMatch) {
      next.preset = presetMatch.id;
      next.customHex = isValidHex(raw.customHex) ? raw.customHex.toLowerCase() : presetMatch.hex;
    } else if (isValidHex(raw.customHex)) {
      next.customHex = raw.customHex.toLowerCase();
    }
    if (raw.surface === 'graphite' || raw.surface === 'oled') next.surface = raw.surface;
    if (typeof raw.dynamicCover === 'boolean') next.dynamicCover = raw.dynamicCover;
    return next;
  }

  function readStorage() {
    try {
      if (typeof localStorage === 'undefined') return { ...DEFAULTS };
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULTS };
      return sanitizeState(JSON.parse(raw));
    } catch {
      return { ...DEFAULTS };
    }
  }

  function writeStorage(next) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      }
    } catch {}
  }

  function resolveAccentHex(s) {
    if (s.preset === 'custom') return isValidHex(s.customHex) ? s.customHex : DEFAULTS.customHex;
    return (PRESETS.find(p => p.id === s.preset) || PRESETS[0]).hex;
  }

  function apply(s) {
    const accent = resolveAccentHex(s);
    const rgb = hexToRgb(accent);
    const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
    const isMono = s.preset === 'mono' || hsl.s < 8;
    const hover = isMono
      ? '#ffffff'
      : hslToHex(hsl.h, Math.min(95, hsl.s + 4), Math.min(72, hsl.l + 7));
    const bright = isMono
      ? '#ffffff'
      : hslToHex(hsl.h, Math.max(42, Math.min(90, hsl.s)), Math.max(72, Math.min(82, hsl.l + 24)));
    const contrast = relativeLuminance(rgb) > 0.36 ? '#07110b' : '#f8faf9';

    try {
      const root = typeof document !== 'undefined' ? document.documentElement : null;
      if (root && root.style) {
        root.style.setProperty('--accent', accent);
        root.style.setProperty('--accent-hover', hover);
        root.style.setProperty('--accent-bright', bright);
        root.style.setProperty('--accent-contrast', contrast);
        root.style.setProperty('--accent-rgb', `${rgb.r}, ${rgb.g}, ${rgb.b}`);
        root.setAttribute('data-surface', s.surface);
        root.setAttribute('data-dynamic-cover', s.dynamicCover ? '1' : '0');
      }
      if (typeof document !== 'undefined' && typeof document.querySelector === 'function') {
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', s.surface === 'oled' ? '#000000' : '#0a0c0b');
      }
    } catch {}
  }

  let state = readStorage();
  apply(state);

  const api = {
    PRESETS: PRESETS.map(p => ({ ...p })),
    get() {
      return { ...state, activeHex: resolveAccentHex(state) };
    },
    set(partial) {
      state = sanitizeState({ ...state, ...(partial || {}) });
      writeStorage(state);
      apply(state);
      return this.get();
    },
    reset() {
      state = { ...DEFAULTS };
      writeStorage(state);
      apply(state);
      return this.get();
    },
    isDynamicCoverEnabled() {
      return !!state.dynamicCover;
    },
  };

  try {
    if (typeof window !== 'undefined') window.NBCTheme = api;
  } catch {}
})();
