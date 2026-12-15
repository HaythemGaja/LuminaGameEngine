export class AssetManager {
    constructor(editor) {
        this.editor = editor;
        this.assets = {
            sprites: [], // Lista de { id, nome, type: 'sprite', ...config }
            sons: []
        };
        this.folders = []; // { id, nome, parentId, type: 'folder' }
        this.nextId = 1;

        // Init default folders (virtual roots) are redundant if we use null parent as root
    }

    criarPasta(nome, parentId = null) {
        const id = 'folder_' + Date.now() + '_' + (this.nextId++); // contador: único mesmo no mesmo ms
        const folder = {
            id: id,
            tipo: 'folder',
            nome: nome || 'Nova Pasta',
            parentId: parentId
        };
        this.folders.push(folder);
        this.editor?.log(`Pasta criada: ${folder.nome}`, 'success');
        return folder;
    }

    criarSpriteAsset(nome, categoria = 'tileset', folderId = null) {
        const id = 'asset_sprite_' + Date.now() + '_' + (this.nextId++); // contador: único mesmo no mesmo ms
        const novoSprite = {
            id: id,
            tipo: 'sprite',
            categoria: categoria, // 'tileset' ou 'animacao'
            nome: nome || 'Novo Sprite',
            folderId: folderId,   // Folder Link
            source: null, // Base64 da imagem
            imagem: null, // HTMLImageElement (Runtime)
            larguraFrame: 32,
            alturaFrame: 32,
            animacoes: {},
            // Permite sobrescrever a suavização global por asset (true/false)
            imageSmoothing: undefined
        };
        this.assets.sprites.push(novoSprite);
        this.editor?.log(`Asset criado: ${novoSprite.nome}`, 'success');
        return novoSprite;
    }

    obterAsset(id) {
        return this.assets.sprites.find(a => a.id === id) ||
            this.assets.sons.find(a => a.id === id);
    }

    listarSprites() {
        return this.assets.sprites;
    }

    atualizarAsset(id, novosDados) {
        const asset = this.obterAsset(id);
        if (asset) {
            Object.assign(asset, novosDados);

            // Se houve atualização de source, recarregar objeto Image (APENAS SE NÃO FOR AUDIO)
            if (novosDados.source && asset.tipo !== 'audio') {
                asset.imagem = new Image();
                asset.imagem.src = novosDados.source;
                // Opcional: listener de onload para debug
                asset.imagem.onload = () => console.log(`[AssetManager] Imagem carregada: ${asset.nome}`);
                asset.imagem.onerror = (e) => console.error(`[AssetManager] Erro ao carregar imagem: ${asset.nome}`, e);
            }

            this.syncGlobalAssets();

            // Notificar listeners se houver sistema de eventos
            return true;
        }
        return false;
    }

    /**
     * Sincroniza os assets para o window.GameAssets (usado pelo AudioManager e Engine)
     */
    syncGlobalAssets() {
        if (typeof window === 'undefined') return;
        if (!window.GameAssets) window.GameAssets = {};
        if (!window.GameAssetsMeta) window.GameAssetsMeta = {}; // Metadata global

        // Reconstrói a partir do estado atual: antes só ADICIONAVA, então
        // asset removido/trocado continuava em window.GameAssets e o
        // AudioManager seguia tocando o som deletado.
        const idsValidos = new Set();
        const metaValidos = new Set();

        // Sincroniza Sprites (opcional, mas bom pra consistência)
        this.assets.sprites.forEach(a => {
            if (a.source) {
                window.GameAssets[a.id] = a.source;
                idsValidos.add(a.id);
            }
        });

        // Sincroniza Sons e Metadata
        this.assets.sons.forEach(a => {
            if (a.source) {
                window.GameAssets[a.id] = a.source;
                idsValidos.add(a.id);
            }
            // Sync Metadata (Volume Correction)
            window.GameAssetsMeta[a.id] = {
                volume: (a.volume !== undefined) ? a.volume : 1.0
            };
            metaValidos.add(a.id);
        });

        for (const id of Object.keys(window.GameAssets)) {
            if (!idsValidos.has(id)) delete window.GameAssets[id];
        }
        for (const id of Object.keys(window.GameAssetsMeta)) {
            if (!metaValidos.has(id)) delete window.GameAssetsMeta[id];
        }
    }

    criarAudioAsset(nome, folderId = null) {
        const id = 'asset_audio_' + Date.now() + '_' + (this.nextId++); // contador: único mesmo no mesmo ms
        const novoAudio = {
            id: id,
            tipo: 'audio', // 'audio'
            nome: nome || 'Novo Audio',
            folderId: folderId,
            source: null,
            volume: 1.0 // Volume base (fator de correção)
        };
        this.assets.sons.push(novoAudio);
        this.editor?.log(`Audio criado: ${novoAudio.nome}`, 'success');
        return novoAudio;
    }


    removerAsset(id) {
        let index = this.assets.sprites.findIndex(a => a.id === id);
        if (index > -1) {
            this.assets.sprites.splice(index, 1);
            this.editor?.log('Asset (Sprite) removido.', 'warning');
            this.syncGlobalAssets(); // Sync
            return true;
        }

        index = this.assets.sons.findIndex(a => a.id === id);
        if (index > -1) {
            this.assets.sons.splice(index, 1);
            this.editor?.log('Asset (Audio) removido.', 'warning');
            this.syncGlobalAssets(); // Sync
            return true;
        }
        return false;
    }

    // Serialização para salvar projeto
    // Returns a map of asset IDs to their base64 source strings
    obterAssetsComoDataUrls() {
        const map = {};
        this.assets.sprites.forEach(a => {
            if (a.source) map[a.id] = a.source;
        });
        this.assets.sons.forEach(a => {
            if (a.source) map[a.id] = a.source;
        });
        return map;
    }
    serializar() {
        // Cópias SEM o elemento Image vivo: o array cru ia p/ o JSON com
        // "imagem": {} e quem segurava o retorno via o estado mudar depois.
        const copiar = (arr) => (arr || []).map(a => {
            const copia = { ...a };
            delete copia.imagem;
            return JSON.parse(JSON.stringify(copia));
        });
        return {
            sprites: copiar(this.assets.sprites),
            sons: copiar(this.assets.sons),
            folders: JSON.parse(JSON.stringify(this.folders || []))
        };
    }

    desserializar(dados) {
        if (dados) {
            // Cópia profunda: aliasar os arrays do chamador fazia edição
            // posterior mutar o objeto de save dele.
            const copiar = (arr) => JSON.parse(JSON.stringify(arr || []));
            this.assets.sprites = copiar(dados.sprites);
            this.assets.sons = copiar(dados.sons);
            this.folders = copiar(dados.folders);

            // Recarregar imagens
            this.assets.sprites.forEach(asset => {
                if (asset.source) {
                    asset.imagem = new Image();
                    asset.imagem.src = asset.source;
                }
            });

            this.syncGlobalAssets(); // Sync explícito ao carregar
        }
    }

    limpar() {
        this.assets.sprites = [];
        this.assets.sons = [];
        this.folders = []; // antes vazava p/ o "Novo Projeto" seguinte
        this.syncGlobalAssets(); // purga os globais
    }

    /**
     * Remove o fundo (cor preta ou especificada) da imagem do asset
     */
    processarTransparencia(id) {
        const asset = this.obterAsset(id);
        if (!asset || !asset.source) return;

        const img = new Image();
        img.src = asset.source;
        img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = img.width;
            canvas.height = img.height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0);

            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const data = imageData.data;

            // Detectar cor do primeiro pixel para usar como chave (se quiser)
            // Por enquanto, vamos remover PRETO ABSOLUTO (0,0,0) e quase preto
            const threshold = 10; // Tolerância

            for (let i = 0; i < data.length; i += 4) {
                const r = data[i];
                const g = data[i + 1];
                const b = data[i + 2];
                // const a = data[i + 3];

                if (r < threshold && g < threshold && b < threshold) {
                    data[i + 3] = 0; // Alpha = 0 (Transparente)
                }
            }

            ctx.putImageData(imageData, 0, 0);

            // Atualizar asset
            const novoSource = canvas.toDataURL('image/png');
            this.atualizarAsset(id, { source: novoSource });
            this.editor?.log(`Fundo preto removido do asset: ${asset.nome}`, 'success');
        };
    }
}
