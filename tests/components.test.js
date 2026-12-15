import { makeCtx, winListeners, fireWindow } from './stubs.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import CollisionComponent from '../componentes/CollisionComponent.js';
import UIComponent from '../componentes/UIComponent.js';
import CheckpointComponent from '../componentes/CheckpointComponent.js';
import KillZoneComponent from '../componentes/KillZoneComponent.js';
import { ParticleEmitterComponent } from '../componentes/ParticleEmitterComponent.js';
import TilemapComponent from '../componentes/TilemapComponent.js';
import ItemComponent from '../componentes/ItemComponent.js';
import DialogueComponent from '../componentes/DialogueComponent.js';
import InventoryComponent from '../componentes/InventoryComponent.js';
import SoundComponent from '../componentes/SoundComponent.js';
import { SpriteComponent } from '../componentes/SpriteComponent.js';
import Entidade from '../entidades/Entidade.js';

const here = dirname(fileURLToPath(import.meta.url));

test('CollisionComponent.dispararEvento fires ScriptComponent hook exactly once', () => {
    const col = new CollisionComponent();
    let scriptCalls = 0, genericCalls = 0;
    const alvo = {
        componentes: new Map([
            ['s', { tipo: 'ScriptComponent', onTriggerEnter() { scriptCalls++; } }],
            ['c', { tipo: 'CheckpointComponent', onTriggerEnter() { genericCalls++; } }],
        ]),
    };
    // Map.forEach passa (valor, chave) — o dispatcher usa o 1º argumento como comp
    col.dispararEvento(alvo, 'onTriggerEnter', {});
    assert.equal(scriptCalls, 1);
    assert.equal(genericCalls, 1);
});

test('UIComponent world-mode render does not unbalance ctx save/restore', () => {
    const ui = new UIComponent();
    ui.entidade = { x: 10, y: 20, selecionada: false, hp: 50, hpMax: 100, componentes: new Map(), engine: { simulado: true, entidades: [] } };
    ui.elementos = [{ tipo: 'barra', alvo: 'hp', alvoMax: 'hpMax', offsetX: 0, offsetY: 0, largura: 50, altura: 8 }];
    const ctx = makeCtx();
    ui.renderizar({ ctx, camera: { x: 0, y: 0, zoom: 1 }, assetManager: null });
    assert.equal(ctx.saveCount, ctx.restoreCount);
});
test('UIComponent screen-mode render still restores its save', () => {
    const ui = new UIComponent();
    ui.renderMode = 'screen';
    ui.entidade = { x: 0, y: 0, selecionada: false, componentes: new Map(), engine: { simulado: true, entidades: [] } };
    ui.elementos = [{ tipo: 'overlay', cor: 'rgba(0,0,0,0.5)' }];
    let saves = 0, restores = 0;
    const ctx = {
        canvas: { width: 800, height: 600 },
        save() { saves++; }, restore() { restores++; }, setTransform() {},
        fillRect() {},
    };
    ui.renderizar({ ctx, camera: { x: 0, y: 0, zoom: 1 }, assetManager: null });
    assert.equal(saves, 1);
    assert.equal(restores, 1);
});

test('CheckpointComponent draws at world coords (camera already transformed)', () => {
    const cp = new CheckpointComponent({ x: 300, y: 200 });
    const ctx = makeCtx();
    cp.renderizar({ ctx, camera: { x: 100, y: 50, zoom: 1 } });
    const ft = ctx.calls.find(c => c[0] === 'fillText');
    assert.equal(ft[2], 300);
    assert.equal(ft[3], 200);
});

test('KillZoneComponent respawn marker draws at world coords', () => {
    const kz = new KillZoneComponent({ x: 0, y: 500, engine: null });
    kz.resetPosition = { x: 300, y: 200 };
    const ctx = makeCtx();
    kz.renderizar({ ctx, camera: { x: 100, y: 50, zoom: 1 } });
    const arc = ctx.calls.find(c => c[0] === 'arc');
    assert.equal(arc[1], 300);
    assert.equal(arc[2], 200);
});

test('ParticleEmitterComponent draws particles at world coords', () => {
    const p = new ParticleEmitterComponent();
    p.entidade = { x: 100, y: 100, largura: 32, altura: 32 };
    p.particulas = [{ x: 0, y: 0, vx: 0, vy: 0, vida: 1, vidaMax: 1, tamanho: 4 }];
    const ctx = makeCtx();
    p.renderizar({ ctx, camera: { x: 100, y: 50, zoom: 1 } }, 0, 0, 32, 32, 0);
    const arc = ctx.calls.find(c => c[0] === 'arc');
    assert.equal(arc[1], 116); // 100 + 32/2 + 0
    assert.equal(arc[2], 116);
});

