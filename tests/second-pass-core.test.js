// Second-pass pins: core engine/entities/state/lighting/audio + components.
// Import stubs FIRST (see stubs.js).
import { makeCanvas, makeCtx } from './stubs.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Entidade from '../entidades/Entidade.js';
import { EntidadeFactory } from '../entidades/EntidadeFactory.js';
import Engine from '../engine/Engine.js';
import Camera from '../engine/Camera.js';
import LoopJogo from '../engine/LoopJogo.js';
import MaquinaEstado from '../estados/MaquinaEstado.js';
import Estado from '../estados/Estado.js';
import LightingSystem from '../sistemas/LightingSystem.js';
import '../engine/AudioManager.js'; // side effect: window.AudioManager singleton
import CollisionComponent from '../componentes/CollisionComponent.js';
import KillZoneComponent from '../componentes/KillZoneComponent.js';
import CheckpointComponent from '../componentes/CheckpointComponent.js';
import ScriptComponent from '../componentes/ScriptComponent.js';
import DialogueComponent from '../componentes/DialogueComponent.js';
import InventoryComponent from '../componentes/InventoryComponent.js';
import ItemComponent from '../componentes/ItemComponent.js';
import TilemapComponent from '../componentes/TilemapComponent.js';
import ParallaxComponent from '../componentes/ParallaxComponent.js';
import UIComponent from '../componentes/UIComponent.js';
import { SpriteComponent } from '../componentes/SpriteComponent.js';
import LightComponent from '../componentes/LightComponent.js';
import SoundComponent from '../componentes/SoundComponent.js';
import CameraFollowComponent from '../componentes/CameraFollowComponent.js';
import { ParticleEmitterComponent } from '../componentes/ParticleEmitterComponent.js';

// ---------- Engine ----------

test('removerEntidade runs component destruir/onDestroy but keeps the Map (undo-safe)', () => {
    const engine = new Engine(makeCanvas());
    const ent = new Entidade('r1', 'Thing', 0, 0);
    let destroyed = 0;
    ent.adicionarComponente({ tipo: 'FakeComp', destruir() { destroyed++; } });
    let legacyDestroyed = 0;
    ent.adicionarComponente('LegacyComp', { tipo: 'LegacyComp', onDestroy() { legacyDestroyed++; } });
    engine.adicionarEntidade(ent);
    engine.removerEntidade(ent);
    assert.equal(destroyed, 1);
    assert.equal(legacyDestroyed, 1);
    // Map intacto: CmdDeleteEntity.undo re-adiciona o mesmo objeto
    assert.equal(ent.componentes.size, 2);
    assert.equal(engine.entidades.includes(ent), false);
});

test('entity removing itself during update does not skip the next entity', () => {
    const engine = new Engine(makeCanvas());
    const updated = [];
    const mk = (id, selfRemove) => {
        const e = new Entidade(id, id, 0, 0);
        e.atualizar = () => { updated.push(id); if (selfRemove) engine.removerEntidade(e); };
        return e;
    };
    engine.adicionarEntidade(mk('A', true));
    engine.adicionarEntidade(mk('B', false));
    engine.adicionarEntidade(mk('C', false));
    engine.atualizar(0.016);
    assert.deepEqual(updated, ['A', 'B', 'C']);
});

test('edge keys do not survive while simulation is off (no stale jump on Play)', () => {
    const engine = new Engine(makeCanvas());
    engine.simulado = false;
    engine.input.teclasPrecionadas = { ' ': true };
    engine.input.teclasLiberadas = { w: true };
    engine.atualizar(0.016);
    assert.deepEqual(engine.input.teclasPrecionadas, {});
    assert.deepEqual(engine.input.teclasLiberadas, {});
});

test('throwing component render does not unbalance save/restore or kill Engine.renderizar', () => {
    const canvas = makeCanvas();
    const engine = new Engine(canvas);
    const ent = new Entidade('boom1', 'Boom', 10, 10);
    ent.adicionarComponente({
        tipo: 'Thrower',
        renderizar() { throw new Error('draw fail'); },
    });
    engine.adicionarEntidade(ent);
    assert.doesNotThrow(() => engine.renderizar());
    const ctx = engine.renderizador.ctx;
    assert.equal(ctx.saveCount, ctx.restoreCount);
});

