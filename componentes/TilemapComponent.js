class TilemapComponent {
    constructor() {
        this.nome = 'Tilemap';
        this.tipo = 'TilemapComponent';
        this.ativo = true;
        this.bloqueado = false; // Se true, não permite edição

        this.tileSize = 32;
        this.scale = 1.0; // Escala manual do Tilemap
        this.tiles = {}; // Map "x,y" -> assetId

        // Cache de renderização (Opcional por enquanto)
        this.width = 0;
        this.height = 0;
    }

    inicializar(entidade) {
        this.entidade = entidade;
    }

    /**
     * Define um tile na posição da grid
     * @param {number} x Coordenada X na grid
     * @param {number} y Coordenada Y na grid
     * @param {object|string} data Dados do tile ({assetId, x, y, w, h}) ou apenas assetId
     */
    setTile(x, y, data) {
        const key = `${x},${y}`;
        if (data) {
            // Normalização: Sempre salvar como OBJETO
            let tileData = data;
            if (typeof data === 'string') {
                tileData = { assetId: data };
            } else {
                // Clone para evitar referências compartilhadas
                tileData = { ...data };
            }

            // Preservar propriedades existentes se for merge (opcional, mas bom pra solidifier)
            // Mas o editor já faz o merge antes de passar pra cá geralmente.
            // Vamos confiar no dado recebido, mas garantir formato objeto.

            this.tiles[key] = tileData;

            // Debug: Verificar se salvou solido
            if (tileData.solid) {
                console.log(`[Tilemap] Tile solido definido em ${x},${y}`);
            }
        } else {
            delete this.tiles[key];
        }
    }

    /**
     * Obtém os dados de um tile
     */
    getTile(x, y) {
        const data = this.tiles[`${x},${y}`];
        if (typeof data === 'string') {
            return { assetId: data }; // Normalização on-the-fly para legacy
        }
        return data;
    }

    /**
     * Limpa todo o mapa
     */
    limpar() {
        this.tiles = {};
    }

    /**
     * Renderiza o Tilemap
     * @param {CanvasRenderingContext2D} ctx 
     * @param {Object} camera {x, y, zoom}
     * @param {AssetManager} assetManager 
     */
    desenhar(ctx, camera, assetManager, debugMode = false) {
        if (!this.ativo) return;

        // Otimização: Calcular range visível
        // O culling abaixo ainda itera o mapa inteiro, mas tudo que não
        // depende do tile (escala, viewport, margens) é calculado uma vez
        // aqui — antes era recalculado por tile por frame, junto com
        // Object.entries + split(',').map(Number) por chave.

        // Salvar contexto
        // A entidade Tilemap geralmente fica no 0,0 do mundo, mas se ela se mover,
        // os tiles movem junto.
        const startX = this.entidade ? this.entidade.x : 0;
        const startY = this.entidade ? this.entidade.y : 0;

        // Escala Manual
        const currentScale = this.scale || 1.0;
        const size = this.tileSize * currentScale;

        // Culling: dimensões sincronizadas da câmera para robustez
        const zoom = camera.zoom || 1;
        const vW = (camera.width || ctx.canvas.width) / zoom;
        const vH = (camera.height || ctx.canvas.height) / zoom;
        const camRight = camera.x + vW;
        const camBottom = camera.y + vH;

        // Margem de segurança (1 tile) para evitar que desapareçam nas bordas
        const margin = size;

        for (const key in this.tiles) {
            const tileData = this.tiles[key];
            const comma = key.indexOf(',');
            const gx = comma === -1 ? Number(key) : Number(key.slice(0, comma));
            const gy = comma === -1 ? NaN : Number(key.slice(comma + 1));

            // Suporte legado (apenas ID string) vs Objeto TileData
            const assetId = typeof tileData === 'object' ? tileData.assetId : tileData;

            // Dados de recorte (source rect)
            // Se tileData for string, assumimos tile completo (0,0) ou gerenciado pelo asset
            // Se for objeto, usamos x, y, w, h dele
            const sx = (typeof tileData === 'object' && tileData.x !== undefined) ? tileData.x : 0;
            const sy = (typeof tileData === 'object' && tileData.y !== undefined) ? tileData.y : 0;
            // Se w/h não existirem no data, assumimos tileSize do mapa ou será pego da imagem depois
            // Mas idealmente o tileData vem do Palette com w/h

            // Posição no Mundo (Ajustada pela escale)
            const worldX = startX + (gx * size);
            const worldY = startY + (gy * size);

            // Coordenadas para desenho
            const drawX = worldX;
            const drawY = worldY;

            // Culling simples (Otimização)
            if (worldX + size + margin < camera.x || worldX - margin > camRight ||
                worldY + size + margin < camera.y || worldY - margin > camBottom) {
                continue;
            }

            // Sem AssetManager (Engine standalone/direto), cai no
            // placeholder abaixo em vez de lançar por tile por frame.
            const asset = assetManager?.obterAsset(assetId);

            if (asset && asset.imagem) {
                // Desenhar com recorte (Source Rect)
                if (typeof tileData === 'object' && tileData.w && tileData.h) {
                    try {
                        // Importante: drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh)
                        ctx.drawImage(
                            asset.imagem,
                            sx, sy, tileData.w, tileData.h,
                            drawX, drawY, size, size
                        );
                    } catch (err) {
                        // Ignorar erros de drawImage se o asset não estiver pronto
                    }
                } else {
                    // Desenha imagem inteira (fallback)
                    ctx.drawImage(asset.imagem, drawX, drawY, size, size);
                }
            } else {
                // Asset não encontrado ou sem imagem
                // Desenhar placeholder rosa
                ctx.fillStyle = 'rgba(255, 0, 255, 0.5)'; // Magenta erro
                ctx.fillRect(drawX, drawY, size, size);
            }

            // GIZMO: Solid Collision (Visualizar colisores) e Labels
            if (debugMode) {
                const isSolid = (typeof tileData === 'object' && tileData.solid);
                const isWall = (typeof tileData === 'object' && tileData.wall);
                const isGround = (typeof tileData === 'object' && tileData.ground);
                const isCeiling = (typeof tileData === 'object' && tileData.ceiling);

                if (isSolid) {
                    // Overlay vermelho semi-transparente
                    ctx.fillStyle = 'rgba(255, 0, 0, 0.3)';
                    ctx.fillRect(drawX, drawY, size, size);
                    // Borda vermelha forte
                    ctx.strokeStyle = 'rgba(255, 0, 0, 0.8)';
                    ctx.lineWidth = 1;
                    ctx.strokeRect(drawX, drawY, size, size);
                }

                // Labels Visuais (W = Wall, G = Ground, C = Ceiling)
                if (isWall || isGround || isCeiling) {
                    ctx.font = 'bold 14px "Segoe UI", Arial, sans-serif';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.lineJoin = 'round';
                    ctx.lineWidth = 3;

                    if (isGround) {
                        // G no Topo
                        const gY = drawY + size * 0.25;
                        ctx.strokeStyle = 'black';
                        ctx.strokeText('G', drawX + size / 2, gY);
                        ctx.fillStyle = '#00FF00'; // Verde
                        ctx.fillText('G', drawX + size / 2, gY);
                    }

                    if (isWall) {
                        // W na Base
                        const wY = drawY + size * 0.75;
                        ctx.strokeStyle = 'black';
                        ctx.strokeText('W', drawX + size / 2, wY);
                        ctx.fillStyle = '#00FFFF'; // Ciano
                        ctx.fillText('W', drawX + size / 2, wY);
                    }

                    if (isCeiling) {
                        // C no Centro
                        const cY = drawY + size / 2;
                        ctx.strokeStyle = 'black';
                        ctx.strokeText('C', drawX + size / 2, cY);
                        ctx.fillStyle = '#A29BFE'; // Roxo (igual ao checkbox)
                        ctx.fillText('C', drawX + size / 2, cY);
                    }
                }
            }
        }
    }

    /**
     * Método renderizar (wrapper para desenhar - compatibilidade com Entidade)
     */
    renderizar(renderizador) {
        if (!renderizador || !renderizador.ctx) return false;

        const ctx = renderizador.ctx;
        const camera = renderizador.camera || { x: 0, y: 0, zoom: 1 };
        const assetManager = renderizador.assetManager;
        const debugMode = renderizador.debugMode || false;

        this.desenhar(ctx, camera, assetManager, debugMode);

        // Retorna true para indicar que algo foi desenhado
        // (for-in até a primeira chave: Object.keys alocava todas só p/ contar)
        for (const key in this.tiles) return true;
        return false;
    }

    serializar() {
        return {
            tipo: this.tipo,
            ativo: this.ativo,
            bloqueado: this.bloqueado,
            tileSize: this.tileSize,
            scale: this.scale,
            tiles: JSON.parse(JSON.stringify(this.tiles)) // cópia: snapshot não pode mudar com edição posterior
        };
    }

    desserializar(dados) {
        // Robustez: aceita flat ou config-wrapped; ativo ausente = true
        // (antes, salvar sem o campo desligava o tilemap no load)
        const cfg = (dados && dados.config) || dados || {};
        this.ativo = cfg.ativo !== undefined ? cfg.ativo : true;
        this.bloqueado = cfg.bloqueado !== undefined ? cfg.bloqueado : false;
        this.tileSize = cfg.tileSize || 32;
        this.scale = cfg.scale !== undefined ? cfg.scale : 1.0;
        this.tiles = cfg.tiles ? JSON.parse(JSON.stringify(cfg.tiles)) : {};
    }
}

export default TilemapComponent;
