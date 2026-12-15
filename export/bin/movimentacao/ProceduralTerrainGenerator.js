/**
 * ProceduralTerrainGenerator
 * 
 * Gera terreno e obstáculos automaticamente para Infinite Runner
 * Sistema de pooling para performance (reutiliza entidades)
 * 
 * @propriedades {number} chunkSize - Tamanho de cada seção de terreno (padrão: 1000)
 * @propriedades {number} distanciaGeracao - Distância à frente do player para gerar (padrão: 2000)
 * @propriedades {number} distanciaRemocao - Distância atrás do player para remover (padrão: -500)
 * @propriedades {number} alturaChao - Altura Y do chão (padrão: 500)
 * @propriedades {number} espessuraChao - Espessura do chão (padrão: 100)
 * @propriedades {number} minDistanciaObstaculos - Distância mínima entre obstáculos (padrão: 200)
 * @propriedades {number} maxDistanciaObstaculos - Distância máxima entre obstáculos (padrão: 500)
 * @propriedades {number} chanceObstaculo - Chance de spawn (0-100) (padrão: 60)
 */
class ProceduralTerrainGenerator {
    constructor(entidade) {
        this.entidade = entidade;

        // === CONFIGURAÇÃO DO TERRENO ===
        this.chunkSize = 1000;
        this.distanciaGeracao = 2000;
        this.distanciaRemocao = -500;
        this.alturaChao = 500;
        this.espessuraChao = 100;

        // === CONFIGURAÇÃO DOS OBSTÁCULOS ===
        this.minDistanciaObstaculos = 200;
        this.maxDistanciaObstaculos = 500;
        this.chanceObstaculo = 60;  // 60% de chance
        this.larguraObstaculo = 32;
        this.alturaObstaculo = 64;

        // === ESTADO ===
        this.ultimaPosicaoGerada = 0;
        this.proximoObstaculoX = 500;  // Primeiro obstáculo em 500px
        this.chunksAtivos = [];
        this.obstaculosAtivos = [];

        // === POOL DE OBJETOS (Performance) ===
        this.poolChao = [];
        this.poolObstaculos = [];

        console.log('[ProceduralTerrain] Inicializado');
    }

    atualizar(deltaTime) {
        if (!this.entidade.engine) return;

        // Buscar player
        const player = this.entidade.engine.entidades.find(e =>
            e.tags && e.tags.some(t => t.toLowerCase() === 'player')
        );

        if (!player) return;

        const playerX = player.x;

        // GERAR TERRENO À FRENTE (chunkSize <= 0 travava em loop infinito)
        while (this.ultimaPosicaoGerada < playerX + this.distanciaGeracao) {
            if (!(this.chunkSize > 0)) break;
            this.gerarChunk();
        }

        // GERAR OBSTÁCULOS (distância <= 0 idem: break em vez de travar)
        while (this.proximoObstaculoX < playerX + this.distanciaGeracao) {
            if (Math.random() * 100 < this.chanceObstaculo) {
                this.gerarObstaculo(this.proximoObstaculoX);
            }

            // Próximo obstáculo
            const distancia = this.minDistanciaObstaculos +
                Math.random() * (this.maxDistanciaObstaculos - this.minDistanciaObstaculos);
            if (!(distancia > 0)) break;
            this.proximoObstaculoX += distancia;
        }

        // REMOVER CHUNKS E OBSTÁCULOS DISTANTES
        this.limparDistantes(playerX);
    }

    gerarChunk() {
        let chunk = this.poolChao.pop();

        if (!chunk) {
            // Criar novo se pool vazio
            chunk = this.criarNovoChao();
        }

        // Posicionar chunk
        chunk.x = this.ultimaPosicaoGerada;
        chunk.y = this.alturaChao;
        chunk.largura = this.chunkSize;
        chunk.altura = this.espessuraChao;
        chunk.visivel = true;

        // Adicionar ao engine se ainda não foi (via adicionarEntidade:
        // seta chunk.engine e marca re-sort; push direto deixava ambos)
        if (!this.entidade.engine.entidades.includes(chunk)) {
            if (typeof this.entidade.engine.adicionarEntidade === 'function') {
                this.entidade.engine.adicionarEntidade(chunk);
            } else {
                chunk.engine = this.entidade.engine;
                this.entidade.engine.entidades.push(chunk);
            }
        }

        this.chunksAtivos.push(chunk);
        this.ultimaPosicaoGerada += this.chunkSize;
    }

