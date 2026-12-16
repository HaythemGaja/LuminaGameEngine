// Pass 4 (performance + accessibility): pins for warn-once, tilemap draw
// equivalence + no per-tile key parsing, and keyboard/SR reachability of
// editor controls that were mouse-only or unnamed.
import { makeCtx } from './stubs.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { SpriteComponent } from '../componentes/SpriteComponent.js';
import TilemapComponent from '../componentes/TilemapComponent.js';
import Entidade from '../entidades/Entidade.js';

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(join(here, '..', rel), 'utf8');

test('SpriteComponent warns once (not per frame) when no AssetManager is available', () => {
    const origWarn = console.warn;
    let warns = 0;
    console.warn = () => { warns++; };
    try {
        delete globalThis.window.editor;
        const e = new Entidade('s1', 'Hero', 0, 0);
        const s = new SpriteComponent();
        s.assetId = 'sprite_1';
        e.adicionarComponente(s);
        for (let i = 0; i < 240; i++) s.atualizar(e, 1 / 60);
        assert.equal(warns, 1, `expected exactly 1 warning in 240 updates, got ${warns}`);
    } finally {
        console.warn = origWarn;
    }
});

test('SpriteComponent warns once (not per frame) when assetId is not found', () => {
    const origWarn = console.warn;
    let warns = 0;
    console.warn = () => { warns++; };
    try {
        globalThis.window.editor = { assetManager: { obterAsset: () => null } };
        const e = new Entidade('s2', 'Hero', 0, 0);
        const s = new SpriteComponent();
        s.assetId = 'missing_id';
        e.adicionarComponente(s);
        warns = 0; // discount the assetId-setter sync attempt
        for (let i = 0; i < 240; i++) s.atualizar(e, 1 / 60);
        assert.equal(warns, 0, `expected no repeat warnings after the first, got ${warns} in 240 updates`);
    } finally {
        console.warn = origWarn;
        delete globalThis.window.editor;
    }
});

test('SpriteComponent found-asset sync path stays silent (control)', () => {
    const origWarn = console.warn;
    let warns = 0;
    console.warn = () => { warns++; };
    try {
        globalThis.window.editor = {
            assetManager: {
                obterAsset: () => ({ source: 'data:,x', larguraFrame: 16, alturaFrame: 16, animacoes: {} }),
            },
        };
        const e = new Entidade('s3', 'Hero', 0, 0);
        const s = new SpriteComponent();
        s.assetId = 'ok_id';
        e.adicionarComponente(s);
        for (let i = 0; i < 60; i++) s.atualizar(e, 1 / 60);
        assert.equal(warns, 0);
    } finally {
        console.warn = origWarn;
        delete globalThis.window.editor;
    }
});

test('TilemapComponent.desenhar draws visible tiles and culls the rest (behavior pin)', () => {
    const t = new TilemapComponent();
    t.entidade = { x: 0, y: 0 };
    t.setTile(0, 0, { assetId: 'good' });
    t.setTile(1, 0, { assetId: 'missing' });
    t.setTile(50, 50, { assetId: 'good' }); // off-screen: must be culled
    const ctx = makeCtx();
    const camera = { x: 0, y: 0, zoom: 1, width: 800, height: 600 };
    const img = { width: 32, height: 32 };
    const am = { obterAsset: (id) => (id === 'good' ? { imagem: img } : undefined) };
    t.desenhar(ctx, camera, am, false);
    assert.deepEqual(ctx.calls, [
        ['drawImage', img, 0, 0, 32, 32],
        ['fillRect', 32, 0, 32, 32], // placeholder for missing asset
    ]);
});

test('TilemapComponent.desenhar does not re-parse keys / allocate entries per tile per frame', () => {
    const src = read('componentes/TilemapComponent.js');
    const desenhar = src.slice(src.indexOf('desenhar(ctx'), src.indexOf('renderizar(renderizador)'));
    assert.ok(desenhar.length > 0, 'desenhar method found');
    assert.ok(!desenhar.includes("key.split(',')"), 'per-tile split/map key parsing removed');
    assert.ok(!desenhar.includes('Object.entries(this.tiles)'), 'per-frame Object.entries allocation removed');
});

