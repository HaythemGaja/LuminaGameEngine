// Second-pass pins: movement/player/generated templates, Runtime, editor
// history/assets, i18n file hygiene, export resync, check_build exit codes.
import { makeCanvas } from './stubs.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import Entidade from '../entidades/Entidade.js';
import Engine from '../engine/Engine.js';
import ScriptComponent from '../componentes/ScriptComponent.js';
import Player from '../player/Player.js';
import ConfiguradorPlayer from '../player/ConfiguradorPlayer.js';
import MovimentacaoPlataforma from '../movimentacao/tipos/MovimentacaoPlataforma.js';
import MovimentacaoDash from '../movimentacao/tipos/MovimentacaoDash.js';
import GeradorScript from '../movimentacao/GeradorScript.js';
import Runtime from '../js/Runtime.js';
import StatsRPG from '../movimentacao/tipos/StatsRPG.js';
import { HistoryManager, CmdChangeProperty, CmdDeleteEntity } from '../editor/HistoryManager.js';
import { AssetManager } from '../editor/AssetManager.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const gerador = new GeradorScript();

function fakeEngine(keysPressed = [], edgeKeys = []) {
    return {
        entidades: [],
        teclaPressionada: (k) => keysPressed.includes(k),
        teclaPrecionadaAgora: (k) => edgeKeys.includes(k),
        teclaLiberadaAgora: () => false,
        simulado: true,
    };
}

function infoBase(parametros = {}) {
    return {
        nome: 'Teste', descricao: 'x',
        parametros: {
            velocidade: 200, velocidadeNormal: 200, velocidadeCorrida: 400,
            velocidadeDash: 800, duracaoDash: 0.2, cooldownDash: 0.2,
            velocidadeHorizontal: 200, forcaPulo: 600, gravidade: 1000,
            alturaChao: 400, teclaPulo: ' ', teclaCorrida: 'Shift', teclaDash: ' ',
            distanciaDeteccaoParede: 2, velocidadeDeslizamento: 100,
            ...parametros,
        },
        estados: ['parado', 'andando'],
    };
}

function scriptEntidade(code, keysPressed = [], edgeKeys = []) {
    const ent = new Entidade('gen1', 'Player', 100, 100);
    ent.engine = fakeEngine(keysPressed, edgeKeys);
    const sc = new ScriptComponent();
    sc.setSource(code);
    ent.adicionarComponente(sc);
    return { ent, sc };
}

// ---------- Generated templates: velocity-only (no double integration) ----------

test('generated Basica moves once per frame (Entidade integrates, template does not)', () => {
    const code = gerador.gerarMovimentacaoBasica(infoBase());
    const { ent } = scriptEntidade(code, ['d']);
    ent.atualizar(0.1);
    // 200 * 0.1 = 20 (antes: template + Entidade = 40)
    assert.equal(Math.round(ent.x), 120);
});

test('generated Plataforma jump moves once (no double-height)', () => {
    const code = gerador.gerarMovimentacaoPlataforma(infoBase());
    const { ent } = scriptEntidade(code, [], [' ']);
    ent.noChao = true;
    const y0 = ent.y;
    ent.atualizar(0.016);
    // pulo: velocidadeY=-600 -> Entidade move -600*0.016 ≈ -9.6 (antes ~2x)
    assert.ok(ent.y < y0 - 5 && ent.y > y0 - 15, `y=${ent.y} (start ${y0})`);
});

test('generated Plataforma emits the gravidade parameter instead of hardcoding 1200', () => {
    const code = gerador.gerarMovimentacaoPlataforma(infoBase({ gravidade: 777 }));
    assert.ok(code.includes('777'));
    const { ent } = scriptEntidade(code);
    assert.equal(ent.gravidade, 777);
});

test('generated Dash travels by velocity only (no WASD drift overshoot)', () => {
    const code = gerador.gerarMovimentacaoDash(infoBase());
    const { ent } = scriptEntidade(code, ['d'], [' ']);
    const x0 = ent.x;
    for (let i = 0; i < 5; i++) ent.atualizar(0.05); // 0.25s > duracaoDash 0.2
    const travelled = ent.x - x0;
    // dash 800*0.2=160 + no máximo ~1 frame de WASD a 200*0.05=10
    assert.ok(travelled >= 150 && travelled <= 180, `travelled=${travelled}`);
});