test('ParticleEmitterComponent round-trip preserves extended config', () => {
    const p = new ParticleEmitterComponent();
    p.templateId = 'tpl1'; p.variacao = 0.5; p.colidirComChao = true; p.alturaChao = 777;
    p.usarTextura = true; p.texturaUrl = 'x.png'; p.texturaLargura = 24;
    p.respingoQuantidade = 9; p.colidirComObjetos = true;
    const p2 = new ParticleEmitterComponent();
    p2.desserializar(p.serializar());
    assert.equal(p2.templateId, 'tpl1');
    assert.equal(p2.variacao, 0.5);
    assert.equal(p2.colidirComChao, true);
    assert.equal(p2.alturaChao, 777);
    assert.equal(p2.usarTextura, true);
    assert.equal(p2.texturaUrl, 'x.png');
    assert.equal(p2.texturaLargura, 24);
    assert.equal(p2.respingoQuantidade, 9);
    assert.equal(p2.colidirComObjetos, true);
});

test('ParticleEmitterComponent desserializar accepts config-wrapped data', () => {
    const p = new ParticleEmitterComponent();
    p.desserializar({ config: { taxaEmissao: 42 } });
    assert.equal(p.taxaEmissao, 42);
});

test('TilemapComponent desserializar defaults ativo=true and unwraps config', () => {
    const t = new TilemapComponent();
    t.desserializar({ tileSize: 32, tiles: {} });
    assert.equal(t.ativo, true);

    const t2 = new TilemapComponent();
    t2.desserializar({ config: { ativo: false, tileSize: 16, tiles: {} } });
    assert.equal(t2.ativo, false);
    assert.equal(t2.tileSize, 16);
});

test('TilemapComponent round-trip', () => {
    const t = new TilemapComponent();
    t.tileSize = 48; t.scale = 2; t.tiles = { '1,2': { assetId: 'a', solid: true } };
    const t2 = new TilemapComponent();
    t2.desserializar(t.serializar());
    assert.equal(t2.tileSize, 48);
    assert.equal(t2.scale, 2);
    assert.deepEqual(t2.tiles, t.tiles);
    assert.equal(t2.ativo, true);
});

test('ItemComponent round-trip preserves mensagemColeta and float params', () => {
    const it = new ItemComponent();
    it.itemId = 'gem'; it.mensagemColeta = 'HELLO'; it.velocidadeFlutuar = 7; it.amplitudeFlutuar = 9;
    const it2 = new ItemComponent();
    it2.desserializar(it.serializar());
    assert.equal(it2.mensagemColeta, 'HELLO');
    assert.equal(it2.velocidadeFlutuar, 7);
    assert.equal(it2.amplitudeFlutuar, 9);
    assert.equal(it2.itemId, 'gem');
});

test('ItemComponent.coletar removes entity through engine.removerEntidade', () => {
    const itemEnt = new Entidade('i1', 'Coin', 0, 0);
    const it = new ItemComponent();
    itemEnt.adicionarComponente('ItemComponent', it);
    const player = new Entidade('p1', 'Player', 0, 0);
    player.adicionarComponente('InventoryComponent', new InventoryComponent());
    const engine = {
        entidades: [itemEnt, player],
        removerEntidade(e) {
            const i = this.entidades.indexOf(e);
            if (i > -1) this.entidades.splice(i, 1);
            e.engine = null;
        },
    };
    itemEnt.engine = engine; player.engine = engine; it.entidade = itemEnt;
    it.coletar(player);
    assert.equal(engine.entidades.includes(itemEnt), false);
    assert.equal(itemEnt.engine, null);
    assert.equal(player.obterComponente('InventoryComponent').hasItem('moeda'), true);
});

test('DialogueComponent.adicionarDialogo accepts documented object form', () => {
    const d = new DialogueComponent();
    d.adicionarDialogo({ texto: 'Bem-vindo!', nomePersonagem: 'Guardião', avatar: 'guard.png' });
    const dg = d.dialogos[0];
    assert.equal(dg.text, 'Bem-vindo!');
    assert.equal(dg.speaker, 'Guardião');
    assert.equal(dg.portrait, 'guard.png');
});

