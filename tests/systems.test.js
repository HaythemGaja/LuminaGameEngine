import { makeCanvas, fireWindow } from './stubs.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import Entidade from '../entidades/Entidade.js';
import Engine from '../engine/Engine.js';
import { HistoryManager, CmdCreateEntity, CmdDeleteEntity } from '../editor/HistoryManager.js';
import { AssetManager } from '../editor/AssetManager.js';
import Player from '../player/Player.js';
import MovimentacaoBasica from '../movimentacao/tipos/MovimentacaoBasica.js';
import GeradorScript from '../movimentacao/GeradorScript.js';
import i18n from '../i18n/LanguageManager.js';
import translations from '../i18n/translations.js';
import Runtime from '../js/Runtime.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

function fakeEditor(engine, entidades) {
    return {
        engine, entidades,
        log() {}, selecionarEntidade() {}, atualizarHierarquia() {}, atualizarPainelPropriedades() {},
    };
}

test('CmdCreateEntity.undo removes entity from engine too (not just editor list)', () => {
    const engine = new Engine(makeCanvas());
    const ent = new Entidade('h1', 'Thing', 0, 0);
    const editor = fakeEditor(engine, [ent]);
    engine.adicionarEntidade(ent);
    assert.ok(engine.entidades.includes(ent));

    new CmdCreateEntity(ent).undo(editor);
    assert.equal(editor.entidades.includes(ent), false);
    assert.equal(engine.entidades.includes(ent), false);
});

test('CmdDeleteEntity redo (execute) removes entity from engine too', () => {
    const engine = new Engine(makeCanvas());
    const ent = new Entidade('h2', 'Thing2', 0, 0);
    const editor = fakeEditor(engine, [ent]);
    engine.adicionarEntidade(ent);

    const cmd = new CmdDeleteEntity(ent);
    cmd.execute(editor);
    assert.equal(editor.entidades.includes(ent), false);
    assert.equal(engine.entidades.includes(ent), false);

    // e undo restaura nos dois
    cmd.undo(editor);
    assert.ok(editor.entidades.includes(ent));
    assert.ok(engine.entidades.includes(ent));
});

test('HistoryManager undo/redo create round-trip', () => {
    const engine = new Engine(makeCanvas());
    const ent = new Entidade('h3', 'Thing3', 0, 0);
    const editor = fakeEditor(engine, []);
    const history = new HistoryManager(editor);
    const cmd = new CmdCreateEntity(ent);
    editor.entidades.push(ent);
    engine.adicionarEntidade(ent);
    history.execute(cmd);

    history.undo();
    assert.equal(engine.entidades.includes(ent), false);
    history.redo();
    assert.ok(engine.entidades.includes(ent));
    assert.ok(editor.entidades.includes(ent));
});

test('Engine clears stuck keys on window blur', () => {
    const engine = new Engine(makeCanvas());
    engine.input.teclas = { d: true, ' ': true };
    engine.input.teclasPrecionadas = { d: true };
    fireWindow('blur');
    assert.deepEqual(engine.input.teclas, {});
    assert.deepEqual(engine.input.teclasPrecionadas, {});
});

test('AssetManager works with null editor (export player constructs it that way)', () => {
    const am = new AssetManager(null);
    const a = am.criarSpriteAsset('hero');
    assert.ok(a.id);
    assert.equal(am.criarPasta('fx').nome, 'fx');
    assert.equal(am.removerAsset(a.id), true);
});

test('AssetManager ids are unique even within the same millisecond', () => {
    const am = new AssetManager({ log() {} });
    const realNow = Date.now;
    Date.now = () => 1700000000000;
    try {
        const ids = new Set();
        for (let i = 0; i < 100; i++) ids.add(am.criarSpriteAsset('s' + i).id);
        for (let i = 0; i < 20; i++) ids.add(am.criarAudioAsset('a' + i).id);
        for (let i = 0; i < 20; i++) ids.add(am.criarPasta('f' + i).id);
        assert.equal(ids.size, 140);
    } finally {
        Date.now = realNow;
    }
});

test('Player + MovimentacaoBasica: processarInput receives engine interface', () => {
    const p = new Player(0, 0);
    p.definirMovimentacao(new MovimentacaoBasica());
    p.engine = {
        input: { teclas: { d: true } },
        teclaPressionada(k) { return !!this.input.teclas[k]; },
        teclaPrecionadaAgora() { return false; },
    };
    p.atualizar(0.1); // frame 1: processarInput -> velocidade, transição de estado
    assert.ok(p.velocidadeX > 0);
    p.atualizar(0.1); // frame 2: estado 'andando' aplica o movimento
    assert.ok(p.x > 0);
});