// ---------- Entidade ----------

test('NaN velocidadeX recovers x (guard covers both axes, not just y)', () => {
    const ent = new Entidade('nan1', 'Nan', 100, 100);
    ent.velocidadeX = NaN;
    ent.atualizar(0.016);
    ent.atualizar(0.016);
    assert.equal(Number.isFinite(ent.x), true);
    assert.equal(ent.x, 100); // reset to startX
});

test('serializar returns a copy of tags, not the live array', () => {
    const ent = new Entidade('t1', 'T', 0, 0);
    ent.tags = ['a'];
    const ser = ent.serializar();
    ser.tags.push('b');
    assert.deepEqual(ent.tags, ['a']);
});

test('removerComponente falls back to onDestroy for legacy components', () => {
    const ent = new Entidade('oc1', 'T', 0, 0);
    let called = 0;
    ent.adicionarComponente('Legacy', { tipo: 'Legacy', onDestroy() { called++; } });
    ent.removerComponente('Legacy');
    assert.equal(called, 1);
    assert.equal(ent.componentes.has('Legacy'), false);
});

// ---------- Camera / LoopJogo ----------

test('Camera.definirZoom(NaN) and mover(NaN) are ignored', () => {
    const cam = new Camera(800, 600);
    cam.definirZoom(NaN);
    assert.equal(cam.zoom, 1);
    const x = cam.x;
    cam.mover(NaN, 10);
    assert.equal(cam.x, x);
    assert.equal(Number.isFinite(cam.telaParaMundo(10, 10).x), true);
});

test('LoopJogo NaN timestamp yields dt=0 and later frames stay finite', () => {
    const dts = [];
    const loop = new LoopJogo({ atualizar: (dt) => dts.push(dt), renderizar() {} });
    loop.rodando = true; // pula iniciar() (que chamaria o RAF stub)
    loop.loop(NaN);
    loop.loop(1000);
    assert.equal(dts.length, 2);
    assert.equal(dts.every(Number.isFinite), true);
    assert.equal(dts[0], 0);
});

// ---------- Factory / State machine ----------

test('EntidadeFactory does not resurrect NaN coords the constructor sanitized', () => {
    const ent = EntidadeFactory.criar('player', NaN, 5);
    assert.equal(ent.x, 0);
    assert.equal(ent.startX, 0);
    assert.equal(ent.y, 5);
});

test('MaquinaEstado.definirEstadoInicial enters the state when entity already bound', () => {
    let entered = 0;
    const m = new MaquinaEstado();
    const ent = new Entidade('sm1', 'T', 0, 0);
    m.adicionarEstado('idle', new Estado('idle', { aoEntrar: () => entered++ }));
    m.definirEntidade(ent);
    m.definirEstadoInicial('idle');
    assert.equal(entered, 1);
});

// ---------- LightingSystem ----------

test('LightingSystem does not reallocate the light canvas every frame', () => {
    const ctx = makeCtx();
    ctx.canvas = { width: 100, height: 50 };
    const ls = new LightingSystem({ ctx });
    let sets = 0;
    let w = ls.lightCanvas.width;
    Object.defineProperty(ls.lightCanvas, 'width', {
        configurable: true,
        get: () => w,
        set: (v) => { sets++; w = v; },
    });
    ls.renderizar([], { x: 0, y: 0, zoom: 1 });
    ls.renderizar([], { x: 0, y: 0, zoom: 1 });
    assert.equal(sets, 0);
});

test('LightingSystem flicker trough intensity 0 stays dark (no || fallback)', () => {
    const ctx = makeCtx();
    ctx.canvas = { width: 100, height: 50 };
    const ls = new LightingSystem({ ctx });
    const stops = [];
    ls.lightCtx.createRadialGradient = () => ({ addColorStop: (off, c) => stops.push(c) });
    ls.renderizarPointLight(10, 10, { raio: 40, cor: '#ffffff', intensidade: 0.9, _currentIntensity: 0 });
    assert.ok(stops.some(c => c.includes('rgba(255, 255, 255, 0)')), `stops=${stops}`);
});