test('Create dropdown opens on keyboard focus (focus-within), not only on hover', () => {
    const css = read('css/editor.css');
    assert.match(css, /#btn-criar:focus-within\s+\.dropdown-criar/);
    const ep = read('editor/EditorPrincipal.js');
    assert.match(ep, /btnCriar\?\.addEventListener\('keydown'/);
});

test('Sprite editor upload area is keyboard-operable', () => {
    const html = read('index.html');
    const tag = html.match(/<div id="upload-area"[^>]*>/s);
    assert.ok(tag, 'upload-area exists');
    assert.match(tag[0], /tabindex="0"/);
    assert.match(tag[0], /role="button"/);
    const js = read('editor/EditorSpriteSheet.js');
    assert.match(js, /uploadArea\.addEventListener\('keydown'/);
});

test('Hierarchy tree items and folder actions are keyboard-operable', () => {
    const ep = read('editor/EditorPrincipal.js');
    assert.match(ep, /item\.tabIndex = 0/);
    assert.match(ep, /leftSide\.tabIndex = 0/);
    assert.match(ep, /btnAddSub\.tabIndex = 0/);
    assert.match(ep, /btnDel\.tabIndex = 0/);
});

test('Icon-only buttons in index.html have an accessible name', () => {
    const html = read('index.html');
    const offenders = [];
    for (const m of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
        const attrs = m[1];
        const inner = m[2];
        const text = inner.replace(/<[^>]+>/g, '').trim();
        if (/[A-Za-z0-9]/.test(text)) continue; // has a text name
        if (/<img[^>]+alt="[^"]+"/.test(inner)) continue; // named by image alt
        if (!/aria-label="[^"]+"/.test(attrs)) {
            const id = attrs.match(/id="([^"]+)"/)?.[1] || '(no id)';
            offenders.push(`${id} (text=${JSON.stringify(text)})`);
        }
    }
    assert.deepEqual(offenders, []);
});

test('Static form labels in index.html are associated with their inputs', () => {
    const html = read('index.html');
    const ids = [
        'conf-grid-size', 'sprite-frame-width', 'sprite-frame-height', 'inp-anim-speed',
        'inp-anim-frame-w', 'inp-anim-frame-h', 'inp-anim-offset-x', 'inp-anim-offset-y',
        'inp-anim-draw-w', 'inp-anim-draw-h',
    ];
    for (const id of ids) {
        assert.ok(html.includes(`for="${id}"`), `label missing for=${id}`);
    }
});

test('Dynamic editor template icon-only buttons have accessible names; span.delete controls are focusable', () => {
    const ep = read('editor/EditorPrincipal.js');
    const ea = read('editor/EditorAnimation.js');
    // Every <button> whose whole label is ✖/✕ must carry aria-label.
    for (const [name, src] of [['EditorPrincipal', ep], ['EditorAnimation', ea],
        ['EditorAudio', read('editor/EditorAudio.js')], ['EditorLighting', read('editor/EditorLighting.js')]]) {
        for (const m of src.matchAll(/<button\b([^>]*)>\s*[✖✕]\s*<\/button>/g)) {
            assert.match(m[1], /aria-label="/, `${name}: icon-only button without aria-label: ${m[0].slice(0, 80)}`);
        }
    }
    // Click-only span controls (remove-component, animation delete) focusable + Enter/Space.
    assert.match(ep, /class="btn-remove-component"[^>]*tabindex="0"/);
    assert.match(ea, /delSpan\.tabIndex = 0/);
});

test('Game canvas has an accessible name', () => {
    const html = read('index.html');
    const tag = html.match(/<canvas id="game-canvas"[^>]*>/);
    assert.ok(tag, 'game canvas exists');
    assert.match(tag[0], /aria-label="[^"]+"/);
});