    gerarObstaculo(x) {
        let obstaculo = this.poolObstaculos.pop();

        if (!obstaculo) {
            obstaculo = this.criarNovoObstaculo();
        }

        // Posicionar obstáculo (em cima do chão)
        obstaculo.x = x;
        obstaculo.y = this.alturaChao - this.alturaObstaculo;
        obstaculo.largura = this.larguraObstaculo;
        obstaculo.altura = this.alturaObstaculo;
        obstaculo.visivel = true;

        // Adicionar ao engine (idem chunk acima)
        if (!this.entidade.engine.entidades.includes(obstaculo)) {
            if (typeof this.entidade.engine.adicionarEntidade === 'function') {
                this.entidade.engine.adicionarEntidade(obstaculo);
            } else {
                obstaculo.engine = this.entidade.engine;
                this.entidade.engine.entidades.push(obstaculo);
            }
        }

        this.obstaculosAtivos.push(obstaculo);
    }

    // Entidade(id, nome, x, y): o 1º arg é o ID. Antes, `new Entidade('Chao')`
    // dava o mesmo id 'Chao' a todos os chunks (e nome default) — ids
    // duplicados quebram seleção/histórico por id. Contador garante unicidade.
    criarNovoChao() {
        const Entidade = this.entidade.constructor;  // Pegar classe Entidade
        const seq = (this._seqChao = (this._seqChao || 0) + 1);
        const chunk = new Entidade('chao_' + seq + '_' + Date.now(), 'Chao', 0, 0);
        chunk.tags = ['chao'];
        chunk.cor = '#8B4513';  // Marrom
        return chunk;
    }

    criarNovoObstaculo() {
        const Entidade = this.entidade.constructor;
        const seq = (this._seqObs = (this._seqObs || 0) + 1);
        const obstaculo = new Entidade('obstaculo_' + seq + '_' + Date.now(), 'Obstaculo', 0, 0);
        obstaculo.tags = ['obstaculo'];
        obstaculo.cor = '#FF4444';  // Vermelho
        return obstaculo;
    }

    limparDistantes(playerX) {
        // LIMPAR CHUNKS — e TIRAR do engine: antes o chunk ia p/ o pool mas
        // continuava em engine.entidades para sempre (invisível porém
        // atualizando/colidindo por tag, e a lista crescia sem limite).
        const engine = this.entidade.engine;
        this.chunksAtivos = this.chunksAtivos.filter(chunk => {
            if (chunk.x + chunk.largura < playerX + this.distanciaRemocao) {
                chunk.visivel = false;
                if (engine && typeof engine.removerEntidade === 'function') {
                    engine.removerEntidade(chunk);
                } else if (engine && engine.entidades) {
                    const idx = engine.entidades.indexOf(chunk);
                    if (idx > -1) engine.entidades.splice(idx, 1);
                }
                this.poolChao.push(chunk);
                return false;  // Remover da lista de ativos
            }
            return true;  // Manter
        });

        // LIMPAR OBSTÁCULOS (idem)
        this.obstaculosAtivos = this.obstaculosAtivos.filter(obstaculo => {
            if (obstaculo.x < playerX + this.distanciaRemocao) {
                obstaculo.visivel = false;
                if (engine && typeof engine.removerEntidade === 'function') {
                    engine.removerEntidade(obstaculo);
                } else if (engine && engine.entidades) {
                    const idx = engine.entidades.indexOf(obstaculo);
                    if (idx > -1) engine.entidades.splice(idx, 1);
                }
                this.poolObstaculos.push(obstaculo);
                return false;
            }
            return true;
        });
    }

    renderizar(ctx) {
        // Debug: Mostrar quantidade de chunks e obstáculos ativos (flag é `selecionado`)
        if (this.entidade.selecionado && ctx) {
            ctx.save();
            ctx.fillStyle = '#00ff00';
            ctx.font = '12px monospace';
            ctx.fillText(`Chunks: ${this.chunksAtivos.length}`, 10, 50);
            ctx.fillText(`Obstáculos: ${this.obstaculosAtivos.length}`, 10, 65);
            ctx.fillText(`Pool Chão: ${this.poolChao.length}`, 10, 80);
            ctx.fillText(`Pool Obs: ${this.poolObstaculos.length}`, 10, 95);
            ctx.restore();
        }
    }
}