test('DialogueComponent.adicionarDialogo keeps legacy (speaker, text) form', () => {
    const d = new DialogueComponent();
    d.adicionarDialogo('NPC', 'Olá');
    assert.equal(d.dialogos[0].speaker, 'NPC');
    assert.equal(d.dialogos[0].text, 'Olá');
    // forma vazia usada pelo editor
    d.adicionarDialogo();
    assert.equal(d.dialogos[1].speaker, 'System');
});

test('DialogueComponent.destruir removes global listeners', () => {
    const d = new DialogueComponent();
    d.dialogos = [{ speaker: 'A', text: 'oi' }];
    d.iniciar();
    assert.equal(d.ativo, true);
    const before = (winListeners.get('keydown') || []).length;
    assert.ok(before >= 1);
    d.destruir();
    assert.equal(d.ativo, false);
    assert.equal((winListeners.get('keydown') || []).length, before - 1);
    // sem erro ao disparar depois da destruição
    fireWindow('keydown', { type: 'keydown', key: ' ', preventDefault() {} });
});

test('InventoryComponent rejects negative/NaN quantities', () => {
    const inv = new InventoryComponent();
    assert.equal(inv.addItem('potion', 2), true);
    assert.equal(inv.addItem('potion', -5), false);
    assert.equal(inv.addItem('potion', NaN), false);
    assert.equal(inv.items[0].qtd, 2);
    assert.equal(inv.removeItem('potion', -1), false);
    assert.equal(inv.removeItem('potion', NaN), false);
    assert.equal(inv.items[0].qtd, 2);
    assert.equal(inv.removeItem('potion', 1), true);
    assert.equal(inv.items[0].qtd, 1);
});

test('SoundComponent.destruir stops playback (Entidade lifecycle calls destruir)', () => {
    const s = new SoundComponent();
    let stopped = false;
    globalThis.window.AudioManager = { stopMusic() { stopped = true; } };
    s.isMusic = true; s.playing = true;
    s.destruir();
    assert.equal(stopped, true);
    assert.equal(s.playing, false);
    delete globalThis.window.AudioManager;
});

test('SpriteComponent has exactly one assetId accessor pair', () => {
    const src = readFileSync(join(here, '..', 'componentes', 'SpriteComponent.js'), 'utf8');
    assert.equal((src.match(/get assetId\(\)/g) || []).length, 1);
    assert.equal((src.match(/set assetId\(/g) || []).length, 1);
});

test('config-wrapped desserializar works across components (UI/Inventory/Parallax/Sound/Light/Dialogue)', async () => {
    const { default: ParallaxComponent } = await import('../componentes/ParallaxComponent.js');
    const { default: LightComponent } = await import('../componentes/LightComponent.js');

    const inv = new InventoryComponent();
    inv.desserializar({ config: { slots: 9, items: [{ id: 'x', qtd: 1 }] } });
    assert.equal(inv.slots, 9);
    assert.equal(inv.items.length, 1);

    const par = new ParallaxComponent();
    par.desserializar({ config: { layers: [{ assetId: 'bg', speedX: 0.2 }] } });
    assert.equal(par.layers.length, 1);
    assert.equal(par.layers[0].repeatX, true); // default preenchido

    const snd = new SoundComponent();
    snd.desserializar({ config: { assetId: 'hit', volume: 0.5, loop: true } });
    assert.equal(snd.assetId, 'hit');
    assert.equal(snd.volume, 0.5);
    assert.equal(snd.loop, true);

    const light = new LightComponent();
    light.desserializar({ config: { tipoLuz: 'spotlight', raio: 321, intensidade: 0 } });
    assert.equal(light.tipoLuz, 'spotlight');
    assert.equal(light.raio, 321);
    assert.equal(light.intensidade, 0);

    const ui = new UIComponent();
    ui.desserializar({ config: { renderMode: 'screen', inventoryCols: 7, elementos: [{ tipo: 'barra' }] } });
    assert.equal(ui.renderMode, 'screen');
    assert.equal(ui.inventoryCols, 7);
    assert.equal(ui.elementos.length, 1);

    const dlg = new DialogueComponent();
    dlg.desserializar({ config: { dialogos: [{ speaker: 'A', text: 'oi' }], corFundo: '#111111' } });
    assert.equal(dlg.dialogos.length, 1);
    assert.equal(dlg.corFundo, '#111111');
});

test('SpriteComponent assetId setter/getter still work', () => {
    const s = new SpriteComponent();
    s.assetId = 'hero';
    assert.equal(s.assetId, 'hero');
});