// ---------- AudioManager ----------

test('AudioManager meta volume 0 silences the asset (no || 1.0)', () => {
    const mgr = window.AudioManager;
    globalThis.AudioBuffer = class AudioBuffer {};
    const gains = [];
    mgr.ctx = {
        state: 'running', currentTime: 0, destination: {},
        createGain() { const g = { gain: { value: -1 }, connect() {} }; gains.push(g); return g; },
        createBufferSource() { return { buffer: null, loop: false, playbackRate: { value: 1 }, connect() {}, start() {} }; },
    };
    mgr.muted = false;
    window.GameAssets = { s1: new AudioBuffer() };
    window.GameAssetsMeta = { s1: { volume: 0 } };
    const handle = mgr.play('s1', 1.0, false);
    assert.ok(handle);
    assert.equal(gains[0].gain.value, 0);
});

test('AudioManager.playMusic while muted still stops the previous track', () => {
    const mgr = window.AudioManager;
    let stopped = false;
    mgr.currentMusic = { stop() { stopped = true; }, pause() { stopped = true; } };
    mgr.muted = true;
    mgr.playMusic('whatever');
    assert.equal(stopped, true);
});

// ---------- CollisionComponent ----------

function collisionPair() {
    const moverEnt = new Entidade('mv1', 'Mover', 0, 0);
    const trigEnt = new Entidade('tg1', 'Trig', 0, 0);
    const colMover = new CollisionComponent();
    moverEnt.adicionarComponente(colMover);
    const colTrig = new CollisionComponent();
    colTrig.isTrigger = true;
    trigEnt.adicionarComponente(colTrig);
    moverEnt.engine = { entidades: [moverEnt, trigEnt] };
    return { moverEnt, trigEnt, colMover, colTrig };
}

test('trigger stay fires on the trigger-side script even when mover has no script', () => {
    const { moverEnt, trigEnt, colMover } = collisionPair();
    let stay = 0;
    trigEnt.adicionarComponente({ tipo: 'MeuComp', onTriggerStay() { stay++; } });
    colMover.verificarTriggers(moverEnt); // enter
    colMover.verificarTriggers(moverEnt); // stay
    assert.equal(stay, 1);
});

test('inactive trigger does not fire onTriggerEnter', () => {
    const { moverEnt, trigEnt, colMover, colTrig } = collisionPair();
    colTrig.ativo = false;
    let enter = 0;
    trigEnt.adicionarComponente({ tipo: 'MeuComp', onTriggerEnter() { enter++; } });
    colMover.verificarTriggers(moverEnt);
    assert.equal(enter, 0);
});

test('solid trigger zone does not physically block or spam onCollisionEnter', () => {
    const { moverEnt, trigEnt, colMover, colTrig } = collisionPair();
    colTrig.solido = true;
    moverEnt.largura = 32; moverEnt.altura = 32;
    trigEnt.largura = 32; trigEnt.altura = 32;
    let collisionEnters = 0;
    moverEnt.adicionarComponente({ tipo: 'MeuComp', onCollisionEnter() { collisionEnters++; } });
    const x0 = moverEnt.x;
    colMover.verificarColisaoEntidades(moverEnt);
    assert.equal(collisionEnters, 0);
    assert.equal(moverEnt.x, x0); // sem resolução física contra trigger
});

test('saved collision size 32 on a 64 entity survives editor load order', () => {
    const ent = new Entidade('cs1', 'E', 0, 0);
    ent.largura = 64; ent.altura = 64;
    const col = new CollisionComponent();
    col.desserializar({ largura: 32, altura: 32 }); // ordem do editor: load -> add
    ent.adicionarComponente(col);
    assert.equal(col.largura, 32);
    assert.equal(col.altura, 32);
});

// ---------- KillZone / Checkpoint ----------