test('generated patrol clears knockback velocity after hitstun ends', () => {
    const code = gerador.gerarIAInimigoPatrulha(infoBase());
    const ent = new Entidade('ia1', 'Inimigo', 0, 0);
    ent.engine = fakeEngine();
    const Cls = new Function(code + '\n;return ' + code.match(/class\s+(\w+)/)[1])();
    const inst = new Cls(ent);
    inst.receberDano(10, { x: -10 });
    assert.ok(Math.abs(ent.velocidadeX) > 0);
    for (let i = 0; i < 40; i++) inst.atualizar(0.05); // 2s >> hitstun 0.3s
    assert.equal(ent.velocidadeX, 0);
});

test('generated SimuladorMorte has processarInput and kills on the debug key', () => {
    const code = gerador.gerarScriptSimuladorMorte();
    const ent = new Entidade('sim1', 'Player', 0, 0);
    ent.hp = 50;
    const Cls = new Function(code + '\n;return ' + code.match(/class\s+(\w+)/)[1])();
    const inst = new Cls(ent);
    assert.equal(typeof inst.processarInput, 'function');
    inst.processarInput({ teclaPrecionadaAgora: (k) => k === 'k' });
    assert.equal(ent.hp, 0);
});

// ---------- Library movement via Player ----------

test('library MovimentacaoPlataforma actually moves and jumps through Player', () => {
    const player = new Player(0, 368); // base (368+32) = 400 = alturaChao
    const mv = new MovimentacaoPlataforma();
    player.definirMovimentacao(mv);
    player.engine = fakeEngine(['d'], []);
    for (let i = 0; i < 10; i++) player.atualizar(0.016);
    assert.ok(player.x > 0, `x=${player.x}`);

    const yAntes = player.y;
    player.engine = fakeEngine(['d'], [' ']);
    let apex = player.y;
    for (let i = 0; i < 60; i++) {
        player.atualizar(0.016);
        apex = Math.min(apex, player.y);
    }
    assert.ok(apex < yAntes - 10, `apex=${apex} start=${yAntes}`);
});

test('library Dash triggers from standstill (transition order) and keeps facing', () => {
    const ent = new Entidade('dsh1', 'P', 0, 0);
    const mv = new MovimentacaoDash();
    mv.inicializar(ent);
    const left = fakeEngine(['a'], []);
    mv.processarInput(ent, left);
    mv.atualizar(ent, 0.016);
    // parado + direção + dash na mesma frame: dash vence (não só andar)
    mv.processarInput(ent, fakeEngine(['a'], [' ']));
    mv.atualizar(ent, 0.016);
    assert.equal(mv.obterEstadoAtual(), 'dash');
    assert.ok(ent.direcaoDashX < 0, `direcao=${ent.direcaoDashX},${ent.direcaoDashY}`);

    // sem input nenhum: dash usa a última direção (esquerda), não baixo
    const ent2 = new Entidade('dsh2', 'P', 0, 0);
    const mv2 = new MovimentacaoDash();
    mv2.inicializar(ent2);
    mv2.processarInput(ent2, fakeEngine(['a'], []));
    mv2.processarInput(ent2, fakeEngine([], [' ']));
    mv2.atualizar(ent2, 0.016);
    assert.equal(mv2.obterEstadoAtual(), 'dash');
    assert.ok(ent2.direcaoDashX < 0 && Math.abs(ent2.direcaoDashY) < 0.01);
});

test('ConfiguradorPlayer keeps key parameters as strings (no NaN jump key)', () => {
    const player = new Player(0, 0);
    const cfg = new ConfiguradorPlayer(player);
    cfg.tipoAtual = 'plataforma';
    const inputs = {
        velocidadeHorizontal: { value: '200' }, forcaPulo: { value: '500' },
        gravidade: { value: '1000' }, alturaChao: { value: '400' }, teclaPulo: { value: ' ' },
    };
    const origDoc = globalThis.document;
    globalThis.document = { ...origDoc, getElementById: (id) => inputs[id.replace('param-', '')] || { innerHTML: '' } };
    try {
        cfg.aplicarConfiguracao();
    } finally {
        globalThis.document = origDoc;
    }
    assert.equal(player.movimentacao.obterParametro('teclaPulo'), ' ');
    assert.equal(player.movimentacao.obterParametro('forcaPulo'), 500);
});

// ---------- StatsRPG (library script file) ----------

function mkStats() {
    const ent = new Entidade('s1', 'Hero', 0, 0);
    const s = new StatsRPG(ent);
    s.mostrarLogs = false;
    s.iniciar();
    return { s, ent };
}