test('GeradorScript: every template produces parseable JavaScript', () => {
    const g = new GeradorScript();
    const info = { nome: 'x', descricao: 'desc', estados: ['parado', 'andando'], parametros: {} };
    const names = Object.keys(g.templates);
    assert.ok(names.length >= 15);
    for (const name of names) {
        const out = g.templates[name](info);
        assert.equal(typeof out, 'string', `${name} should return a string`);
        assert.doesNotThrow(() => new Function(out), `${name} output should parse: ${out.slice(0, 120)}`);
    }
});

test('GeradorScript AreaMensagem parseMensagem converts color tags', () => {
    const g = new GeradorScript();
    const out = g.templates['Área de Mensagem']({});
    const Factory = new Function(out + '\nreturn AreaMensagemScript;');
    const inst = new (Factory())({ engine: null });
    const html = inst.parseMensagem('Use <yellow>A</yellow> <red>B</red> <orange>C</orange>');
    assert.ok(html.includes('color: #ffff55'));
    assert.ok(html.includes('>A<'));
    assert.ok(html.includes('color: #ff5555'));
    assert.ok(html.includes('color: orange'));
});

test('GeradorScript gerar() dispatch produces parseable code', () => {
    const g = new GeradorScript();
    const fakeMov = { obterInfo: () => ({ nome: 'Movimentação Básica', descricao: 'd', parametros: { velocidade: 200 }, estados: ['parado'] }) };
    const out = g.gerar(fakeMov);
    assert.doesNotThrow(() => new Function(out));
});

test('i18n default language is the declared defaultLanguage when no preference saved', () => {
    // stubs.js starts with an empty localStorage
    assert.equal(i18n.getCurrentLanguage(), 'pt-BR');
    assert.equal(i18n.defaultLanguage, 'pt-BR');
});

test('i18n translations have identical key sets in pt-BR and en', () => {
    const pt = Object.keys(translations['pt-BR']).sort();
    const en = Object.keys(translations['en']).sort();
    assert.deepEqual(en, pt);
});

test('i18n previously-missing keys resolve in both languages', () => {
    assert.equal(i18n.t('ui.typeInventory'), 'Inventário'); // current = pt-BR
    i18n.setLanguage('en');
    try {
        assert.equal(i18n.t('ui.typeInventory'), 'Inventory');
        assert.equal(i18n.t('component.sound'), 'Sound Component');
        assert.equal(i18n.t('collision.solid'), 'Is Solid');
    } finally {
        i18n.setLanguage('pt-BR');
    }
    assert.equal(i18n.t('component.sound'), 'Componente de Som');
    assert.equal(i18n.t('collision.solid'), 'É Sólido');
});

test('Runtime syncs renderizador.camera from engine.camera on render', () => {
    const runtime = new Runtime();
    runtime.engine.camera.x = 123;
    runtime.engine.camera.y = 77;
    runtime.engine.camera.zoom = 2;
    runtime.engine.renderizar();
    const rc = runtime.engine.renderizador.camera;
    assert.equal(rc.x, 123);
    assert.equal(rc.y, 77);
    assert.equal(rc.zoom, 2);
    assert.equal(rc.width, runtime.canvas.width);
});

test('READMEs link the complete documentation at its real path (docs/, not documentation/)', () => {
    for (const name of ['README.md', 'README.pt-BR.md']) {
        const md = readFileSync(join(root, name), 'utf8');
        assert.equal(md.includes('documentation/GAME_ENGINE_COMPLETA.md'), false, name);
        assert.ok(md.includes('docs/GAME_ENGINE_COMPLETA.pt-BR.md'), name);
        assert.ok(existsSync(join(root, 'docs', 'GAME_ENGINE_COMPLETA.pt-BR.md')));
    }
});

test('index.html ends at </html> (no stray trailing markup)', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    assert.ok(html.trimEnd().endsWith('</html>'));
});

test('export/bin copies match their source files', () => {
    const binRoot = join(root, 'export', 'bin');
    const files = [];
    const walk = (dir) => {
        for (const name of readdirSync(dir)) {
            const p = join(dir, name);
            if (statSync(p).isDirectory()) walk(p);
            else if (name.endsWith('.js')) files.push(p);
        }
    };
    walk(binRoot);
    assert.ok(files.length >= 39, `expected many bin files, got ${files.length}`);
    for (const binFile of files) {
        const rel = relative(binRoot, binFile);
        const src = readFileSync(join(root, rel));
        assert.deepEqual(readFileSync(binFile), src, `export/bin/${rel} drifted from source`);
    }
});

test('stray one-off scripts and backup files are gone', () => {
    const gone = [
        'append_hud.js', 'append_hud_fix.js', 'append_hud_docs.cjs',
        'movimentacao/fix.js',
        'editor/EditorPrincipal.js.bak2', 'movimentacao/GeradorScript.js.bak2', 'i18n/translations.js.bak2',
    ];
    for (const rel of gone) {
        assert.equal(existsSync(join(root, rel)), false, `${rel} should not exist`);
    }
});