test('KillZone resetPosition is honored for a plain Entidade player (base morrer does not preempt)', () => {
    const kz = new KillZoneComponent();
    kz.resetPosition = { x: 777, y: 888 };
    const player = new Entidade('kp1', 'Player', 10, 20);
    player.tipo = 'player';
    kz.executarMorte(player);
    assert.equal(player.x, 777);
    assert.equal(player.y, 888);
});

test('KillZone still delegates to an instance-assigned morrer (RespawnScript pattern)', () => {
    const kz = new KillZoneComponent();
    kz.resetPosition = { x: 1, y: 1 };
    const player = new Entidade('kp2', 'Player', 10, 20);
    player.tipo = 'player';
    let delegated = 0;
    player.morrer = () => { delegated++; };
    kz.executarMorte(player);
    assert.equal(delegated, 1);
    assert.equal(player.x, 10); // delegate cuidou; fallback não reposicionou
});

test('KillZone ativo=false disables the global line', () => {
    const kzEnt = new Entidade('kz1', 'Zone', 0, 0);
    const player = new Entidade('kp3', 'Hero', 0, 500);
    player.tipo = 'player';
    const removed = [];
    kzEnt.engine = { entidades: [kzEnt, player], removerEntidade: (e) => removed.push(e) };
    const kz = new KillZoneComponent(kzEnt);
    kz.globalLine = true;
    kz.destroyPlayer = true;
    kz.ativo = false;
    kz.atualizar(kzEnt, 0.016);
    assert.deepEqual(removed, []);
});

test('Checkpoint saves for tag-only player', () => {
    const zone = new Entidade('cpz1', 'Zone', 42, 84);
    const cp = new CheckpointComponent(zone);
    const player = new Entidade('cp1', 'Hero', 42, 84);
    player.tags = ['player'];
    cp.onTriggerEnter(player);
    assert.equal(player.checkpoint.x, 42);
    assert.equal(player.checkpoint.y, 84);
});

// ---------- ScriptComponent ----------

test('ScriptComponent.atualizar survives processarInput throwing (no null deref)', () => {
    const sc = new ScriptComponent();
    const ent = new Entidade('sc1', 'E', 0, 0);
    sc.entidade = ent;
    ent.engine = { teclaPressionada: () => false };
    sc.instance = { processarInput() { throw new Error('boom'); }, atualizar() {} };
    assert.doesNotThrow(() => sc.atualizar(ent, 0.016));
});

test('ScriptComponent proxies onTriggerStay, iniciar, and destroy hooks', () => {
    const sc = new ScriptComponent();
    const calls = [];
    sc.instance = {
        onTriggerStay() { calls.push('stay'); },
        iniciar() { calls.push('iniciar'); },
        onDestroy() { calls.push('onDestroy'); },
    };
    sc.onTriggerStay({});
    sc.iniciar();
    sc.destruir();
    assert.deepEqual(calls, ['stay', 'iniciar', 'onDestroy']);
});

test('ScriptComponent.desserializar unwraps {config} like all siblings', () => {
    const sc = new ScriptComponent();
    sc.desserializar({ config: { source: 'class X {}', scriptName: 'X' } });
    assert.equal(sc.source, 'class X {}');
});

// ---------- Item / Inventory / Dialogue ----------

test('Item with destroyOnPickup=false does not farm every frame', () => {
    const itemEnt = new Entidade('it1', 'Moeda', 0, 0);
    const item = new ItemComponent(itemEnt);
    item.itemId = 'coin';
    item.destroyOnPickup = false;
    item.flutuar = false;
    itemEnt.adicionarComponente(item);
    const player = new Entidade('pl1', 'Player', 0, 0);
    const inv = new InventoryComponent();
    player.adicionarComponente(inv);
    itemEnt.engine = { entidades: [itemEnt, player], removerEntidade() {} };
    item.atualizar(itemEnt, 0.016);
    item.atualizar(itemEnt, 0.016);
    item.atualizar(itemEnt, 0.016);
    assert.equal(inv.items.find(i => i.id === 'coin')?.qtd, 1);
});

