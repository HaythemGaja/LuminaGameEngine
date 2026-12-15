// Minimal DOM/browser stubs so engine modules can load under `node --test`.
// Import this module FIRST in every test file (ESM evaluates imports in order).

export const winListeners = new Map();

export function fireWindow(type, event = {}) {
    for (const fn of (winListeners.get(type) || [])) fn(event);
}

export function makeCtx() {
    const calls = [];
    const ctx = {
        canvas: { width: 800, height: 600 },
        calls,
        saveCount: 0,
        restoreCount: 0,
        save() { this.saveCount++; calls.push(['save']); },
        restore() { this.restoreCount++; calls.push(['restore']); },
        setTransform() {}, translate() {}, rotate() {}, scale() {},
        beginPath() {}, fill() {}, stroke() {}, clip() {}, rect() {}, roundRect() {},
        arc(...a) { calls.push(['arc', ...a]); },
        fillRect(...a) { calls.push(['fillRect', ...a]); },
        strokeRect(...a) { calls.push(['strokeRect', ...a]); },
        fillText(...a) { calls.push(['fillText', ...a]); },
        strokeText(...a) { calls.push(['strokeText', ...a]); },
        drawImage(...a) { calls.push(['drawImage', ...a]); },
        clearRect() {},
        measureText: (t) => ({ width: String(t).length * 10 }),
        createRadialGradient: () => ({ addColorStop() {} }),
        setLineDash() {},
    };
    return ctx;
}

export function makeCanvas(width = 800, height = 600) {
    return {
        width, height, style: {},
        getContext: () => makeCtx(),
        parentElement: null,
    };
}

globalThis.Image = class Image {
    constructor() { this.complete = false; this.naturalWidth = 0; this.width = 0; this.height = 0; }
    set src(v) { this._src = v; }
    get src() { return this._src; }
};

globalThis.window = globalThis;
globalThis.innerWidth = 800;
globalThis.innerHeight = 600;
globalThis.addEventListener = (type, fn) => {
    if (!winListeners.has(type)) winListeners.set(type, []);
    winListeners.get(type).push(fn);
};
globalThis.removeEventListener = (type, fn) => {
    winListeners.set(type, (winListeners.get(type) || []).filter(f => f !== fn));
};
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};
globalThis.CustomEvent = class CustomEvent { constructor(type, opts) { this.type = type; this.detail = opts?.detail; } };

globalThis.localStorage = {
    _data: {},
    getItem(k) { return k in this._data ? this._data[k] : null; },
    setItem(k, v) { this._data[k] = String(v); },
    removeItem(k) { delete this._data[k]; },
    clear() { this._data = {}; },
};

const gameCanvas = makeCanvas();
globalThis.document = {
    getElementById: (id) => (id === 'game-canvas' ? gameCanvas : null),
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => makeCanvas(),
    body: { appendChild() {}, removeChild() {} },
};