test('StatsRPG guards reject NaN/negative amounts; XP threshold 0 cannot hang', () => {
    const { s, ent } = mkStats();
    const hpMax = ent.hpMax;
    s.receberDano(NaN);
    assert.equal(ent.hp, hpMax);
    ent.hp = 90;
    s.receberDano(-50);
    assert.equal(ent.hp, 90);
    s.curar(-200);
    assert.equal(ent.hp, 90);
    assert.equal(s.gastarMana(-10), false);
    assert.ok(ent.mana <= ent.manaMax);
    s.ganharXP(-50);
    assert.equal(ent.xp, 0);

    s.desserializar({ xpParaProximoLevel: 0 });
    ent.xpProximo = 0; // estado corrompido que o desserializar pode produzir
    const nivel = ent.level;
    s.ganharXP(1000); // travaria em loop infinito antes da guarda
    assert.equal(ent.level, nivel);
});

// ---------- Standalone runner script files (no module export: eval class) ----------

function loadClass(file, className) {
    const src = readFileSync(join(root, file), 'utf8');
    return new Function(src + '\n;return ' + className)();
}

test('InfiniteRunnerController: Space key matches the real spacebar; null engine safe', () => {
    const Cls = loadClass('movimentacao/InfiniteRunnerController.js', 'InfiniteRunnerController');
    const ent = new Entidade('ir1', 'Runner', 0, 0);
    ent.engine = { entidades: [], teclaPressionada: (k) => k === ' ' };
    const inst = new Cls(ent);
    let minY = ent.y;
    for (let i = 0; i < 3; i++) { inst.atualizar(0.016); minY = Math.min(minY, ent.y); }
    assert.ok(minY < 0, `minY=${minY} (pulo deveria subir; Space -> ' ')`);

    const ent2 = new Entidade('ir2', 'Runner', 0, 0);
    ent2.engine = null;
    const inst2 = new Cls(ent2);
    assert.doesNotThrow(() => inst2.atualizar(0.016));
});

test('ProceduralTerrainGenerator: unique chunk ids, pool leaves the engine, zero chunkSize safe', () => {
    const Cls = loadClass('movimentacao/ProceduralTerrainGenerator.js', 'ProceduralTerrainGenerator');
    const gen = {
        entidades: [],
        adicionarEntidade(e) { e.engine = this; this.entidades.push(e); },
        removerEntidade(e) { const i = this.entidades.indexOf(e); if (i > -1) this.entidades.splice(i, 1); },
    };
    const ent = new Entidade('pg1', 'Gen', 0, 0);
    ent.engine = gen;
    gen.entidades.push(ent);
    const inst = new Cls(ent);

    const c1 = inst.criarNovoChao();
    const c2 = inst.criarNovoChao();
    assert.notEqual(c1.id, c2.id);
    assert.equal(c1.nome, 'Chao');

    inst.chunksAtivos = [c1];
    gen.adicionarEntidade(c1);
    const player = new Entidade('pgp1', 'Runner', 100000, 0);
    player.tags = ['player'];
    gen.adicionarEntidade(player);
    inst.atualizar(0.016);
    assert.equal(gen.entidades.includes(c1), false);

    inst.chunkSize = 0;
    assert.doesNotThrow(() => inst.atualizar(0.016, ent.engine));
});

// ---------- Runtime ----------

test('Runtime applies sceneConfig.backgroundColor to the renderizador', () => {
    const runtime = new Runtime();
    runtime.loadProjectData({ entidades: [], sceneConfig: { backgroundColor: '#123456' } });
    assert.equal(runtime.engine.renderizador.corFundo, '#123456');
});

test('Runtime keeps two scripts of the same class and runs their iniciar()', () => {
    const runtime = new Runtime();
    globalThis.__segundoIniciou = 0;
    const src = `class FooScript { constructor(e){ this.entidade = e; } iniciar(){ globalThis.__segundoIniciou++; } }`;
    runtime.loadProjectData({
        entidades: [{
            id: 'rt1', nome: 'E', x: 0, y: 0,
            componentes: [
                { tipo: 'ScriptComponent', scriptName: 'FooScript', source: src },
                { tipo: 'ScriptComponent', scriptName: 'FooScript', source: src },
                { tipo: 'SoundComponent', assetId: 'som1' },
            ],
        }],
    });
    const ent = runtime.engine.entidades[0];
    assert.equal(ent.componentes.size, 3);
    assert.ok(ent.obterComponente('SoundComponent'));
    assert.equal(globalThis.__segundoIniciou, 2);
});

// ---------- History ----------

function fakeEditorForHistory(engine, entidades) {
    return {
        engine, entidades, entidadeSelecionada: null,
        log() {}, selecionarEntidade(e) { this.entidadeSelecionada = e; },
        atualizarHierarquia() {}, atualizarPainelPropriedades() {},
    };
}