test('Item does not permanently inflate a 0x0 entity size', () => {
    const itemEnt = new Entidade('it2', 'Container', 0, 0);
    itemEnt.largura = 0; itemEnt.altura = 0;
    const item = new ItemComponent(itemEnt);
    item.flutuar = false;
    itemEnt.adicionarComponente(item);
    itemEnt.engine = { entidades: [itemEnt] };
    item.atualizar(itemEnt, 0.016);
    assert.equal(itemEnt.largura, 0);
    assert.equal(itemEnt.altura, 0);
});

test('Item quantidade from save is clamped to integer >= 1', () => {
    const item = new ItemComponent();
    item.desserializar({ quantidade: -5 });
    assert.equal(item.quantidade, 1);
    item.desserializar({ quantidade: 2.7 });
    assert.equal(item.quantidade, 2);
});

test('Inventory load deep-copies items, persists ativo, rejects fractional qty', () => {
    const inv = new InventoryComponent();
    const saved = { ativo: false, slots: 5, items: [{ id: 'potion', qtd: 1 }] };
    inv.desserializar(saved);
    inv.addItem('potion', 2);
    assert.equal(saved.items[0].qtd, 1); // save do chamador intocado
    assert.equal(inv.ativo, false);
    assert.equal(inv.addItem('gem', 1.5), false);
    const ser = inv.serializar();
    assert.equal(ser.ativo, false);
});

test('Dialogue load deep-copies, clone keeps opacity, wrapText tolerates missing text', () => {
    const d = new DialogueComponent();
    const saved = { dialogos: [{ speaker: 'A', text: 'hi' }], opacidadeFundo: 0.33 };
    d.desserializar(saved);
    d.adicionarDialogo('B', 'x');
    assert.equal(saved.dialogos.length, 1);
    assert.equal(d.clonar().opacidadeFundo, 0.33);
    assert.doesNotThrow(() => d.wrapText(makeCtx(), undefined, 0, 0, 100, 10));
});

// ---------- Tilemap / Parallax / UI / Sprite / Light / Sound / CameraFollow ----------

test('Tilemap desenhar without AssetManager draws placeholder instead of throwing', () => {
    const tm = new TilemapComponent();
    tm.setTile(0, 0, 'asset1');
    const ctx = makeCtx();
    assert.doesNotThrow(() => tm.desenhar(ctx, { x: 0, y: 0, zoom: 1, width: 800, height: 600 }, undefined));
    assert.ok(ctx.calls.some(c => c[0] === 'fillRect'));
});

test('Parallax clone strips live image; minimal layer gets finite defaults', () => {
    const p = new ParallaxComponent(null);
    p.addLayer('assetX');
    p.layers[0].image = { width: 100, height: 50 };
    assert.equal(p.clonar().layers[0].image, null);

    const saved = { layers: [{ assetId: 'a1', speedX: 0.5 }] };
    const p2 = new ParallaxComponent(null);
    p2.desserializar(saved);
    assert.equal(Number.isFinite(p2.layers[0].speedY), true);
    assert.equal(saved.layers[0].speedY, undefined); // chamador não mutado
});

test('UI selecionado flag draws the editor border; placeholders replace all', () => {
    const ui = new UIComponent();
    assert.equal(ui._processarTexto({ textoFixo: '{val}/{val} HP {pct}' }, 5, 10), '5/5 HP 50%');

    const ent = new Entidade('ui1', 'HUD', 0, 0);
    ent.selecionado = true;
    ui.entidade = ent;
    ui.elementos = [{ tipo: 'barra', x: 0, y: 0, largura: 50, altura: 10 }];
    const ctx = makeCtx();
    ui.renderizar({ ctx }, 0, 0, 32, 32, 0);
    assert.ok(ctx.calls.some(c => c[0] === 'strokeRect'));

    const ui2 = new UIComponent();
    ui2.ativo = false;
    ui2.desserializar(ui2.serializar());
    assert.equal(ui2.ativo, false);
});

