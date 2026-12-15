// Pass-3 pins: clean-checkout buildability metadata, README accuracy,
// and file-loading security (project strings into innerHTML; Runtime ?game=).
import './stubs.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import Runtime from '../js/Runtime.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

// ---------- engines must match what Vite 7 actually requires ----------

test('package.json engines.node matches Vite 7 range (^20.19.0 || >=22.12.0)', () => {
    const pkg = JSON.parse(read('package.json'));
    assert.equal(pkg.engines.node, '^20.19.0 || >=22.12.0');
});

// ---------- README accuracy ----------

test('every relative link in both READMEs resolves to a real file', () => {
    for (const name of ['README.md', 'README.pt-BR.md']) {
        const text = read(name);
        const targets = [...text.matchAll(/\]\(([^)\s]+)\)/g), ...text.matchAll(/<img[^>]+src="([^"]+)"/g)]
            .map(m => m[1])
            .filter(u => !/^(https?:|mailto:|#)/.test(u))
            .map(u => u.split('#')[0])
            .filter(Boolean);
        assert.ok(targets.length > 10, `${name}: expected links to check`);
        for (const t of targets) {
            assert.ok(existsSync(join(root, decodeURIComponent(t))), `${name}: dead link ${t}`);
        }
    }
});

test('READMEs no longer point at the nonexistent documentation/ tree', () => {
    for (const name of ['README.md', 'README.pt-BR.md']) {
        const text = read(name);
        assert.equal(text.includes('(documentation/'), false, name);
        assert.equal(text.includes('`/documentation`'), false, name);
    }
});

test('READMEs list SoundComponent as implemented, not as roadmap', () => {
    const en = read('README.md');
    assert.ok(en.includes('- [x] **SoundComponent**'));
    assert.equal(en.includes('- [ ] Sound/music system'), false);
    const pt = read('README.pt-BR.md');
    assert.ok(pt.includes('- [x] **SoundComponent**'));
    assert.equal(pt.includes('- [ ] Sistema de som/música'), false);
});

// ---------- EditorPrincipal: project strings escaped before innerHTML ----------

test('escHtml escapes markup, quotes and leaves plain values readable', () => {
    const src = read('editor/EditorPrincipal.js');
    const m = src.match(/function escHtml\(valor\) \{[\s\S]*?\n\}/);
    assert.ok(m, 'escHtml helper exists');
    const escHtml = new Function(`${m[0]}; return escHtml;`)();
    assert.equal(escHtml('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
    assert.equal(escHtml('a"b\'c&d'), 'a&quot;b&#39;c&amp;d');
    assert.equal(escHtml('plain name'), 'plain name');
    assert.equal(escHtml(undefined), '');
    assert.equal(escHtml(0), '0');
});

test('hierarchy renders entity/folder names through escHtml', () => {
    const src = read('editor/EditorPrincipal.js');
    assert.ok(src.includes('${escHtml(entidade.nome)}'));
    assert.ok(src.includes('${escHtml(pasta.nome)}'));
    assert.equal(src.includes('>${entidade.nome}<'), false);
    assert.equal(src.includes('${pasta.nome}</span>'), false);
});

test('properties panel escapes name/id and asset names in option templates', () => {
    const src = read('editor/EditorPrincipal.js');
    assert.ok(src.includes('value="${escHtml(ent.nome)}"'));
    assert.ok(src.includes('value="${escHtml(ent.id)}"'));
    assert.equal(src.includes('${asset.nome}</option>'), false);
    assert.equal(src.includes('value="${asset.id}"'), false);
    assert.ok(src.includes('${escHtml(asset.nome)}</option>'));
});

test('script editor header and UI element list escape names', () => {
    const src = read('editor/EditorPrincipal.js');
    assert.ok(src.includes('Editando Script: ${escHtml(ent.nome)}'));
    assert.ok(src.includes('${escHtml(displayName)}</span>'));
    assert.equal(src.includes('${displayName}</span>'), false);
});

// ---------- Runtime: ?game= must stay on the same origin ----------

test('Runtime init rejects absolute/protocol-relative ?game= URLs without fetching', async () => {
    const fetched = [];
    const prevFetch = globalThis.fetch;
    const prevLocation = globalThis.location;
    globalThis.fetch = async (u) => { fetched.push(u); return { ok: false, status: 404, json: async () => ({}) }; };
    try {
        for (const bad of ['https://evil.example/x.json', '//evil.example/x.json', 'data:text/json,{}']) {
            fetched.length = 0;
            globalThis.location = { search: `?game=${encodeURIComponent(bad)}` };
            const rt = new Runtime();
            await assert.rejects(rt.init());
            assert.deepEqual(fetched, [], `${bad} must not be fetched`);
        }
        // Positive control: a relative same-origin path still loads via fetch.
        globalThis.location = { search: '?game=demo_game.json' };
        const rt = new Runtime();
        await assert.rejects(rt.init()); // fake fetch answers 404 -> init surfaces the error
        assert.deepEqual(fetched, ['demo_game.json']);
    } finally {
        globalThis.fetch = prevFetch;
        globalThis.location = prevLocation;
    }
});