test('CmdChangeProperty works in object form (entity, component, script instance)', () => {
    const engine = new Engine(makeCanvas());
    const ent = new Entidade('hc1', 'Original', 0, 0);
    const comp = { tipo: 'FakeComp', velocidade: 10 };
    ent.adicionarComponente(comp);
    const instance = { entidade: ent, hpBonus: 5 };
    const editor = fakeEditorForHistory(engine, [ent]);

    const c1 = new CmdChangeProperty(ent, 'nome', 'Original', 'Novo');
    c1.undo(editor); assert.equal(ent.nome, 'Original');
    c1.execute(editor); assert.equal(ent.nome, 'Novo');

    const c2 = new CmdChangeProperty(comp, 'velocidade', 10, 99);
    c2.execute(editor); assert.equal(comp.velocidade, 99);
    c2.undo(editor); assert.equal(comp.velocidade, 10);

    const c3 = new CmdChangeProperty(instance, 'hpBonus', 5, 50);
    c3.execute(editor); assert.equal(instance.hpBonus, 50);
    c3.undo(editor); assert.equal(instance.hpBonus, 5);
});

test('CmdDeleteEntity undo restores the original index; HistoryManager.clear empties stacks', () => {
    const engine = new Engine(makeCanvas());
    const a = new Entidade('hd1', 'A', 0, 0);
    const b = new Entidade('hd2', 'B', 0, 0);
    const c = new Entidade('hd3', 'C', 0, 0);
    const editor = fakeEditorForHistory(engine, [a, b, c]);
    engine.adicionarEntidade(a); engine.adicionarEntidade(b); engine.adicionarEntidade(c);

    const cmd = new CmdDeleteEntity(b);
    cmd.execute(editor);
    assert.deepEqual(editor.entidades.map(e => e.id), ['hd1', 'hd3']);
    cmd.undo(editor);
    assert.deepEqual(editor.entidades.map(e => e.id), ['hd1', 'hd2', 'hd3']);

    const hm = new HistoryManager(editor);
    hm.execute({ name: 'fake', undo() {}, execute() {} });
    assert.equal(hm.undoStack.length, 1);
    hm.clear();
    assert.equal(hm.undoStack.length, 0);
    assert.equal(hm.redoStack.length, 0);
});

// ---------- AssetManager globals ----------

test('AssetManager sync purges removed assets from window globals; limpar clears folders', () => {
    const am = new AssetManager(null);
    const som = am.criarAudioAsset('beep');
    som.source = 'data:audio/wav;base64,AAA';
    am.syncGlobalAssets();
    assert.equal(window.GameAssets[som.id], 'data:audio/wav;base64,AAA');
    am.removerAsset(som.id);
    assert.equal(window.GameAssets[som.id], undefined);
    assert.equal(window.GameAssetsMeta[som.id], undefined);

    am.criarPasta('Pasta X');
    am.limpar();
    assert.deepEqual(am.folders, []);
});

// ---------- i18n / files / check_build ----------

test('translations have no duplicate keys per language and toolbar.play exists', () => {
    const src = readFileSync(join(root, 'i18n/translations.js'), 'utf8');
    const enStart = src.indexOf("'en': {");
    const ptBlock = src.slice(0, enStart);
    const enBlock = src.slice(enStart);
    for (const [name, block] of [['pt-BR', ptBlock], ['en', enBlock]]) {
        const keys = [...block.matchAll(/^\s*'([^']+)':/gm)].map(m => m[1]);
        assert.equal(new Set(keys).size, keys.length, `${name} has duplicate keys`);
    }
    assert.ok(ptBlock.includes("'toolbar.play': 'Jogar'"));
    assert.ok(enBlock.includes("'toolbar.play': 'Play'"));
});

test('committed export/index.html matches the generated template strings', () => {
    const html = readFileSync(join(root, 'export/index.html'), 'utf8');
    assert.ok(html.includes('<p>Carregando Jogo...</p>'));
    assert.ok(html.includes('Erro ao iniciar jogo.<br>Verifique o console (F12).'));
    assert.equal(existsSync(join(root, 'js/export_template')), false);
});

test('check_build.js exits non-zero when dist is missing', () => {
    let code = 0;
    try {
        execFileSync('node', [join(root, 'check_build.js')], { cwd: '/tmp', stdio: 'pipe' });
    } catch (e) {
        code = e.status;
    }
    assert.equal(code, 1);
});