test('Sprite round-trips framePadrao/source, clears stale assetId, strips _runtimeImage', () => {
    const sp = new SpriteComponent();
    sp.framePadrao = 7;
    sp.definirAnimacao('idle', [1, 2], 10, true);
    sp.animacoes.idle._runtimeImage = { fake: true };
    const ser = sp.serializar();
    assert.equal(ser.framePadrao, 7);
    assert.equal(ser.animacoes.idle._runtimeImage, undefined);

    const sp2 = new SpriteComponent();
    sp2.assetId = 'hero';
    sp2.desserializar({ assetId: '' });
    assert.equal(sp2.assetId, null);

    const sp3 = new SpriteComponent();
    sp3.desserializar({ source: 'data:image/png;base64,AAA' });
    assert.equal(sp3.source, 'data:image/png;base64,AAA');
    assert.ok(sp3.imagem);
});

test('Sprite animation advances multiple frames per update at high speed', () => {
    const sp = new SpriteComponent();
    sp.definirAnimacao('run', [0, 1, 2, 3, 4, 5], 60, true);
    sp.animacaoAtual = 'run';
    sp.carregada = true;
    sp.atualizar(null, 0.05); // 3 frames a 60fps
    assert.equal(sp.indiceFrame, 3);
    sp.animacoes.empty = { frames: [], speed: 10, loop: true };
    sp.animacaoAtual = 'empty';
    assert.doesNotThrow(() => sp.atualizar(null, 0.016));
});

test('LightComponent load keeps valid zeros', () => {
    const l = new LightComponent();
    l.desserializar({ raio: 0, coneAngulo: 0, flickerAmount: 0, flickerSpeed: 0, intensidade: NaN });
    assert.equal(l.raio, 0);
    assert.equal(l.coneAngulo, 0);
    assert.equal(l.flickerAmount, 0);
    assert.equal(l.flickerSpeed, 0);
    assert.equal(l.intensidade, 1.0); // NaN -> default
});

test('SoundComponent stop() does not kill music started by another component', () => {
    let stops = 0;
    window.AudioManager = { play() {}, stopMusic() { stops++; } };
    const a = new SoundComponent();
    a.isMusic = true; a.playing = true;
    const b = new SoundComponent();
    b.isMusic = true; b.playing = false;
    b.stop();
    assert.equal(stops, 0);
    a.stop();
    assert.equal(stops, 1);
});

test('CameraFollowComponent load rejects NaN smoothSpeed', () => {
    const cf = new CameraFollowComponent();
    cf.desserializar({ smoothSpeed: NaN });
    assert.equal(cf.smoothSpeed, 0.1);
});

// ---------- ParticleEmitter ----------

test('ParticleEmitter accumulator does not grow unbounded at the cap', () => {
    const pe = new ParticleEmitterComponent();
    const ent = new Entidade('pe1', 'PE', 0, 0);
    pe.entidade = ent;
    pe.maxParticulas = 1; pe.taxaEmissao = 10; pe.tempoVidaMin = 1000; pe.tempoVidaMax = 1000;
    for (let i = 0; i < 20; i++) pe.atualizar(ent, 0.5);
    pe.particulas.length = 0;
    pe.maxParticulas = 5;
    pe.atualizar(ent, 0.001);
    assert.ok(pe.particulas.length <= 1, `particulas=${pe.particulas.length}`);
    assert.ok(pe.acumulador < 0.2, `acumulador=${pe.acumulador}`);
});

test('ParticleEmitter taxaEmissao 0 emits nothing instead of filling instantly', () => {
    const pe = new ParticleEmitterComponent();
    const ent = new Entidade('pe2', 'PE', 0, 0);
    pe.entidade = ent;
    pe.taxaEmissao = 0;
    pe.atualizar(ent, 0.5);
    assert.equal(pe.particulas.length, 0);
});

test('ParticleEmitter desserializar reloads the texture image', () => {
    const pe = new ParticleEmitterComponent();
    pe.desserializar({ usarTextura: true, texturaUrl: 'data:fake.png' });
    assert.ok(pe.texturaImage);
    assert.equal(pe.texturaImage.src, 'data:fake.png');
});

test('ParticleEmitter reiniciar clears splashes too', () => {
    const pe = new ParticleEmitterComponent();
    pe.respingos = [{ x: 1 }];
    pe.reiniciar();
    assert.deepEqual(pe.respingos, []);
});
