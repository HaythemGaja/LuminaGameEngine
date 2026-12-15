import './stubs.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Camera from '../engine/Camera.js';
import LoopJogo from '../engine/LoopJogo.js';
import Entidade from '../entidades/Entidade.js';

test('Camera.definirZoom at focus keeps the world point under the cursor', () => {
    const cam = new Camera(800, 600);
    cam.x = 100; cam.y = 50; cam.zoom = 1;

    const before = cam.telaParaMundo(200, 150);
    cam.definirZoom(2, { x: 200, y: 150 });
    const after = cam.telaParaMundo(200, 150);

    assert.deepEqual(after, before);
    // câmera realmente se moveu (antes o bug mantinha x/y intactos)
    assert.notEqual(cam.x, 100);
});

test('Camera.definirZoom clamps and zoom-at-focus round-trips', () => {
    const cam = new Camera(800, 600);
    cam.definirZoom(99);
    assert.equal(cam.zoom, cam.maxZoom);
    cam.definirZoom(0.001);
    assert.equal(cam.zoom, cam.minZoom);

    cam.x = 10; cam.y = 20; cam.zoom = 1.5;
    const before = cam.telaParaMundo(400, 300);
    cam.aumentarZoom(0.5, { x: 400, y: 300 });
    assert.deepEqual(cam.telaParaMundo(400, 300), before);
});

test('LoopJogo clamps negative deltaTime to 0', () => {
    let got = null;
    const loop = new LoopJogo({ atualizar(dt) { got = dt; }, renderizar() {} });
    loop.rodando = true;
    loop.tempoAnterior = 1000;
    loop.loop(900); // relógio andou para trás
    assert.equal(got, 0);
    loop.parar();
});

test('LoopJogo clamps large deltaTime to 0.1', () => {
    let got = null;
    const loop = new LoopJogo({ atualizar(dt) { got = dt; }, renderizar() {} });
    loop.rodando = true;
    loop.tempoAnterior = 0;
    loop.loop(5000);
    assert.equal(got, 0.1);
    loop.parar();
});

test('Entidade.desserializar preserves largura/altura 0 (container entities)', () => {
    const e = Entidade.desserializar({ id: 'e1', nome: 'Box', x: 5, y: 6, largura: 0, altura: 0 });
    assert.equal(e.largura, 0);
    assert.equal(e.altura, 0);
});

test('Entidade.desserializar defaults missing size to 32 and copies tags', () => {
    const tags = ['player'];
    const e = Entidade.desserializar({ id: 'e2', x: 0, y: 0, tags });
    assert.equal(e.largura, 32);
    assert.equal(e.altura, 32);
    assert.deepEqual(e.tags, ['player']);
    e.tags.push('enemy');
    assert.deepEqual(tags, ['player'], 'tags array must not be aliased');
});

test('Entidade serializar/desserializar round-trip keeps 0 size', () => {
    const e = new Entidade('e3', 'Root', 1, 2);
    e.largura = 0; e.altura = 0;
    const restored = Entidade.desserializar(e.serializar());
    assert.equal(restored.largura, 0);
    assert.equal(restored.altura, 0);
});
