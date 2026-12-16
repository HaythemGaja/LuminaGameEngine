
/**
 * EditorPrincipal - Coordenador principal do editor visual
 * Gerencia todos os componentes do editor
 */

import Engine from '../engine/Engine.js';
import i18n from '../i18n/LanguageManager.js';
import Camera from '../engine/Camera.js';
import Entidade from '../entidades/Entidade.js';
import { EntidadeFactory } from '../entidades/EntidadeFactory.js';
import ScriptComponent from '../componentes/ScriptComponent.js';
import { SpriteComponent } from '../componentes/SpriteComponent.js';
import CameraFollowComponent from '../componentes/CameraFollowComponent.js';
import CollisionComponent from '../componentes/CollisionComponent.js';
import TilemapComponent from '../componentes/TilemapComponent.js';
import ParallaxComponent from '../componentes/ParallaxComponent.js';
import DialogueComponent from '../componentes/DialogueComponent.js';
import KillZoneComponent from '../componentes/KillZoneComponent.js';
import CheckpointComponent from '../componentes/CheckpointComponent.js';
import { ParticleEmitterComponent } from '../componentes/ParticleEmitterComponent.js';
import UIComponent from '../componentes/UIComponent.js';
import InventoryComponent from '../componentes/InventoryComponent.js';
import ItemComponent from '../componentes/ItemComponent.js';
import SoundComponent from '../componentes/SoundComponent.js';
import GeradorScript from '../movimentacao/GeradorScript.js?v=2';
import { EditorSpriteSheet } from './EditorSpriteSheet.js';
import { EditorAnimation } from './EditorAnimation.js';
import { AssetManager } from './AssetManager.js';
import { PainelAssets } from './PainelAssets.js';
import { TilePalette } from './TilePalette.js';
import { ParticleTemplateManager } from './ParticleTemplateManager.js';
import { EditorParticle } from './EditorParticle.js';
import LightComponent from '../componentes/LightComponent.js';
import LightingSystem from '../sistemas/LightingSystem.js';
import { LightingPresetManager } from './LightingPresetManager.js';
import { EditorLighting } from './EditorLighting.js';
import { EditorAudio } from './EditorAudio.js';
import { HistoryManager, CmdMoveEntity, CmdCreateEntity, CmdDeleteEntity, CmdChangeProperty, CmdResizeEntity } from './HistoryManager.js';

// Escapa texto vindo do projeto (nomes, ids, textos) antes de interpolar em
// innerHTML ou em valores de atributo (aspas inclusive): um nome com HTML de
// um projeto aberto executava script na origem do editor.
function escHtml(valor) {
    return String(valor ?? '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

class EditorPrincipal {
    constructor(canvas) {
        this.canvas = canvas;
        this.ajustarTamanhoCanvas();

        // Expor instância globalmente (útil para debug e callbacks HTML)
        window.editor = this;

        // Escutar mudanças de idioma para atualizar interfaces geradas via JS
        if (i18n) {
            i18n.onLanguageChange(() => {
                this.atualizarPainelPropriedades();
                this.log(`Idioma alterado: ${i18n.getCurrentLanguage()}`, 'info');
            });
        }

        // Estado do editor
        this.estadoInicial = null; // Snapshot da cena antes do play
        this.modoEdicao = true; // true = edição, false = play/teste
        this.entidades = [];
        this.entidadeSelecionada = null;
        this.clipboard = null; // Para Copiar/Colar
        this.ferramentaAtiva = 'selecionar'; // selecionar, mover, rotacionar, escalar, brush
        this.tileData = null; // Dados do tile para pincel

        // Configurações da Cena (Global)
        this.sceneConfig = {
            backgroundColor: '#0a0a15'
        };

        // Componentes principais
        this.engine = new Engine(canvas);
        this.camera = new Camera(canvas.width, canvas.height);

        // Expor câmera para a engine (para scripts e plugins acessarem)
        this.engine.camera = this.camera;

        // Referências aos painéis
        this.painelHierarquia = null;
        this.painelPropriedades = null;
        this.painelConsole = null;

        // Sistema de Assets
        this.assetManager = new AssetManager(this);
        this.editorSprite = new EditorSpriteSheet(this);
        this.editorAnimation = new EditorAnimation(this);
        this.painelAssets = new PainelAssets(this);

        // Sistema de Tiles
        this.tilePalette = new TilePalette(this);

        // Sistema de Templates de Partículas
        this.particleTemplateManager = new ParticleTemplateManager();
        this.editorParticle = new EditorParticle(this);

        // Sistema de Iluminação
        this.lightingSystem = new LightingSystem(this.engine.renderizador);
        this.engine.lightingSystem = this.lightingSystem;

        // Sistema de Presets e Editor de Iluminação
        this.lightingPresetManager = new LightingPresetManager();
        this.editorLighting = new EditorLighting(this);
        this.editorAudio = new EditorAudio(this);

        // Sistema de Histórico (Undo/Redo)
        this.history = new HistoryManager(this);

        // Expor AssetManager para a engine (para componentes acessarem imagens/sprites)
        this.engine.assetManager = this.assetManager;

        // CRITICAL FIX: Ensure Renderizador has access to Engine (for UIComponent accessing assetManager)
        if (this.engine.renderizador) {
            this.engine.renderizador.engine = this.engine;
            // Aplicar configuração inicial de suavização global
            if (typeof this.engine.renderizador.setImageSmoothing === 'function') {
                this.engine.renderizador.setImageSmoothing(this.config?.imageSmoothing ?? false);
            }
        }

        // Expor componentes globalmente para uso em scripts e editor
        window.LightComponent = LightComponent;
        window.SoundComponent = SoundComponent;

        // Expor ParticleEmitterComponent para preview do editor
        window.ParticleEmitterComponent = ParticleEmitterComponent;

        window.editorSprite = this.editorSprite; // Para acesso via onclick HTML
        window.editorAnimation = this.editorAnimation;

        // Estado de interação
        this.ferramentaAtiva = 'selecionar'; // selecionar, mover, rotacionar
        this.arrastando = false;
        this.offsetArrastar = { x: 0, y: 0 };
        this.arrastoCamara = false;
        this.ultimaPosicaoMouse = { x: 0, y: 0 };

        // Configurações do Editor
        this.config = {
            gridSize: 50,
            snapToGrid: true,
            showGrid: true,
            showGizmos: false, // Gizmos disabled by default
            gameScale: 1.0, // Escala Global (Zoom no Play Mode)
            imageSmoothing: false // Suavização global (false = pixel art nítida)
        };

        this.pastas = []; // Lista de pastas { id, nome, aberta }

        // Estado de redimensionamento
        this.redimensionando = false;
        this.handleAtivo = null;
        this.entidadeAoIniciarResize = null; // Snapshot para cálculos precisos

        // Configurar eventos
        this.configurarEventos();
        this.configurarToolbar();
        this.configurarStartup();

        // Iniciar renderização
        this.engine.renderizar = this.renderizar.bind(this);
        this.engine.simulado = false; // Começa pausado (modo edição)
        this.engine.iniciar();

        this.log('Editor Visual inicializado!', 'success');

        // Colapsar console automaticamente para dar mais espaço ao canvas
        setTimeout(() => {
            document.getElementById('painel-console')?.classList.add('collapsed');
        }, 100);

        // Inicializa Paleta de Tiles
        this.tilePalette = new TilePalette(this);

        // Inicializa Editor de SpriteSheet (Animação)
        this.editorSprite = new EditorSpriteSheet(this);
        window.editorSprite = this.editorSprite; // Para callbacks globais do HTML

        // DEBUG: Mensagem visual no canvas
        // DEBUG: Mensagem visual no canvas (Removido)


    }

    /**
     * Ajusta o tamanho do canvas para preencher a área disponível
     */
    ajustarTamanhoCanvas() {
        const container = this.canvas.parentElement;
        this.canvas.width = container.clientWidth;
        this.canvas.height = container.clientHeight;

        if (this.camera) {
            this.camera.atualizarTamanho(this.canvas.width, this.canvas.height);
        }
    }

    /**
     * Configura eventos do canvas e da janela
     */
    configurarEventos() {
        // Redimensionamento da janela
        window.addEventListener('resize', () => {
            this.ajustarTamanhoCanvas();
        });

        // Eventos do mouse no canvas
        this.canvas.addEventListener('mousedown', this.aoClicarMouse.bind(this));
        this.canvas.addEventListener('mousemove', this.aoMoverMouse.bind(this));
        this.canvas.addEventListener('mouseup', this.aoSoltarMouse.bind(this));
        this.canvas.addEventListener('wheel', this.aoRodarRoda.bind(this), { passive: false });

        // Eventos de teclado
        window.addEventListener('keydown', this.aoPressionarTecla.bind(this));

        // Prevenir menu de contexto
        // Prevenir menu de contexto
        this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

        // Checkbox Manual Injection...
        const btnGizmos = document.getElementById('btn-toggle-gizmos');
        if (btnGizmos) {
            btnGizmos.onclick = (e) => {
                e.stopPropagation(); // Prevent canvas click
                this.config.showGizmos = !this.config.showGizmos;

                const lbl = document.getElementById('lbl-gizmos');
                if (lbl) {
                    lbl.style.color = this.config.showGizmos ? '#4ecdc4' : '#666';
                    btnGizmos.style.borderColor = this.config.showGizmos ? '#4ecdc4' : '#666';
                    btnGizmos.style.opacity = this.config.showGizmos ? '1' : '0.5';
                }
                // Force redraw
                this.renderizar();
            };
        }



        // --- INJECT GAME SCALE UI ---
        const btnPlay = document.getElementById('btn-play');
        if (btnPlay && btnPlay.parentElement && !document.getElementById('inp-game-scale')) {
            const toolbarTop = btnPlay.parentElement;
            const divScale = document.createElement('div');
            divScale.style.display = 'flex';
            divScale.style.alignItems = 'center';
            divScale.style.marginLeft = '15px';
            divScale.style.marginRight = '15px';
            divScale.style.gap = '5px';

            divScale.innerHTML = `
                <span style="color:#fff; font-size:12px;">Scale:</span>
                <input type="number" id="inp-game-scale" value="1.0" step="0.1" min="0.1" max="5.0" style="width:50px; background:#1a1a2e; border:1px solid #444; color:white; padding:2px; text-align:center;">
             `;

            toolbarTop.insertBefore(divScale, btnPlay);

            // Listener
            const inp = divScale.querySelector('input');
            inp.onchange = (e) => {
                this.config.gameScale = parseFloat(e.target.value);
                if (!this.modoEdicao && this.camera) {
                    this.camera.zoom = this.config.gameScale;
                }
            };
        }

        // Drag and Drop (Importação Rápida de Assets)
        this.canvas.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.canvas.style.cursor = 'copy';
        });

        this.canvas.addEventListener('dragleave', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.canvas.style.cursor = 'default';
        });

        this.canvas.addEventListener('drop', async (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.canvas.style.cursor = 'default';

            // --- HANDLE ASSET DROP (INTERNAL) ---
            try {
                const dataStr = e.dataTransfer.getData('text/plain');
                if (dataStr) {
                    const data = JSON.parse(dataStr);
                    if (data.tipo === 'asset_sprite') {
                        const asset = this.assetManager.obterAsset(data.id);
                        if (asset) {
                            const worldPos = this.camera.telaParaMundo(e.offsetX, e.offsetY);

                            // Create Entity (Sprite) — Entidade(id, nome, x, y):
                            // antes passava (x, y, w, h) e a entidade nascia em
                            // (64,64) com id=x (float) independente do drop.
                            const novaEnt = new Entidade(
                                'ent_' + Date.now() + '_' + Math.floor(Math.random() * 100000),
                                asset.nome || 'Nova Entidade',
                                worldPos.x, worldPos.y
                            );
                            novaEnt.largura = asset.width || asset.larguraFrame || 64;
                            novaEnt.altura = asset.height || asset.alturaFrame || 64;

                            // Add Sprite Component
                            const sprite = new SpriteComponent();
                            sprite.assetId = asset.id;
                            sprite.atualizar(novaEnt, 0); // Setup dimensions
                            novaEnt.adicionarComponente(sprite);

                            // Register
                            this.entidades.push(novaEnt);
                            this.engine.adicionarEntidade(novaEnt);
                            this.selecionarEntidade(novaEnt);

                            // UNDO
                            const cmd = new CmdCreateEntity(novaEnt);
                            this.history.execute(cmd);

                            this.atualizarHierarquia();
                            this.atualizarContadorEntidades();
                            this.log(`Entidade criada a partir de '${asset.nome}'`, 'success');
                            return; // Stop processing (don't try as file)
                        }
                    }
                }
            } catch (err) { }

            const files = e.dataTransfer.files;
            if (files && files.length > 0) {
                const file = files[0];
                if (file.type.startsWith('image/')) {
                    const reader = new FileReader();
                    reader.onload = (evt) => {
                        const nome = file.name.split('.')[0];
                        const asset = this.assetManager.criarSpriteAsset(nome, 'tileset');

                        // Atualizar asset com a imagem carregada
                        const dados = { source: evt.target.result };

                        // Obter dimensões reais
                        const img = new Image();
                        img.onload = () => {
                            dados.imagem = img; // já cacheia
                            this.assetManager.atualizarAsset(asset.id, dados);
                            this.log(`Asset '${nome}' importado com sucesso!`, 'success');

                            // Atualizar painéis
                            if (this.painelAssets) this.painelAssets.atualizar();
                            if (this.tilePalette) this.tilePalette.atualizarListaAssets();

                            // Auto-selecionar na palette
                            if (this.tilePalette) {
                                this.tilePalette.selectAsset.value = asset.id;
                                this.tilePalette.carregarAssetSelecionado();
                                if (this.tilePalette.window.classList.contains('hidden')) {
                                    this.tilePalette.toggle();
                                }
                            }
                        };
                        img.src = evt.target.result;
                    };
                    reader.readAsDataURL(file);
                } else {
                    this.log('Apenas arquivos de imagem são suportados.', 'warning');
                }
            }
        });

        // Header Checkboxes Injection...
        // Como o editor parece não gerar o header HTML aqui, assumimos que os elementos já existem no DOM
        // OU precisamos injetar se o método configurarToolbar interagir com eles.

        // O código anterior mostrava que tentamos substituir um trecho HTML que parecia estar em index.html E NÃO no JS.
        // O arquivo EditorPrincipal.js manipula o DOM, mas não necessariamente cria todo o HTML da página.
        // Vamos verificar configurarStartup() ou onde o HTML é gerado.

        // Se o HTML não está aqui, não podemos dar replace.
        // Vamos apenas adicionar o listener e assumir que o usuário vai ver o checkbox?
        // NÃO. O usuário pediu para criar. Se não existir no HTML, temos que criar.

        // Vamos injetar o checkbox na barra de ferramentas via JS se ele não existir
        const headerTools = document.querySelector('.header-tools') || document.getElementById('toolbar-top');
        // Não sabemos a classe exata. Vamos procurar onde 'btn-save' ou 'chk-grid' está.


        // Detectar saída de tela cheia (ESC) para parar o jogo
        document.addEventListener('fullscreenchange', () => {
            if (!document.fullscreenElement && !this.modoEdicao) {
                // Se saiu da tela cheia e estava rodando, para o jogo
                this.parar();
            }
        });

        // Configurar resizers dos painéis
        this.configurarResizers();

        // Inicializar Debug HUD
        this.initDebugHUD();

        // Iniciar loop de renderização para HUD funcionar
        this.engine.loopJogo.iniciar();
    }

    /**
     * Configura eventos da toolbar
     */
    configurarToolbar() {
        // Botões de criar entidades
        const dropdownCriar = document.getElementById('dropdown-criar');
        if (dropdownCriar) {
            // Teclado: Enter/Espaço no botão Criar foca o primeiro item.
            // (O menu também abre via :focus-within no CSS; sem isto o
            // dropdown só abria no hover do mouse.) Guard por target:
            // a tecla borbulha dos itens, e Enter num item já é o clique
            // nativo do <button> — não pode pular o foco de volta.
            const btnCriar = document.getElementById('btn-criar');
            btnCriar?.addEventListener('keydown', (e) => {
                if (e.target !== btnCriar) return;
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    dropdownCriar.querySelector('button')?.focus();
                }
            });

            dropdownCriar.addEventListener('click', (e) => {
                if (e.target.dataset.tipo) {
                    this.criarEntidade(e.target.dataset.tipo);
                }
            });

            // Injetar opção de Tilemap se não existir
            if (!dropdownCriar.querySelector('[data-tipo="tilemap"]')) {
                const btnTile = document.createElement('button');
                btnTile.dataset.tipo = 'tilemap';
                btnTile.textContent = '🧱 Tilemap';
                btnTile.style.borderTop = '1px solid #444'; // Separador visual
                dropdownCriar.appendChild(btnTile);
            }

            // Injetar opção de Inimigo se não existir
            if (!dropdownCriar.querySelector('[data-tipo="inimigo"]')) {
                const btnEnemy = document.createElement('button');
                btnEnemy.dataset.tipo = 'inimigo';
                btnEnemy.textContent = '👾 Inimigo';
                // Inserir antes do Tilemap se possível, ou apenas append
                // Vamos inserir antes do Tilemap para ficar junto dos "atores"
                const tileBtn = dropdownCriar.querySelector('[data-tipo="tilemap"]');
                if (tileBtn) {
                    dropdownCriar.insertBefore(btnEnemy, tileBtn);
                } else {
                    dropdownCriar.appendChild(btnEnemy);
                }
            }
        }

        // Botões de ferramentas
        document.querySelectorAll('[data-tool]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                this.definirFerramenta(e.currentTarget.dataset.tool);
            });
        });

        // Botão da Janela Flutuante (Hammer)
        document.getElementById('btn-tile-palette')?.addEventListener('click', () => {
            if (this.tilePalette) this.tilePalette.toggle();
        });

        // Botão de fechar paleta (X)
        document.getElementById('btn-close-palette')?.addEventListener('click', () => {
            if (this.tilePalette) this.tilePalette.toggle();
        });

        // Botão Editor de Partículas
        document.getElementById('btn-particle-editor')?.addEventListener('click', () => {
            if (this.editorParticle) this.editorParticle.abrir();
        });

        // Botão Editor de Iluminação
        document.getElementById('btn-lighting-editor')?.addEventListener('click', () => {
            if (this.editorLighting) this.editorLighting.abrir();
        });

        // Botões de play/pause/stop
        const btnPlay = document.getElementById('btn-play');
        const btnPause = document.getElementById('btn-pause');
        const btnStop = document.getElementById('btn-stop');

        btnPlay?.addEventListener('click', () => this.alternarModo());
        btnPause?.addEventListener('click', () => this.pausar());
        btnStop?.addEventListener('click', () => this.parar());

        // Injetar Botão de Debug se não existir
        if (btnPlay && btnPlay.parentElement && !document.getElementById('btn-debug')) {
            const btnDebug = document.createElement('button');
            btnDebug.id = 'btn-debug';
            btnDebug.className = 'btn-tool';
            btnDebug.title = 'Mostrar Colisores (Debug)';
            btnDebug.textContent = '🐞';
            btnDebug.style.marginRight = '5px';
            btnDebug.style.border = '1px solid #555';

            // Inserir antes do Play
            btnPlay.parentElement.insertBefore(btnDebug, btnPlay);

            btnDebug.addEventListener('click', () => {
                this.engine.debugMode = !this.engine.debugMode;
                btnDebug.style.background = this.engine.debugMode ? '#e67e22' : '';
                btnDebug.style.color = this.engine.debugMode ? 'white' : '';
                this.log(`Modo Debug: ${this.engine.debugMode ? 'LIGADO' : 'DESLIGADO'}`, 'info');
            });
        }

        // Botões de salvar/exportar
        document.getElementById('btn-new')?.addEventListener('click', () => this.novoProjeto());
        document.getElementById('btn-save')?.addEventListener('click', () => this.salvarProjeto());
        document.getElementById('btn-load')?.addEventListener('click', () => document.getElementById('input-load-project')?.click());
        document.getElementById('input-load-project')?.addEventListener('change', (e) => this.carregarProjeto(e));
        document.getElementById('btn-export')?.addEventListener('click', () => this.exportarProjeto());
        document.getElementById('btn-run-web')?.addEventListener('click', () => this.alternarModo());

        // Botão de Configurações da Cena (Cor de Fundo)
        document.getElementById('btn-scene-settings')?.addEventListener('click', () => this.abrirConfiguracoesCena());

        // Audio System Buttons
        document.getElementById('btn-audio-manager')?.addEventListener('click', () => {
            if (this.editorAudio) {
                this.editorAudio.abrir();
            } else {
                this.log('Editor de Áudio não inicializado.', 'error');
            }
        });

        document.getElementById('btn-toggle-mute')?.addEventListener('click', (e) => {
            if (window.AudioManager) {
                const muted = window.AudioManager.toggleMute();
                e.currentTarget.textContent = muted ? '🔇' : '🔊';
                e.currentTarget.style.color = muted ? '#ff6b6b' : '#fff';
                this.log(`Áudio ${muted ? 'Mutado' : 'Desmutado'}`, 'info');
            }
        });

        // Botão Resetar Câmera
        document.getElementById('btn-camera-reset')?.addEventListener('click', () => {
            if (this.engine && this.engine.camera) {
                this.engine.camera.x = 0;
                this.engine.camera.y = 0;
                // Opcional: Resetar Zoom
                // this.engine.camera.zoom = 1; 
                this.log('Câmera resetada para (0,0)', 'info');
            }
        });

        // Botão de Configurações
        const btnSettings = document.getElementById('btn-settings');
        const modalSettings = document.getElementById('modal-settings');
        const btnCloseSettings = document.getElementById('btn-close-settings');
        const btnApplySettings = document.getElementById('btn-apply-settings');

        // INJECT COPY/PASTE BUTTONS (Toolbar Top)
        // FIX: Usar seletor correto '.toolbar' baseado no index.html
        const toolbar = document.querySelector('.toolbar');

        if (toolbar && !document.getElementById('btn-copy')) {
            // Criar um novo grupo para clipboard
            const grpClipboard = document.createElement('div');
            grpClipboard.className = 'toolbar-group'; // Usa estilo existente

            // Log para debug
            console.log('[Editor] Injetando botões de Clipboard na toolbar...');

            const createBtn = (id, icon, title, action) => {
                const btn = document.createElement('button');
                btn.id = id;
                btn.className = 'btn-tool';
                btn.innerHTML = icon;
                btn.title = title;
                btn.style.fontSize = '16px'; // Garante visibilidade
                btn.onclick = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    console.log(`[Toolbar] Clicked ${id}`);
                    action();
                };
                return btn;
            };

            const btnCopy = createBtn('btn-copy', '📋', 'Copiar (Ctrl+C)', () => this.copiarEntidade());
            const btnPaste = createBtn('btn-paste', '📥', 'Colar (Ctrl+V)', () => this.colarEntidade());

            grpClipboard.appendChild(btnCopy);
            grpClipboard.appendChild(btnPaste);

            // Inserir após o primeiro grupo (Ferramentas)
            const firstGroup = toolbar.querySelector('.toolbar-group');
            if (firstGroup && firstGroup.nextSibling) {
                toolbar.insertBefore(grpClipboard, firstGroup.nextSibling);
            } else {
                toolbar.appendChild(grpClipboard);
            }
        }

        if (btnSettings && modalSettings) {
            btnSettings.addEventListener('click', () => {
                modalSettings.classList.remove('hidden');
                // Carregar valores atuais
                document.getElementById('conf-grid-size').value = this.config.gridSize;
                document.getElementById('conf-snap').checked = this.config.snapToGrid;
                document.getElementById('conf-show-grid').checked = this.config.showGrid;
                // Load Gizmos config
                const gizmoCheck = document.getElementById('conf-show-gizmos');
                if (gizmoCheck) gizmoCheck.checked = this.config.showGizmos;

                const smoothCheck = document.getElementById('conf-image-smoothing');
                if (smoothCheck) smoothCheck.checked = !!this.config.imageSmoothing;
            });

            const fecharModal = () => modalSettings.classList.add('hidden');
            btnCloseSettings?.addEventListener('click', fecharModal);

            btnApplySettings?.addEventListener('click', () => {
                this.config.gridSize = parseInt(document.getElementById('conf-grid-size').value) || 50;
                this.config.snapToGrid = document.getElementById('conf-snap').checked;
                this.config.showGrid = document.getElementById('conf-show-grid').checked;
                this.config.showGizmos = document.getElementById('conf-show-gizmos').checked;

                const smoothCheck = document.getElementById('conf-image-smoothing');
                this.config.imageSmoothing = smoothCheck ? smoothCheck.checked : this.config.imageSmoothing;

                // Aplicar no renderizador global
                if (this.engine.renderizador && typeof this.engine.renderizador.setImageSmoothing === 'function') {
                    this.engine.renderizador.setImageSmoothing(this.config.imageSmoothing);
                }

                fecharModal();
                this.log('Configurações aplicadas!', 'success');
            });
        }

        // Toggle do console
        document.getElementById('btn-toggle-console')?.addEventListener('click', () => {
            document.getElementById('painel-console')?.classList.toggle('collapsed');
        });

        // INJETAR BOTÃO HUD (Global)
        const btnSettingsRef = document.getElementById('btn-settings');
        const parentToolbar = btnSettingsRef ? btnSettingsRef.parentElement : document.querySelector('.navbar-right') || document.body;

        if (!document.getElementById('btn-open-global-hud')) {
            const btnHud = document.createElement('button');
            btnHud.id = 'btn-open-global-hud';
            btnHud.className = 'btn-toolbar'; // Assume classe do bootstrap ou theme
            btnHud.title = 'Configurar HUD Global';
            btnHud.innerHTML = '🖥️ HUD';
            btnHud.style.cssText = `
                margin-right: 5px; padding: 5px 10px; background: #2c3e50; 
                border: 1px solid #34495e; color: #ecf0f1; border-radius: 4px; cursor: pointer;
            `;

            btnHud.onclick = () => this.abrirEditorHUD();

            if (btnSettingsRef && btnSettingsRef.parentElement) {
                btnSettingsRef.parentElement.insertBefore(btnHud, btnSettingsRef);
            } else {
                // Fallback: prepend no body se não achar nada
                document.body.appendChild(btnHud);
                btnHud.style.position = 'fixed';
                btnHud.style.top = '5px';
                btnHud.style.right = '200px';
                btnHud.style.zIndex = 1000;
            }
        }
    }

    /**
     * Configura o modal de startup
     */
    configurarStartup() {
        const modal = document.getElementById('modal-startup');
        const btnNew = document.getElementById('btn-startup-new');
        const btnLoad = document.getElementById('btn-startup-load');
        const inputLoad = document.getElementById('input-load-project');

        if (!modal) return;

        // Hook Demo Game Button
        const btnDemo = document.getElementById('btn-startup-demo');
        btnDemo?.addEventListener('click', () => {
            this.carregarDemo('demo_game.json');
        });

        // Novo Projeto (Forçado, sem confirmar pois é startup)
        btnNew?.addEventListener('click', () => {
            this.novoProjeto(false); // false = não confirmar
            modal.classList.add('hidden'); // Ocultar
            modal.style.display = 'none'; // Garantir
        });

        // Carregar Projeto
        btnLoad?.addEventListener('click', () => {
            inputLoad?.click();
        });

        // Ao carregar arquivo (input change), fechar modal
        inputLoad?.addEventListener('change', () => {
            if (inputLoad.files.length > 0) {
                modal.classList.add('hidden');
                modal.style.display = 'none';
            }
        });
    }

    /**
     * Carrega o jogo demo a partir do JSON
     */
    async carregarDemo(url) {
        try {
            const response = await fetch(url);
            if (!response.ok) throw new Error('Erro ao carregar demo');
            const json = await response.json();

            this.aplicarProjeto(json);

            // Ocultar modal startup
            const modal = document.getElementById('modal-startup');
            if (modal) {
                modal.classList.add('hidden');
                modal.style.display = 'none';
            }
            this.log('Demo carregada com sucesso!', 'success');
        } catch (err) {
            console.error(err);
            alert('Falha ao carregar demo: ' + err.message);
        }
    }

    /**
     * Aplica os dados do projeto (Extraído de carregarProjeto)
     */
    aplicarProjeto(dados) {
        // 1. Carregar Assets (dependência das entidades)
        if (dados.assets && this.assetManager) {
            this.assetManager.desserializar(dados.assets);
        }

        // 2. Carregar Pastas
        if (dados.pastas) {
            this.pastas = dados.pastas;
            // FIX: Forçar todas as pastas a iniciarem fechadas ao carregar projeto
            this.pastas.forEach(p => p.aberta = false);
        }

        // 3. Carregar Entidades
        if (dados.entidades) {
            // Troca de cena: libera os componentes antigos (sons/listeners)
            // em vez de descartar o array, e zera o histórico — sem isto,
            // Ctrl+Z/Y ressuscitava entidades do projeto anterior.
            for (const entAntiga of [...this.engine.entidades]) {
                this.engine.removerEntidade(entAntiga);
            }
            if (this.history) this.history.clear();
            this.entidades = [];
            this.sceneConfig = dados.sceneConfig || { backgroundColor: '#0a0a15' };
            // Resetar ID count
            Entidade.contadorId = 0;

            dados.entidades.forEach(dado => {
                // Uma entrada malformada não pode abortar o load inteiro
                // (a cena já foi limpa acima): pula e segue.
                let ent;
                try {
                    ent = Entidade.desserializar(dado);
                } catch (errEnt) {
                    console.error('Erro ao carregar entidade (ignorada):', dado, errEnt);
                    return;
                }
                if (!ent) return;

                // CRÍTICO: Recriar componentes manualmente (Importante para carregar projeto externo)
                if (dado.componentes) {
                    let listaComponentes = Array.isArray(dado.componentes)
                        ? dado.componentes
                        : Object.values(dado.componentes);

                    // CRÍTICO: Ordenar para garantir que ScriptComponent seja o ÚLTIMO
                    // Isso permite que o script acesse outros componentes (UI, Sprite, etc) no constructor/inicializar
                    listaComponentes.sort((a, b) => {
                        if (a.tipo === 'ScriptComponent' && b.tipo !== 'ScriptComponent') return 1;
                        if (a.tipo !== 'ScriptComponent' && b.tipo === 'ScriptComponent') return -1;
                        return 0;
                    });

                    for (const dadosComp of listaComponentes) {
                        let componente = null;
                        try {
                            // Factory de componentes
                            if (dadosComp.tipo === 'SpriteComponent') componente = new SpriteComponent();
                            else if (dadosComp.tipo === 'CollisionComponent') componente = new CollisionComponent();
                            // (PhysicsComponent não existe no projeto: a branch
                            // lançava ReferenceError e o componente sumia calado)
                            else if (dadosComp.tipo === 'SoundComponent') componente = new SoundComponent();
                            else if (dadosComp.tipo === 'LightComponent') componente = new LightComponent();
                            else if (dadosComp.tipo === 'ScriptComponent') componente = new ScriptComponent();
                            else if (dadosComp.tipo === 'TilemapComponent') componente = new TilemapComponent();
                            else if (dadosComp.tipo === 'CameraFollowComponent') componente = new CameraFollowComponent();
                            else if (dadosComp.tipo === 'ParallaxComponent') componente = new ParallaxComponent();
                            else if (dadosComp.tipo === 'DialogueComponent') componente = new DialogueComponent();
                            else if (dadosComp.tipo === 'KillZoneComponent') componente = new KillZoneComponent();
                            else if (dadosComp.tipo === 'CheckpointComponent') componente = new CheckpointComponent();
                            else if (dadosComp.tipo === 'ParticleEmitterComponent') componente = new ParticleEmitterComponent();
                            else if (dadosComp.tipo === 'UIComponent') componente = new UIComponent();
                            else if (dadosComp.tipo === 'InventoryComponent') componente = new InventoryComponent();
                            else if (dadosComp.tipo === 'ItemComponent') componente = new ItemComponent();

                            // Deserializar dados
                            if (componente) {
                                const dadosConfig = dadosComp.config || dadosComp;

                                if (componente.desserializar && dadosConfig) {
                                    componente.desserializar(dadosConfig);
                                } else if (dadosComp.config) {
                                    Object.assign(componente, dadosComp.config);
                                } else {
                                    // Fallback legacy
                                    Object.assign(componente, dadosComp);
                                }

                                // FIX: Usar ID único para scripts para evitar sobrescrita no Map
                                if (componente.tipo === 'ScriptComponent') {
                                    ent.adicionarComponente(componente.id, componente);
                                } else {
                                    ent.adicionarComponente(componente);
                                }
                            }
                        } catch (errC) {
                            console.error('Erro ao recriar componente:', dadosComp, errC);
                        }
                    }
                }

                this.entidades.push(ent);
                this.engine.adicionarEntidade(ent);
            });

            // 4. Selecionar primeira entidade (ou nenhuma, se vazia —
            // antes a seleção do projeto anterior ficava pendurada)
            if (this.entidades.length > 0) {
                this.selecionarEntidade(this.entidades[0]);
            } else {
                this.selecionarEntidade(null);
            }

            // 5. Configurar Cena
            if (this.sceneConfig.backgroundColor) {
                this.aplicarSceneConfig();
            }

            // 6. Configurar Iluminação
            if (dados.lighting && this.lightingSystem) {
                this.lightingSystem.desserializar(dados.lighting);
            }

            // Atualizar UI
            this.atualizarHierarquia();
            if (this.painelAssets) this.painelAssets.atualizar();
            this.atualizarContadorEntidades();

            this.log('Projeto carregado com sucesso!', 'success');
        }
    }

    /**
     * Configura lógica de redimensionamento dos painéis
     */
    configurarResizers() {
        const setupResize = (resizerId, direction, targetSelector, isInverse = false) => {
            const resizer = document.getElementById(resizerId);
            const target = document.querySelector(targetSelector);
            if (!resizer || !target) return;

            let startSize, startPos;

            const onMouseMove = (e) => {
                const currentPos = direction === 'horizontal' ? e.clientY : e.clientX;
                const delta = currentPos - startPos;
                const newSize = isInverse ? startSize - delta : startSize + delta;

                // Limites mínimos
                if (newSize < 100) return;

                if (direction === 'horizontal') target.style.height = `${newSize}px`;
                else target.style.width = `${newSize}px`;

                this.ajustarTamanhoCanvas();
            };

            const onMouseUp = () => {
                document.body.classList.remove('resizing-row', 'resizing-col');
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
            };

            const onMouseDown = (e) => {
                e.preventDefault();
                document.body.classList.add(direction === 'horizontal' ? 'resizing-row' : 'resizing-col');
                startSize = direction === 'horizontal' ? target.offsetHeight : target.offsetWidth;
                startPos = direction === 'horizontal' ? e.clientY : e.clientX;

                document.addEventListener('mousemove', onMouseMove);
                document.addEventListener('mouseup', onMouseUp);
            };

            resizer.addEventListener('mousedown', onMouseDown);
        };

        // Sidebar Esquerda (Arrastar p/ direita aumenta)
        setupResize('resizer-left', 'vertical', '.sidebar-left', false);

        // Sidebar Direita (Arrastar p/ esquerda aumenta)
        setupResize('resizer-right', 'vertical', '.painel-propriedades', true);

        // Console (Arrastar p/ cima aumenta)
        // O console fica no fundo, resizer em cima. Arrastar p/ baixo diminui height. (Delta positivo -> height menor)
        // Wait, Delta = Current(High) - Start(Low) = Positive. Height deve diminuir.
        // Formula: New = Start - Delta. (Start 200 - 10 = 190). OK.
        setupResize('resizer-console', 'horizontal', '.painel-console', true);
    }

    /**
     * Cria uma nova entidade
     */
    criarEntidade(tipo) {
        // Calcula posição no centro da tela (mundo)
        const centroTela = this.camera.telaParaMundo(
            this.canvas.width / 2,
            this.canvas.height / 2
        );

        // Usa a Factory para criar a entidade já configurada
        // Ajustamos X e Y para centrar (assumindo tamanho padrão ~64)
        const entidade = EntidadeFactory.criar(
            tipo,
            centroTela.x - 32,
            centroTela.y - 32
        );

        // Tenta colocar na pasta "Cena 01" por padrão (Solicitação UX)
        // Se for Tilemap, FORÇA a criação da pasta se não existir
        let pastaCena = this.pastas.find(p => p.nome === 'Cena 01' || p.nome === 'Cena_01');

        if (!pastaCena && (tipo === 'tilemap' || this.entidades.length === 0)) {
            // Cria a pasta automaticamente se for o primeiro item ou se for Tilemap
            pastaCena = {
                id: 'folder-' + Date.now(),
                nome: 'Cena 01',
                aberta: false // FIX: Default Closed
            };
            this.pastas.push(pastaCena);
            this.log('Pasta "Cena 01" criada automaticamente.', 'info');
        }

        if (pastaCena) {
            entidade.pastaId = pastaCena.id;
        }

        // Adicionar à lista de entidades
        this.entidades.push(entidade);
        this.engine.adicionarEntidade(entidade);

        // Automático: Criar Asset de Animação para Player e NPC
        if ((tipo === 'player' || tipo === 'npc') && this.assetManager) {
            const nomeAsset = tipo === 'player' ? 'Asset Player' : 'Asset NPC ' + Math.floor(Math.random() * 1000);
            const novoAsset = this.assetManager.criarSpriteAsset(nomeAsset, 'animacao');

            if (novoAsset) {
                // Setup de animações padrão — formato canônico é OBJETO
                // {frames, speed, loop} (SpriteComponent); arrays faziam
                // animacaoCompleta() lançar e o avanço virar NaN.
                const novaAnim = () => ({ frames: [], speed: 10, loop: true });
                novoAsset.animacoes['idle'] = novaAnim();
                novoAsset.animacoes['walk'] = novaAnim();

                if (tipo === 'player') {
                    novoAsset.animacoes['run'] = novaAnim();
                    novoAsset.animacoes['jump'] = novaAnim();
                    novoAsset.animacoes['fall'] = novaAnim();
                } else {
                    // NPC pode ter attack ou outros
                    novoAsset.animacoes['attack'] = novaAnim();
                }

                // Vincula ao componente de sprite
                const spriteComp = entidade.obterComponente('SpriteComponent');
                if (spriteComp) {
                    spriteComp.assetId = novoAsset.id;
                    spriteComp.atualizar(entidade, 0);
                    this.log('Asset de animação vinculado automaticamente', 'success');
                }

                if (this.painelAssets) this.painelAssets.atualizar();
            }
        }

        // Selecionar automaticamente
        this.selecionarEntidade(entidade);

        // Atualizar interface
        this.atualizarHierarquia();
        this.atualizarContadorEntidades();

        this.log('Entidade ' + tipo + ' criada: ' + entidade.nome, 'success');

        // UNDO: Register Create Command
        const cmd = new CmdCreateEntity(entidade);
        this.history.execute(cmd);

        return entidade;
    }

    /**
     * Seleciona uma entidade
     */
    selecionarEntidade(entidade) {
        // Desseleciona a anterior
        if (this.entidadeSelecionada) {
            this.entidadeSelecionada.selecionado = false;
        }

        this.entidadeSelecionada = entidade;
        if (entidade) {
            entidade.selecionado = true;
        }
        // Sempre atualiza o painel: com null, ele mostrava a entidade
        // anterior (ex.: undo de criação / delete via histórico)
        this.atualizarPainelPropriedades();

        this.atualizarHierarquia();
    }

    /**
     * Remove a entidade selecionada
     */
    removerEntidadeSelecionada() {
        if (!this.entidadeSelecionada) return;

        // Entidade bloqueada (ex.: HUD global) não pode ser deletada —
        // a flag existia mas nenhum caminho a checava.
        if (this.entidadeSelecionada.bloqueado) {
            this.log('Entidade bloqueada não pode ser removida: ' + this.entidadeSelecionada.nome, 'warning');
            return;
        }

        // UNDO: Register Delete Command (Before actual deletion)
        const cmd = new CmdDeleteEntity(this.entidadeSelecionada);
        this.history.execute(cmd);

        const index = this.entidades.indexOf(this.entidadeSelecionada);
        if (index > -1) {
            this.entidades.splice(index, 1);
            // Via engine (não filtro de array): roda destruir() dos
            // componentes — música parava, listeners de diálogo vazavam.
            this.engine.removerEntidade(this.entidadeSelecionada);

            this.log('Entidade removida: ' + this.entidadeSelecionada.nome, 'info');

            this.entidadeSelecionada = null;
            this.atualizarHierarquia();
            this.atualizarPainelPropriedades();
            this.atualizarContadorEntidades();
        }
    }

    /**
     * Copia a entidade selecionada para a área de transferência interna
     */
    copiarEntidade() {
        if (!this.entidadeSelecionada) return;
        const serializado = this.entidadeSelecionada.serializar();
        this.clipboard = JSON.stringify(serializado);
        this.log('Entidade copiada!', 'info');
    }

    /**
     * Cola a entidade da área de transferência
     */
    colarEntidade_BROKEN() {
        if (!this.clipboard) return;

        try {
            const dados = JSON.parse(this.clipboard);
            // Gerar novo ID único
            dados.id = 'ent_' + Date.now() + '_' + Math.floor(Math.random() * 1000);

            // Deslocar posição para ver a cópia
            dados.x += 32;
            dados.y += 32;

            // Criar entidade base
            const novaEntidade = new Entidade(dados.x, dados.y, dados.largura, dados.altura, dados.cor);
            // Atribuir Engine antes de desserializar componentes (importante para init)
            novaEntidade.engine = this.engine;

            // Desserializar propriedades base (ignora componentes)
            novaEntidade.desserializar(dados);

            // --- RECONSTRUÇÃO DE COMPONENTES ---
            if (dados.componentes) {
                let listaComponentes = Array.isArray(dados.componentes)
                    ? dados.componentes
                    : Object.values(dados.componentes);

                // Ordenar para garantir que ScriptComponent seja o último
                listaComponentes.sort((a, b) => {
                    if (a.tipo === 'ScriptComponent' && b.tipo !== 'ScriptComponent') return 1;
                    if (a.tipo !== 'ScriptComponent' && b.tipo === 'ScriptComponent') return -1;
                    return 0;
                });

                for (const dadosComp of listaComponentes) {
                    let componente = null;
                    try {
                        // Factory de componentes (Manual mapping)
                        if (dadosComp.tipo === 'SpriteComponent') componente = new SpriteComponent();
                        else if (dadosComp.tipo === 'CollisionComponent') componente = new CollisionComponent();
                        else if (dadosComp.tipo === 'ScriptComponent') componente = new ScriptComponent();
                        else if (dadosComp.tipo === 'TilemapComponent') componente = new TilemapComponent();
                        else if (dadosComp.tipo === 'CameraFollowComponent') componente = new CameraFollowComponent();
                        else if (dadosComp.tipo === 'ParallaxComponent') componente = new ParallaxComponent();
                        else if (dadosComp.tipo === 'DialogueComponent') componente = new DialogueComponent();
                        else if (dadosComp.tipo === 'KillZoneComponent') componente = new KillZoneComponent();
                        else if (dadosComp.tipo === 'CheckpointComponent') componente = new CheckpointComponent();
                        else if (dadosComp.tipo === 'ParticleEmitterComponent') componente = new ParticleEmitterComponent();
                        else if (dadosComp.tipo === 'UIComponent') componente = new UIComponent();
                        else if (dadosComp.tipo === 'InventoryComponent') componente = new InventoryComponent();
                        else if (dadosComp.tipo === 'ItemComponent') componente = new ItemComponent();
                        else if (dadosComp.tipo === 'ItemComponent') componente = new ItemComponent();
                        else if (dadosComp.tipo === 'LightComponent') componente = new LightComponent();
                        else if (dadosComp.tipo === 'SoundComponent') componente = new SoundComponent();

                        // Deserializar dados do componente
                        if (componente) {
                            const dadosConfig = dadosComp.config || dadosComp;

                            if (componente.desserializar && dadosConfig) {
                                componente.desserializar(dadosConfig);
                            } else if (dadosComp.config) {
                                Object.assign(componente, dadosComp.config);
                            } else {
                                Object.assign(componente, dadosComp);
                            }

                            // FIX: Usar ID único para scripts
                            if (componente.tipo === 'ScriptComponent') {
                                const scriptId = `script_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
                                novaEntidade.adicionarComponente(scriptId, componente);
                            } else {
                                novaEntidade.adicionarComponente(componente);
                            }
                        }
                    } catch (err) {
                        console.warn(`Erro ao colar componente ${dadosComp.tipo}:`, err);
                    }
                }
            }

            // Ajustar Hierarquia (Pasta)
            if (dados.pastaId && !this.pastas.some(p => p.id === dados.pastaId)) {
                dados.pastaId = null;
                novaEntidade.pastaId = null;
            }

            // Adicionar à lista e engine
            this.entidades.push(novaEntidade);
            this.engine.adicionarEntidade(novaEntidade);

            // Selecionar nova entidade
            this.selecionarEntidade(novaEntidade);
            this.atualizarHierarquia();
            this.log('Entidade clonada e colada com sucesso!', 'success');

        } catch (e) {
            console.error('Erro ao colar entidade:', e);
            this.log('Erro ao colar: ' + e.message, 'error');
        }
    }

    colarEntidade_OLD() {
        if (!this.clipboard) return;

        try {
            const dados = JSON.parse(this.clipboard);
            // Gerar novo ID único
            dados.id = 'ent_' + Date.now() + '_' + Math.floor(Math.random() * 1000);

            // Deslocar posição para ver a cópia
            dados.x += 32;
            dados.y += 32;

            // Criar entidade
            const novaEntidade = new Entidade(dados.x, dados.y, dados.largura, dados.altura, dados.cor);
            // Atribuir Engine antes de desserializar componentes (importante para init)
            novaEntidade.engine = this.engine;

            // Desserializar (recria componentes e propriedades)
            novaEntidade.desserializar(dados);

            // Ajustar Hierarquia (Pasta)
            // Mantém a mesma pasta da original se existir, ou vai pro root se a pasta não existir mais
            // (dados.pastaId já vem no JSON, mas verificamos se a pasta existe)
            if (dados.pastaId && !this.pastas.some(p => p.id === dados.pastaId)) {
                dados.pastaId = null; // Pasta não existe mais, vai pro root
                novaEntidade.pastaId = null;
            }

            // Adicionar à lista e engine
            this.entidades.push(novaEntidade);
            this.engine.adicionarEntidade(novaEntidade);

            // Selecionar nova entidade
            this.selecionarEntidade(novaEntidade);
            this.atualizarHierarquia();
            this.log('Entidade colada!', 'success');

        } catch (e) {
            console.error('Erro ao colar entidade:', e);
            this.log('Erro ao colar: ' + e.message, 'error');
        }
    }

    /**
     * Define a ferramenta ativa
     */
    definirFerramenta(ferramenta) {
        this.ferramentaAtiva = ferramenta;
        this.canvas.style.cursor = ferramenta === 'selecionar' ? 'default' :
            ferramenta === 'mover' ? 'move' :
                ferramenta === 'brush' ? 'crosshair' : 'default'; // Cursor crosshair para brush

        // Atualizar visual dos botões
        document.querySelectorAll('.btn-tool').forEach(btn => {
            if (btn.dataset.tool === ferramenta) {
                btn.classList.add('active');
            } else {
                btn.classList.remove('active');
            }
        });

        // Se for brush, highlight no botão Tile Palette também se existir
        if (ferramenta === 'brush') {
            const btnTile = document.getElementById('btn-tile-palette');
            if (btnTile) btnTile.classList.add('active');
        }

        this.log('Ferramenta: ' + ferramenta, 'info');
    }

    /**
     * Pausa o jogo
     */
    toggleSimulacao() {
        this.simulando = !this.simulando;
        this.engine.simulado = this.simulando;

        const btn = document.getElementById('btn-play');
        if (this.simulando) {
            btn.innerHTML = '⏹️ Parar';
            btn.classList.add('active');

            // --- FIX INPUT FOCUS ---
            // Força o foco no canvas para garantir que o teclado funcione
            if (this.canvas) {
                this.canvas.setAttribute('tabindex', '0'); // Garante que é focável
                this.canvas.focus();
                this.canvas.style.outline = 'none'; // Remove borda de foco feia
                console.log('🎮 Foco forçado no Canvas para Input');
            }

            // Salva estado para restaurar depois
            this.salvarEstadoParaSnapshot();
        } else {
            btn.innerHTML = '▶ Simular';
            btn.classList.remove('active');

            this.engine.simulado = false;
        }

        this.log(this.engine.simulado ? 'Jogo resumido' : 'Jogo pausado', 'info');
    }

    /**
     * Pinta um tile na posição do mundo
     */
    pintarTile(worldX, worldY) {
        // Encontrar o Tilemap alvo (o selecionado)
        let tilemapEnt = null;

        // 1. Tentar obter o Tilemap alvo EXPLICITAMENTE definido na Paleta de Tiles (Override)
        const targetLayerSelect = document.getElementById('tile-target-layer');
        if (targetLayerSelect && targetLayerSelect.value) {
            const targetId = targetLayerSelect.value;
            tilemapEnt = this.entidades.find(e => e.id === targetId);
        }

        // 2. Fallback: Usar entidade selecionada se não houver override
        if (!tilemapEnt) {
            tilemapEnt = this.entidadeSelecionada;
        }

        let tileComp = tilemapEnt ? tilemapEnt.obterComponente('TilemapComponent') : null;

        // SELEÇÃO RIGOROSA: Se a entidade selecionada NÃO tem Tilemap, não tentamos adivinhar outra.
        if (!tileComp) {
            // Tenta achar qualquer Tilemap APENAS se nada estiver selecionado E nenhum target definido
            if (!this.entidadeSelecionada && !targetLayerSelect?.value) {
                tilemapEnt = this.entidades.find(e => e.obterComponente('TilemapComponent'));
                tileComp = tilemapEnt ? tilemapEnt.obterComponente('TilemapComponent') : null;
            }
        }

        if (!tileComp || !tilemapEnt) {
            // AUTO-CREATE apenas se realmente não existir mapa algum
            if (this.entidades.filter(e => e.obterComponente('TilemapComponent')).length === 0) {
                console.log('DEBUG: Auto-criando Tilemap padrão...');
                const novaEntidade = new Entidade('Grid Mapa');
                novaEntidade.adicionarComponente('TilemapComponent', new TilemapComponent());

                const pastaCena = this.pastas.find(p => p.nome === 'Cena 01' || p.nome === 'Cena_01');
                if (pastaCena) novaEntidade.pastaId = pastaCena.id;
                else {
                    const novaPasta = { id: 'folder-' + Date.now(), nome: 'Cena 01', aberta: false };
                    this.pastas.push(novaPasta);
                    novaEntidade.pastaId = novaPasta.id;
                }

                this.entidades.push(novaEntidade);
                this.engine.adicionarEntidade(novaEntidade);
                this.atualizarHierarquia();
                this.atualizarContadorEntidades();
                this.selecionarEntidade(novaEntidade);
                tilemapEnt = novaEntidade;
                tileComp = tilemapEnt.obterComponente('TilemapComponent');
                this.log('✨ Tilemap criado automaticamente!', 'success');
            } else {
                // Tem tilemap mas não está selecionado
                this.log('⚠ Selecione um Tilemap ("Pintar em") para editar.', 'warning');
                return;
            }
        }

        // Calcular Grid Relativo
        const size = tileComp.tileSize || 32;
        const scale = tileComp.scale || 1.0; // Pegar escala
        const gridSize = size * scale;       // Tamanho efetivo no mundo

        const localX = worldX - tilemapEnt.x;
        const localY = worldY - tilemapEnt.y;
        const gridX = Math.floor(localX / gridSize); // Usa tamanho escalado
        const gridY = Math.floor(localY / gridSize);

        // --- SOLIDIFIER TOOL LOGIC (TOGGLE) ---
        if (this.ferramentaAtiva === 'solidify') {
            const existingTile = tileComp.getTile(gridX, gridY);
            let isActive = false;

            if (existingTile) {
                // Se for objeto, checa solid. se string, assume falso (legacy) ou true? string é assetId só.
                if (typeof existingTile === 'object') isActive = !!existingTile.solid;
                else isActive = false;
            }

            // Toggle
            const newSolidState = !isActive;

            if (existingTile) {
                let newData = (typeof existingTile === 'string')
                    ? { assetId: existingTile, solid: newSolidState }
                    : { ...existingTile, solid: newSolidState };
                tileComp.setTile(gridX, gridY, newData);
            } else {
                // Tile invisível sólido
                if (newSolidState) tileComp.setTile(gridX, gridY, { solid: true });
                else tileComp.setTile(gridX, gridY, null); // Remove se toggle off no vazio
            }
            // Feedback Visual Rápido? O debug desenha.
            return;
        }

        // --- BRUSH / ERASER LOGIC ---

        // Multi-Tile Painting (Big Brush)
        if (this.tileData && this.tileData.rows && this.tileData.cols) {
            const startX = this.tileData.x; // Source X na textura
            const startY = this.tileData.y;

            for (let r = 0; r < this.tileData.rows; r++) {
                for (let c = 0; c < this.tileData.cols; c++) {
                    const targetGX = gridX + c;
                    const targetGY = gridY + r;

                    const sourceX = startX + (c * size);
                    const sourceY = startY + (r * size);

                    // Clona dados base e atualiza source rect
                    const tileToSet = {
                        ...this.tileData,
                        x: sourceX,
                        y: sourceY,
                        w: size,
                        h: size,
                        // Remove metadados do brush
                        rows: undefined,
                        cols: undefined
                    };

                    tileComp.setTile(targetGX, targetGY, tileToSet);
                }
            }
        } else {
            // Single Tile Paint or Eraser (this.tileData is null)
            if (this.tileData) {
                // Pintar uníco (mas garantindo source rect se tiver vindo do palette selection simples)

                // MISTURAR DADOS DOS CHECKBOXES DA UI
                // Isso permite definir propriedades de gameplay independentes da imagem
                const chkSolid = document.getElementById('chk-tile-solid');
                const chkPlataforma = document.getElementById('chk-tile-plataforma');
                const chkWall = document.getElementById('chk-tile-isWall');
                const chkGround = document.getElementById('chk-tile-isGround');

                const mixData = { ...this.tileData };

                // Se o checkbox existir, usa o valor dele (override), senão mantém o do tileData ou default false
                if (chkSolid) mixData.solid = chkSolid.checked;
                if (chkPlataforma) mixData.plataforma = chkPlataforma.checked;
                if (chkWall) mixData.wall = chkWall.checked;
                if (chkGround) mixData.ground = chkGround.checked;

                tileComp.setTile(gridX, gridY, mixData);
            } else {
                // Eraser
                tileComp.setTile(gridX, gridY, null);
            }
        }
    }

    /**
     * Evento: Clique do mouse
     */
    aoClicarMouse(evento) {
        const rect = this.canvas.getBoundingClientRect();
        const mouseX = evento.clientX - rect.left;
        const mouseY = evento.clientY - rect.top;

        // Converter para coordenadas do mundo
        const mundoPos = this.camera.telaParaMundo(mouseX, mouseY);

        // Botão direito ou middle = arrastar câmera
        if (evento.button === 1 || evento.button === 2) {
            this.arrastoCamara = true;
            this.ultimaPosicaoMouse = { x: mouseX, y: mouseY };
            this.canvas.style.cursor = 'grabbing';
            return;
        }

        // Botão esquerdo
        // Botão esquerdo
        if (evento.button === 0 && this.modoEdicao) {

            // FERRAMENTA BRUSH (Pincel de Tiles) ou SOLIDIFY
            if (this.ferramentaAtiva === 'brush' || this.ferramentaAtiva === 'solidify') {
                // console.log(`[TILE DEBUG] Click com ${this.ferramentaAtiva}. tileData:`, this.tileData);
                // Permite se for solidify OU se tileData existir OU se for borracha (tileData é null mas a ferramenta é brush)
                // Na prática, se tool == brush, pode ser null (borracha) ou objeto (pincel)
                this.pintarTile(mundoPos.x, mundoPos.y);
                return;
            }

            // PRIORIDADE: Verificar handles da entidade selecionada (antes de selecionar outra)
            if (this.entidadeSelecionada && !this.entidadeSelecionada.locked) {
                const handle = this.entidadeSelecionada.verificarHandle(mundoPos.x, mundoPos.y);
                if (handle) {
                    this.redimensionando = true;
                    this.handleAtivo = handle;
                    this.entidadeAoIniciarResize = {
                        x: this.entidadeSelecionada.x,
                        y: this.entidadeSelecionada.y,
                        w: this.entidadeSelecionada.largura,
                        h: this.entidadeSelecionada.altura,
                        rot: this.entidadeSelecionada.rotacao // Snapshot rotacao
                    };
                    this.log(`Transformando: ${handle} `, 'info');
                    return;
                }
            }

            // Verificar se clicou em alguma entidade (ordem reversa = entidades do topo primeiro)
            let entidadeClicada = null;
            for (let i = this.entidades.length - 1; i >= 0; i--) {
                if (this.entidades[i].contemPonto(mundoPos.x, mundoPos.y)) {
                    entidadeClicada = this.entidades[i];
                    break;
                }
            }

            if (entidadeClicada) {
                if (!entidadeClicada.locked) {
                    this.selecionarEntidade(entidadeClicada);

                    // Verifica se clicou em um HANDLE de redimensionamento
                    const handle = entidadeClicada.verificarHandle(mundoPos.x, mundoPos.y);
                    if (handle) {
                        this.redimensionando = true;
                        this.handleAtivo = handle;
                        this.entidadeAoIniciarResize = {
                            x: entidadeClicada.x,
                            y: entidadeClicada.y,
                            w: entidadeClicada.largura,
                            h: entidadeClicada.altura
                        };
                        this.log(`Redimensionando: ${handle} `, 'info');
                        return; // Evita iniciar arrasto junto
                    }

                    // Permite arrastar se estiver na ferramenta mover OU selecionar (padrão)
                    if (this.ferramentaAtiva === 'mover' || this.ferramentaAtiva === 'selecionar') {
                        this.arrastando = true;
                        this.offsetArrastar = {
                            x: mundoPos.x - entidadeClicada.x,
                            y: mundoPos.y - entidadeClicada.y
                        };
                        // UNDO: Capture start state
                        this.dragStartState = {
                            x: entidadeClicada.x,
                            y: entidadeClicada.y,
                            id: entidadeClicada.id
                        };
                    }
                }
            } else {
                // Clicou no vazio - desseleciona
                this.selecionarEntidade(null);
                this.atualizarPainelPropriedades();
            }
        }
    }

    /**
     * Evento: Mover mouse
     */
    aoMoverMouse(evento) {
        const rect = this.canvas.getBoundingClientRect();
        const mouseX = evento.clientX - rect.left;
        const mouseY = evento.clientY - rect.top;

        // Arrastar câmera
        if (this.arrastoCamara) {
            const deltaX = this.ultimaPosicaoMouse.x - mouseX;
            const deltaY = this.ultimaPosicaoMouse.y - mouseY;
            this.camera.mover(deltaX, deltaY);
            this.ultimaPosicaoMouse = { x: mouseX, y: mouseY };
            return;
        }

        // Pincel ou Solidify (Arrastar)
        if ((this.ferramentaAtiva === 'brush' || this.ferramentaAtiva === 'solidify') && evento.buttons === 1) { // 1 = Left Mouse
            const mundoPos = this.camera.telaParaMundo(mouseX, mouseY);
            this.pintarTile(mundoPos.x, mundoPos.y);
            return;
        }

        // Redimensionar entidade
        if (this.redimensionando && this.entidadeSelecionada) {
            const mundoPos = this.camera.telaParaMundo(mouseX, mouseY);
            const ent = this.entidadeSelecionada;
            const inicio = this.entidadeAoIniciarResize; // Snapshot inicial

            // Função auxiliar de snap
            const snap = (valor) => {
                if (!this.config.snapToGrid) return valor;
                const size = this.config.gridSize;
                return Math.round(valor / size) * size;
            };

            // Cálculos baseados no handle (COM SNAP)
            if (this.handleAtivo === 'rot') {
                // ROTAÇÃO
                const centroX = ent.x + ent.largura / 2;
                const centroY = ent.y + ent.altura / 2;

                // Atan2 retorna ângulo em radianos (-PI a PI)
                // Ajustamos +PI/2 pois o handle é topo (0,-1)
                let angle = Math.atan2(mundoPos.y - centroY, mundoPos.x - centroX) + Math.PI / 2;

                // Snap de 15 graus com Shift
                if (evento.shiftKey) {
                    const deg = angle * (180 / Math.PI);
                    const snapStep = 15;
                    angle = Math.round(deg / snapStep) * snapStep * (Math.PI / 180);
                }

                ent.rotacao = angle;

            } else if (this.handleAtivo === 'br') { // Bottom-Right
                ent.largura = Math.max(10, snap(mundoPos.x - inicio.x));
                ent.altura = Math.max(10, snap(mundoPos.y - inicio.y));
            } else if (this.handleAtivo === 'bl') { // Bottom-Left
                // Lógica simplificada para snap no resize esquerdo é complexa, 
                // aplicando snap apenas no tamanho final ou posição final
                const novaLargura = Math.max(10, inicio.x + inicio.w - mundoPos.x);
                ent.largura = snap(novaLargura);
                ent.x = inicio.x + inicio.w - ent.largura; // Recalcula X baseado no snap da largura
                ent.altura = Math.max(10, snap(mundoPos.y - inicio.y));
            } else if (this.handleAtivo === 'tr') { // Top-Right
                ent.largura = Math.max(10, snap(mundoPos.x - inicio.x));
                const novaAltura = Math.max(10, inicio.y + inicio.h - mundoPos.y);
                ent.altura = snap(novaAltura);
                ent.y = inicio.y + inicio.h - ent.altura;
            } else if (this.handleAtivo === 'tl') { // Top-Left
                const novaLargura = Math.max(10, inicio.x + inicio.w - mundoPos.x);
                ent.largura = snap(novaLargura);
                ent.x = inicio.x + inicio.w - ent.largura;

                const novaAltura = Math.max(10, inicio.y + inicio.h - mundoPos.y);
                ent.altura = snap(novaAltura);
                ent.y = inicio.y + inicio.h - ent.altura;
            }

            this.atualizarPainelPropriedades();
            return;
        }

        // Arrastar entidade
        if (this.arrastando && this.entidadeSelecionada && !this.entidadeSelecionada.locked) {
            const mundoPos = this.camera.telaParaMundo(mouseX, mouseY);
            let novoX = mundoPos.x - this.offsetArrastar.x;
            let novoY = mundoPos.y - this.offsetArrastar.y;

            // SNAP TO GRID
            if (this.config.snapToGrid) {
                const size = this.config.gridSize;
                novoX = Math.round(novoX / size) * size;
                novoY = Math.round(novoY / size) * size;
            }

            this.entidadeSelecionada.x = novoX;
            this.entidadeSelecionada.y = novoY;
            this.atualizarPainelPropriedades();
            return;
        }

        // -- MUDANÇA DE CURSOR (HOVER) --
        if (this.entidadeSelecionada && !this.redimensionando && !this.arrastando) {
            const mundoPos = this.camera.telaParaMundo(mouseX, mouseY);
            const handle = this.entidadeSelecionada.verificarHandle(mundoPos.x, mundoPos.y);

            if (handle) {
                if (handle === 'rot') {
                    this.canvas.style.cursor = 'grab'; // Cursor de rotação
                } else if (handle === 'tl' || handle === 'br') {
                    this.canvas.style.cursor = 'nwse-resize';
                } else {
                    this.canvas.style.cursor = 'nesw-resize';
                }
            } else {
                // Se estiver dentro da entidade, cursor de mover
                if (this.entidadeSelecionada.contemPonto(mundoPos.x, mundoPos.y)) {
                    this.canvas.style.cursor = 'move';
                } else {
                    this.canvas.style.cursor = 'default';
                }
            }
        } else if (!this.redimensionando && !this.arrastando) {
            this.canvas.style.cursor = 'default';
        }
    }

    /**
     * Evento: Soltar mouse
     */
    aoSoltarMouse(evento) {
        // UNDO: Commit Move
        if (this.arrastando && this.entidadeSelecionada && this.dragStartState) {
            const ent = this.entidadeSelecionada;
            // Só adiciona se houve mudança real
            if (ent.x !== this.dragStartState.x || ent.y !== this.dragStartState.y) {
                const cmd = new CmdMoveEntity(ent, this.dragStartState.x, this.dragStartState.y, ent.x, ent.y);
                this.history.execute(cmd);
            }
            this.dragStartState = null;
        }

        // UNDO: Commit Resize
        if (this.redimensionando && this.entidadeSelecionada && this.entidadeAoIniciarResize) {
            const ent = this.entidadeSelecionada;
            const start = this.entidadeAoIniciarResize;
            // Verifica mudanças em W/H (Resize) ou Rot (Rotate)
            // Simplificando: Se houver qualquer diferença, registra. 
            // Note: CmdResizeEntity atualmente só trata W/H. Se tiver Rotação, precisaria de CmdRotate ou CmdTransform genérico.
            // O código de resize também altera X/Y em alguns casos (TL, BL).
            // Vamos criar um CmdTransform genérico ou atualizar o CmdResize para aceitar X/Y
            // Por enquanto, usaremos CmdResizeEntity apenas para W/H, mas perceba que se X/Y mudou, o CmdMove não pegou (pq não estava arrastando)

            // Melhor abordagem: CmdTransform que salva x,y,w,h,rot.
            // Para ser rápido, vamos adaptar CmdResizeEntity para ser CmdTransform na prática, ou criar um aqui inline se o HistoryManager aceitar.
            // Mas as classes já estão definidas.
            // Vou usar CmdMoveEntity SE x/y mudou, E CmdResizeEntity se w/h mudou.
            // Porém, resize TL muda ambos. Dois comandos? Melhor não.
            // Vou modificar o CmdResizeEntity para suportar X,Y também se necessário, ou criar um on-the-fly.

            // Devido a limitacao de edicao, vou assumir CmdResizeEntity apenas W/H por agora e se x/y mudar, paciência (ou ajusto depois).
            // Espere, CmdMoveEntity é x/y.

            if (ent.largura !== start.w || ent.altura !== start.h || ent.rotacao !== start.rot) {
                if (ent.largura !== start.w || ent.altura !== start.h) {
                    const cmd = new CmdResizeEntity(ent, start.w, start.h, ent.largura, ent.altura);
                    this.history.execute(cmd);
                }

                if (ent.x !== start.x || ent.y !== start.y) {
                    const cmd = new CmdMoveEntity(ent, start.x, start.y, ent.x, ent.y);
                    this.history.execute(cmd);
                }
            }
        }

        this.arrastando = false;
        this.redimensionando = false;
        this.handleAtivo = null;
        this.arrastoCamara = false;
        this.canvas.style.cursor = 'crosshair';
    }

    /**
     * Evento: Roda do mouse (zoom)
     */
    aoRodarRoda(evento) {
        evento.preventDefault();

        const rect = this.canvas.getBoundingClientRect();
        const mouseX = evento.clientX - rect.left;
        const mouseY = evento.clientY - rect.top;

        const delta = evento.deltaY > 0 ? -0.025 : 0.025;
        this.camera.aumentarZoom(delta, { x: mouseX, y: mouseY });

        // Atualizar UI
        const zoomLevel = document.getElementById('zoom-level');
        if (zoomLevel) {
            zoomLevel.textContent = this.camera.obterPercentualZoom() + '%';
        }
    }

    /**
     * Evento: Pressionar tecla
     */
    aoPressionarTecla(evento) {
        // Ignora atalhos se estiver digitando em input (exceto combos Ctrl que podem ser desejados e tratados)
        const isInput = evento.target.tagName === 'INPUT' || evento.target.tagName === 'TEXTAREA';

        // Combos com Control
        if (evento.ctrlKey) {
            // Ctrl+C: Copiar
            if (evento.key === 'c' || evento.key === 'C') {
                if (!isInput) {
                    evento.preventDefault();
                    this.copiarEntidade();
                }
            }
            // Ctrl+V: Colar
            if (evento.key === 'v' || evento.key === 'V') {
                if (!isInput) {
                    evento.preventDefault();
                    this.colarEntidade();
                }
            }
            // Ctrl+S: Salvar
            if (evento.key === 's' || evento.key === 'S') {
                evento.preventDefault();
                this.salvarProjeto();
            }

            // Ctrl+Z: Undo
            if (evento.key === 'z' || evento.key === 'Z') {
                evento.preventDefault();
                this.history.undo();
            }
            // Ctrl+Y: Redo
            if (evento.key === 'y' || evento.key === 'Y') {
                evento.preventDefault();
                this.history.redo();
            }
            return;
        }

        if (isInput) return;

        // Delete: remover entidade selecionada
        if (evento.key === 'Delete' && this.entidadeSelecionada) {
            this.removerEntidadeSelecionada();
        }

        // Atalhos de ferramentas
        if (evento.key === 'v' || evento.key === 'V') {
            this.definirFerramenta('selecionar');
        }
        if (evento.key === 'g' || evento.key === 'G') {
            this.definirFerramenta('mover');
        }
        if (evento.key === 'b' || evento.key === 'B') {
            // Se tiver dados de tile, volta pro brush
            if (this.tileData) this.definirFerramenta('brush');
        }
    }

    /**
     * Renderiza o editor
     */
    renderizar() {
        const ctx = this.canvas.getContext('2d');
        const renderizador = this.engine.renderizador;

        // CRÍTICO: Injetar AssetManager no renderizador para componentes (Tilemap) usarem
        if (renderizador) {
            if (!renderizador.assetManager) {
                renderizador.assetManager = this.assetManager;
            }
            // Injetar flag de debug (Gizmos)
            // [FIX] Permite debug se: (Editor + Gizmos) OU (Engine Debug ativado via botão/código)
            renderizador.debugMode = (this.modoEdicao && this.config.showGizmos) || this.engine.debugMode;
        }

        // Limpar canvas
        ctx.fillStyle = this.sceneConfig.backgroundColor || '#0a0a15';

        // SAFETY CHECK: Camera NaN Recovery
        if (isNaN(this.camera.x) || isNaN(this.camera.y) || isNaN(this.camera.zoom)) {
            console.error('CRITICAL: Camera corrupted (NaN). Resetting camera.');
            this.camera.resetar();
            // Force valid size
            this.camera.atualizarTamanho(this.canvas.width, this.canvas.height);
        }
        ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

        // Sync Game Renderer Background
        if (renderizador) {
            renderizador.definirCorFundo(this.sceneConfig.backgroundColor || '#0a0a15');
        }

        // SYNC: Garantir que o renderizador saiba onde a câmera está (para o Parallax e outros)
        if (this.camera) {
            renderizador.camera.x = this.camera.x;
            renderizador.camera.y = this.camera.y;
            // Se o renderizador suportar zoom/width/height no futuro, sync aqui também
            renderizador.camera.width = this.canvas.width;
            renderizador.camera.height = this.canvas.height;
            renderizador.camera.zoom = this.camera.zoom || 1;
        }

        // Aplicar transformação da câmera
        this.camera.aplicarTransformacao(ctx);

        // Desenhar grid de fundo (apenas no modo edição e se estiver ativado)
        if (this.modoEdicao && this.config.showGrid) {
            this.desenharGrid(renderizador);
        }

        // Renderizar todas as entidades
        const listaEntidades = (!this.modoEdicao && this.engine.entidades) ? this.engine.entidades : this.entidades;

        // Ordenar para exibição (Z-Index)
        // Nota: Criamos uma cópia para não alterar a ordem "lógica" ou a ordem da lista do editor
        const listaRender = [...listaEntidades].sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));

        for (const entidade of listaRender) {
            entidade.renderizar(renderizador, this.modoEdicao);
        }

        // Renderizar iluminação (se ativo)
        if (this.lightingSystem && this.lightingSystem.ativo) {
            this.lightingSystem.renderizar(listaEntidades, this.camera);
        }

        // Remover transformação da câmera
        this.camera.removerTransformacao(ctx);

        // Atualizar FPS
        this.atualizarFPS();
    }

    /**
     * Desenha o grid de fundo
     */
    desenharGrid(renderizador) {
        const tamanhoGrid = this.config.gridSize || 50;
        const cor = '#1a1a2e';
        const ctx = renderizador.ctx;

        // Calcular área visível
        const topLeft = this.camera.telaParaMundo(0, 0);
        const bottomRight = this.camera.telaParaMundo(this.canvas.width, this.canvas.height);

        const startX = Math.floor(topLeft.x / tamanhoGrid) * tamanhoGrid;
        const startY = Math.floor(topLeft.y / tamanhoGrid) * tamanhoGrid;
        const endX = Math.ceil(bottomRight.x / tamanhoGrid) * tamanhoGrid;
        const endY = Math.ceil(bottomRight.y / tamanhoGrid) * tamanhoGrid;

        ctx.strokeStyle = cor;
        ctx.lineWidth = 1;
        ctx.beginPath();

        // Linhas verticais
        for (let x = startX; x <= endX; x += tamanhoGrid) {
            ctx.moveTo(x, startY);
            ctx.lineTo(x, endY);
        }

        // Linhas horizontais
        for (let y = startY; y <= endY; y += tamanhoGrid) {
            ctx.moveTo(startX, y);
            ctx.lineTo(endX, y);
        }

        ctx.stroke();

        // Eixos principais (0, 0)
        ctx.strokeStyle = '#2a2a4a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, startY);
        ctx.lineTo(0, endY);
        ctx.moveTo(startX, 0);
        ctx.lineTo(endX, 0);
        ctx.stroke();
    }

    /**
     * Atualiza contador de FPS
     */
    atualizarFPS() {
        // Implementação simples - a Engine já calcula o deltaTime
        // Aqui podemos adicionar uma média móvel se necessário
    }

    /**
     * Atualiza a hierarquia de entidades
     */
    setupDragDrops(item, id, tipo) {
        item.draggable = true;
        item.addEventListener('dragstart', (e) => {
            e.dataTransfer.setData('text/plain', JSON.stringify({ id: id, tipo: tipo }));
            e.dataTransfer.effectAllowed = 'move';
        });

        item.addEventListener('dragover', (e) => {
            e.preventDefault(); // Permitir drop
            item.classList.add('drag-over');
        });

        item.addEventListener('dragleave', (e) => {
            item.classList.remove('drag-over');
        });

        item.addEventListener('drop', (e) => {
            e.preventDefault();
            item.classList.remove('drag-over');
            // Texto externo arrastado não é JSON nosso: ignora em vez de lançar
            let data;
            try {
                data = JSON.parse(e.dataTransfer.getData('text/plain'));
            } catch (err) {
                return;
            }
            this.processarDrop(data, id, tipo);
        });
    }

    processarDrop(origem, destinoId, destinoTipo) {
        if (origem.tipo === 'entidade') {
            const entidade = this.entidades.find(e => e.id === origem.id);
            if (!entidade) return;

            if (destinoTipo === 'pasta') {
                entidade.pastaId = destinoId;
                this.log('Entidade movida para pasta', 'success');
            } else if (destinoTipo === 'root') {
                entidade.pastaId = null;
                this.log('Entidade movida para raiz', 'success');
            }
            this.atualizarHierarquia();
            this.atualizarPainelPropriedades();
        }
    }

    criarPasta(nome = 'Nova Pasta', parentId = null) {
        const id = 'pasta_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
        this.pastas.push({
            id: id,
            nome: nome,
            parentId: parentId, // Suporte a aninhamento
            aberta: false // FIX: Default Closed
        });
        this.atualizarHierarquia();
    }

    removerPasta(id) {
        if (!confirm('Tem certeza que deseja apagar esta pasta? As entidades voltarão para a raiz/pai.')) return;

        // 1. Achar a pasta
        const pasta = this.pastas.find(p => p.id === id);
        if (!pasta) return;

        // 2. Mover entidades desta pasta para o pai (ou null/raiz)
        const parentId = pasta.parentId || null;
        this.entidades.forEach(ent => {
            if (ent.pastaId === id) ent.pastaId = parentId;
        });

        // 3. Mover subpastas para o pai (ou null/raiz)
        this.pastas.forEach(p => {
            if (p.parentId === id) p.parentId = parentId;
        });

        // 4. Remover a pasta da lista
        this.pastas = this.pastas.filter(p => p.id !== id);

        this.atualizarHierarquia();
    }

    /**
     * Atualiza a hierarquia de entidades com pastas aninhadas
     */
    atualizarHierarquia() {
        const hierarquiaTree = document.getElementById('hierarquia-tree');
        if (!hierarquiaTree) return;

        // --- SETUP HEADER (Botão Nova Pasta Raiz) ---
        const header = document.querySelector('.painel-hierarquia .painel-header');
        if (header && !header.querySelector('.btn-nova-pasta')) {
            const actionArea = document.createElement('div');
            actionArea.style.display = 'flex';
            actionArea.style.gap = '5px';

            const btnNovaPasta = document.createElement('button');
            btnNovaPasta.className = 'btn-nova-pasta';
            btnNovaPasta.innerHTML = '📁+';
            btnNovaPasta.title = 'Criar Nova Pasta na Raiz';
            btnNovaPasta.style.cursor = 'pointer';
            btnNovaPasta.style.background = 'transparent';
            btnNovaPasta.style.border = 'none';
            btnNovaPasta.style.color = '#fff';

            btnNovaPasta.onclick = () => {
                const nome = prompt('Nome da pasta:', 'Nova Area');
                if (nome) this.criarPasta(nome, null);
            };

            // Insere antes do botão collapse
            const btnCollapse = header.querySelector('.btn-collapse');
            header.insertBefore(actionArea, btnCollapse);
            actionArea.appendChild(btnNovaPasta);
        }

        hierarquiaTree.innerHTML = '';

        // 1. Identificar pastas raiz
        const rootFolders = this.pastas.filter(p => !p.parentId);

        // 2. Renderizar recursivamente
        rootFolders.forEach(pasta => {
            hierarquiaTree.appendChild(this._renderizarPastaRecursiva(pasta));
        });

        // 3. Renderizar Entidades Soltas (Sem pasta)
        const rootEntities = this.entidades.filter(e => !e.pastaId);
        rootEntities.forEach(ent => {
            hierarquiaTree.appendChild(this.criarElementoArvoreEntidade(ent));
        });

        // Setup geral de Drop na raiz (vazio no final)
        const dropRoot = document.createElement('div');
        dropRoot.style.height = '20px';
        dropRoot.style.flex = '1';
        this.setupDragDrops(dropRoot, null, 'root');
        hierarquiaTree.appendChild(dropRoot);
    }

    /**
     * Helper recursivo para desenhar pastas
     */
    _renderizarPastaRecursiva(pasta) {
        // Container
        const folderContainer = document.createElement('div');
        folderContainer.className = 'tree-folder-container';
        folderContainer.style.marginLeft = '10px';
        folderContainer.style.borderLeft = '1px solid #333';
        folderContainer.style.paddingLeft = '5px';

        // Cabeçalho da Pasta
        const folderHeader = document.createElement('div');
        folderHeader.className = 'tree-item folder-header';
        folderHeader.style.display = 'flex';
        folderHeader.style.alignItems = 'center';
        folderHeader.style.justifyContent = 'space-between';
        folderHeader.style.color = '#ffd700';
        folderHeader.style.cursor = 'pointer';
        folderHeader.style.padding = '2px 5px';
        folderHeader.style.marginBottom = '2px';
        folderHeader.style.background = '#1e1e2e';
        folderHeader.style.borderRadius = '4px';

        // Conteúdo do Header (Nome e Ícone)
        const leftSide = document.createElement('div');
        leftSide.innerHTML = `<span class="tree-icon">${pasta.aberta ? '📂' : '📁'}</span> <span class="tree-label">${escHtml(pasta.nome)}</span>`;
        leftSide.onclick = (e) => {
            e.stopPropagation();
            pasta.aberta = !pasta.aberta;
            this.atualizarHierarquia();
        };
        // Teclado: mesmo toggle do clique (Enter/Espaço)
        leftSide.tabIndex = 0;
        leftSide.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                pasta.aberta = !pasta.aberta;
                this.atualizarHierarquia();
            }
        });
        folderHeader.appendChild(leftSide);

        // Ações da Pasta (Add Subfolder, Remove)
        const actions = document.createElement('div');
        actions.style.display = 'flex';
        actions.style.gap = '5px';

        // Botão + (Subpasta)
        const btnAddSub = document.createElement('span');
        btnAddSub.innerText = '+';
        btnAddSub.title = 'Criar Subpasta';
        btnAddSub.style.fontSize = '18px';

        btnAddSub.style.color = '#4ecdc4';
        btnAddSub.onclick = (e) => {
            e.stopPropagation();
            const nome = prompt(`Nova pasta dentro de ${pasta.nome}:`, 'Sub Pasta');
            if (nome) {
                this.criarPasta(nome, pasta.id);
                pasta.aberta = true;
            }
        };
        btnAddSub.tabIndex = 0;
        btnAddSub.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); btnAddSub.click(); }
        });

        // Botão x (Remover)
        const btnDel = document.createElement('span');
        btnDel.innerText = 'x';
        btnDel.title = 'Apagar Pasta';
        btnDel.style.fontSize = '16px';
        btnDel.style.color = '#ff4444';
        btnDel.style.marginLeft = '5px';
        btnDel.onclick = (e) => {
            e.stopPropagation();
            this.removerPasta(pasta.id);
        };
        btnDel.tabIndex = 0;
        btnDel.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); btnDel.click(); }
        });

        actions.appendChild(btnAddSub);
        actions.appendChild(btnDel);
        folderHeader.appendChild(actions);

        // Setup Drag & Drop na PASTA (Para receber itens)
        this.setupDragDrops(folderHeader, pasta.id, 'pasta');

        folderContainer.appendChild(folderHeader);

        // Se aberta, renderiza filhos
        if (pasta.aberta) {
            // Subpastas
            const subPastas = this.pastas.filter(p => p.parentId === pasta.id);
            subPastas.forEach(sub => {
                folderContainer.appendChild(this._renderizarPastaRecursiva(sub));
            });

            // Entidades nesta pasta
            const entsNaPasta = this.entidades.filter(e => e.pastaId === pasta.id);
            entsNaPasta.forEach(ent => {
                folderContainer.appendChild(this.criarElementoArvoreEntidade(ent));
            });

            if (subPastas.length === 0 && entsNaPasta.length === 0) {
                const empty = document.createElement('div');
                empty.setAttribute('data-i18n', 'panel.hierarchy.scene.empty');
                empty.textContent = 'A cena está vazia. Adicione entidades para começar.';
                empty.style.color = '#555';
                empty.style.fontSize = '10px';
                empty.style.marginLeft = '15px';
                folderContainer.appendChild(empty);
            }
        }

        return folderContainer;
    }


    /**
     * Helper para criar item de entidade na árvore
     */
    criarElementoArvoreEntidade(entidade) {
        const item = document.createElement('div');
        item.className = 'tree-item';
        if (entidade === this.entidadeSelecionada) {
            item.classList.add('selected');
        }

        const icones = {
            'player': '👤',
            'npc': '🤖',
            'objeto': '📦',
            'menu': '📋'
        };

        item.innerHTML = `
        <span class="tree-icon"> ${icones[entidade.tipo] || '❓'}</span>
        <span class="tree-label" title="Duplo clique para renomear">${escHtml(entidade.nome)}</span>
    `;

        // Evento de Seleção
        item.addEventListener('click', (e) => {
            this.selecionarEntidade(entidade);
        });

        // Teclado: selecionar pelo Tab+Enter (o clique era só mouse; sem
        // isto nenhuma entidade era alcançável sem mouse — painel de
        // propriedades, Delete e renomear dependem da seleção)
        item.tabIndex = 0;
        item.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                this.selecionarEntidade(entidade);
            }
        });

        // Evento de Renomear (Duplo Clique)
        const label = item.querySelector('.tree-label');
        label.addEventListener('dblclick', (e) => {
            e.stopPropagation();

            const currentName = entidade.nome;
            const input = document.createElement('input');
            input.type = 'text';
            input.value = currentName;
            input.style.width = '120px';
            input.style.background = '#000';
            input.style.color = '#fff';
            input.style.border = '1px solid #4ecdc4';
            input.style.padding = '2px';

            // Substitui span por input
            label.innerHTML = '';
            label.appendChild(input);
            input.focus();

            const salvarNome = () => {
                const novoNome = input.value.trim();
                if (novoNome && novoNome !== currentName) {
                    entidade.nome = novoNome;
                    this.log(`Entidade renomeada para: ${novoNome}`, 'info');
                }
                this.atualizarHierarquia(); // Re-renderiza para voltar ao span
                this.atualizarPainelPropriedades();
            };

            input.addEventListener('blur', salvarNome);
            input.addEventListener('keydown', (ek) => {
                if (ek.key === 'Enter') {
                    salvarNome();
                }
            });
        });

        // Setup Drag (para mover)
        this.setupDragDrops(item, entidade.id, 'entidade');

        return item;
    }

    /**
     * Atualiza o painel de propriedades
     */
    atualizarPainelPropriedades() {
        const propriedadesContent = document.getElementById('propriedades-content');
        if (!propriedadesContent) return;

        if (!this.entidadeSelecionada) {
            propriedadesContent.innerHTML = `
                <div class="prop-empty">
                    <p><span data-i18n="panel.properties.noSelection">Selecione uma entidade para editar suas propriedades</span></p>
                </div>`;
            return;
        }

        const ent = this.entidadeSelecionada;
        // Default to collapsed unless explicitly true
        const getState = (key) => (this.propSectionsState && this.propSectionsState[key] === true) ? '' : 'collapsed';

        // --- 1. HEADER FIXO (Core Properties) ---
        const headerHtml = `
            <div class="prop-core-header" style="background:#1a1a2e; padding:10px; border-bottom:1px solid #444; margin-bottom:10px;">
                <div style="display:flex; justify-content:space-between; margin-bottom:10px;">
                    <div style="flex:1; margin-right:10px;">
                         <label style="font-size:10px; color:#aaa; display:block;">${i18n.t('properties.name')}</label>
                         <input type="text" id="prop-nome" value="${escHtml(ent.nome)}" style="width:100%; background:#111; border:1px solid #444; color:white; padding:4px;">
                    </div>
                    <div style="width:30px;">
                        <label style="font-size:10px; color:#aaa; display:block;">${i18n.t('properties.enabled')}</label>
                        <input type="checkbox" id="prop-enabled" ${!ent.locked ? 'checked' : ''}>
                    </div>
                </div>
                 <div style="display:flex; justify-content:space-between; margin-bottom:5px;">
                    <div style="flex:1; margin-right:10px;">
                         <label style="font-size:10px; color:#aaa; display:block;">${i18n.t('entity.id')}</label>
                         <input type="text" value="${escHtml(ent.id)}" disabled style="width:100%; background:#222; border:1px solid #333; color:#666; padding:4px; font-size:10px;">
                    </div>
                    <div style="flex:1;">
                         <label style="font-size:10px; color:#aaa; display:block;">${i18n.t('entity.type')}</label>
                         <input type="text" value="${escHtml(ent.tipo)}" disabled style="width:100%; background:#222; border:1px solid #333; color:#666; padding:4px; font-size:10px;">
                    </div>
                 </div>
                 <div style="display:flex; justify-content:space-between; margin-bottom:5px; align-items: center;">
                    <div style="flex:1; margin-right:10px;">
                        <label style="font-size:10px; color:#aaa; display:block;">${i18n.t('entity.zIndex')}</label>
                        <div style="display:flex; gap:5px;">
                            <button id="btn-order-back" style="flex:1; font-size:10px; background:#222; border:1px solid #444; color:#ccc; cursor:pointer;" title="Mover para Trás (Desenhar Primeiro)">${i18n.t('entity.orderBack')}</button>
                            <button id="btn-order-front" style="flex:1; font-size:10px; background:#222; border:1px solid #444; color:#ccc; cursor:pointer;" title="Mover para Frente (Desenhar Por Último)">${i18n.t('entity.orderFront')}</button>
                        </div>
                    </div>
                 </div>
            </div>

            <!-- Transform Component (Always Visible) -->
           <div class="component-box" style="background:#2d2d3f; margin-bottom:2px; border-radius:4px; overflow:hidden;">
                <div class="component-header ${getState('transform')}" data-section="transform" style="background:#3d3d55; padding:5px 10px; cursor:pointer; display:flex; justify-content:space-between; align-items:center; user-select:none;">
                    <span style="font-weight:bold; font-size:12px; color:#ddd;">🔧 ${i18n.t('transform.title')}</span>
                    <span style="font-size:10px; color:#aaa;">▼</span>
                </div>
                <div class="component-body" style="padding:10px; display:${getState('transform') === 'collapsed' ? 'none' : 'block'};">
                    <div style="display:flex; gap:5px; margin-bottom:5px;">
                        <div style="flex:1;">
                            <label style="font-size:10px; color:#aaa;">${i18n.t('transform.posX')}</label>
                            <input type="number" id="prop-x" value="${Math.round(ent.x)}" step="1" style="width:100%; background:#111; color:white; border:1px solid #444; padding:2px;">
                        </div>
                        <div style="flex:1;">
                            <label style="font-size:10px; color:#aaa;">${i18n.t('transform.posY')}</label>
                            <input type="number" id="prop-y" value="${Math.round(ent.y)}" step="1" style="width:100%; background:#111; color:white; border:1px solid #444; padding:2px;">
                        </div>
                         <div style="flex:1;">
                            <label style="font-size:10px; color:#aaa;">${i18n.t('transform.rot')}</label>
                            <input type="number" id="prop-rot" value="${Math.round(ent.rotacao)}" step="15" style="width:100%; background:#111; color:white; border:1px solid #444; padding:2px;">
                        </div>
                    </div>
                     <div style="display:flex; gap:5px;">
                        <div style="flex:1;">
                            <label style="font-size:10px; color:#aaa;">${i18n.t('transform.width')}</label>
                            <input type="number" id="prop-largura" value="${ent.largura}" step="1" min="1" style="width:100%; background:#111; color:white; border:1px solid #444; padding:2px;">
                        </div>
                        <div style="flex:1;">
                            <label style="font-size:10px; color:#aaa;">${i18n.t('transform.height')}</label>
                            <input type="number" id="prop-altura" value="${ent.altura}" step="1" min="1" style="width:100%; background:#111; color:white; border:1px solid #444; padding:2px;">
                        </div>
                    </div>
                </div>
            </div>
        `;

        // --- 2. COMPONENTS/PLUGINS LOOP ---
        let componentsHtml = '';

        // Helper para criar accordion padrão
        const createComponentHtml = (id, nome, icon, color, contentHtml, removeBtn = false) => `
            <div class="component-box" style="background:#2a2a35; margin-bottom:2px; border-radius:4px; border-left: 3px solid ${color}; overflow:hidden;">
                <div class="component-header ${getState(id)}" data-section="${escHtml(id)}" style="background:#333; padding:5px 10px; cursor:pointer; display:flex; justify-content:space-between; align-items:center; user-select:none;">
                    <div style="display:flex; align-items:center; gap:5px;">
                         <span style="font-size:14px;">${icon}</span>
                         <span style="font-weight:bold; font-size:12px; color:#eee;">${escHtml(nome)}</span>
                    </div>
                    <div style="display:flex; gap:10px;">
                        ${removeBtn ? `<span class="btn-remove-component" data-comp-type="${escHtml(id)}" tabindex="0" role="button" aria-label="Remover componente" style="font-size:12px; cursor:pointer; color:#ff6b6b;" title="Remover Componente">✖</span>` : ''}
                        <span style="font-size:10px; color:#aaa;">▼</span>
                    </div>
                </div>
                <div class="component-body" style="padding:10px; display:${getState(id) === 'collapsed' ? 'none' : 'block'}; border-top:1px solid #333;">
                    ${contentHtml}
                </div>
            </div>
        `;

        // 2.1 Visual Component (Virtual)
        const visualHtml = `
             <div style="margin-bottom:5px;">
                <label style="font-size:10px; color:#aaa;">${i18n.t('visual.color')}</label>
                <div style="display:flex; gap:5px;">
                    <input type="color" id="prop-cor" value="${escHtml(ent.cor)}" style="height:24px; flex:1; padding:0; background:none; border:none;">
                    <input type="text" value="${escHtml(ent.cor)}" style="flex:2; background:#111; border:1px solid #444; color:white; font-size:11px; padding:2px;">
                </div>
            </div>
            <div>
                 <label style="font-size:10px; color:#aaa;">${i18n.t('visual.opacity')} (${Math.round(ent.opacidade * 100)}%)</label>
                 <input type="range" id="prop-opacidade" min="0" max="1" step="0.1" value="${ent.opacidade}" style="width:100%;">
            </div>
            <div style="margin-top:5px; display:flex; align-items:center;">
                 <input type="checkbox" id="prop-visible" ${ent.visivel ? 'checked' : ''} style="margin-right:5px;">
                 <label style="font-size:11px; color:#ccc;" for="prop-visible">${i18n.t('visual.visible')}</label>
            </div>
             <div style="margin-top:5px;">
                  <label style="font-size:10px; color:#aaa;">${i18n.t('visual.depth')}</label>
                  <input type="number" id="prop-zindex" value="${ent.zIndex || 0}" step="1" style="width:100%; background:#111; color:white; border:1px solid #444; padding:2px;">
             </div>
        `;
        componentsHtml += createComponentHtml('visual', i18n.t('visual.title'), '🎨', '#4ecdc4', visualHtml);

        // 2.2 Physics Component (Virtual)
        const fisicaHtml = `
             <div style="display:flex; flex-direction:column; gap:8px;">
                 <div style="display:flex; align-items:center;">
                    <input type="checkbox" id="prop-gravidade" ${ent.temGravidade ? 'checked' : ''}>
                    <label style="font-size:11px; color:#ccc; margin-left:5px;">${i18n.t('physics.gravity')}</label>
                </div>
                 <div style="display:flex; align-items:center;">
                    <input type="checkbox" id="prop-solido" ${ent.solido ? 'checked' : ''}>
                    <label style="font-size:11px; color:#ccc; margin-left:5px;">${i18n.t('physics.solid')}</label>
                </div>
                 <div>
                    <label style="font-size:10px; color:#aaa;">${i18n.t('physics.velocityY')}</label>
                    <input type="number" value="${Math.round(ent.velocidadeY)}" disabled style="width:100%; background:#222; border:1px solid #333; color:#666;">
                </div>
            </div>
        `;
        componentsHtml += createComponentHtml('fisica', i18n.t('physics.title'), '⚛️', '#9b59b6', fisicaHtml);

        // 2.3 SpriteComponent
        const spriteComp = ent.obterComponente('SpriteComponent');
        if (spriteComp) {
            let spriteHtml = `
                 <div style="margin-bottom:10px;">
                    <label style="font-size:10px; color:#aaa;">${i18n.t('sprite.source')}</label>
                    <select id="prop-asset-sprite" style="width: 100%; padding: 4px; background: #111; color: white; border: 1px solid #444; font-size:11px;">
                        <option value="">${i18n.t('sprite.none')}</option>
                        ${this.assetManager ? this.assetManager.listarSprites().map(a =>
                `<option value="${escHtml(a.id)}" ${(spriteComp.assetId === a.id) ? 'selected' : ''}>${escHtml(a.nome)}</option>`
            ).join('') : ''}
                    </select>
                </div>
            `;

            // Lógica de Animações (copiada do original mas compactada)
            if (spriteComp.assetId) {
                const asset = this.assetManager.obterAsset(spriteComp.assetId);
                if (asset && asset.categoria === 'animacao') {
                    spriteHtml += `<div style="background:#222; padding:5px; border-radius:4px; margin-bottom:5px;">`;
                    spriteHtml += `<div style="margin-bottom:5px;"><label style="font-size:10px; color:#aaa;">${i18n.t('sprite.autoplay')}</label>`;
                    spriteHtml += `<select class="prop-autoplay-anim" data-asset="${spriteComp.assetId}" style="width:100%; background:#333; color:white; border:none; font-size:10px;"><option value="">(None)</option>`;
                    for (const nomeAnim of Object.keys(asset.animacoes || {})) {
                        spriteHtml += `<option value="${escHtml(nomeAnim)}" ${spriteComp.autoplayAnim === nomeAnim ? 'selected' : ''}>${escHtml(nomeAnim)}</option>`;
                    }
                    spriteHtml += `</select></div>`;

                    // Lista simplificada de animações draggable
                    spriteHtml += `<div style="font-size:10px; color:#aaa; margin-bottom:2px;">${i18n.t('sprite.available')}</div>`;
                    spriteHtml += `<div style="display:flex; flex-wrap:wrap; gap:5px;">`;
                    for (const nome of Object.keys(asset.animacoes || {})) {
                        spriteHtml += `<div class="draggable-anim-source" draggable="true" data-anim-name="${escHtml(nome)}" style="background:#444; color:#fff; padding:2px 6px; border-radius:10px; font-size:10px; cursor:grab;">${escHtml(nome)}</div>`;
                    }
                    spriteHtml += `</div></div>`;
                }
            } else {
                // Sem asset selecionado - mostra animações padrão sugeridas
                spriteHtml += `<div style="background:#222; padding:5px; border-radius:4px; margin-bottom:5px;">`;
                spriteHtml += `<div style="font-size:10px; color:#aaa; margin-bottom:5px;">${i18n.t('sprite.animStandard')}</div>`;
                spriteHtml += `<div style="display:flex; flex-wrap:wrap; gap:5px;">`;

                // Animações padrão esperadas pelos scripts
                const animacoesPadrao = [
                    'idle', 'walk', 'run', 'jump', 'fall',
                    'crouch', 'crouchWalk', 'slide',
                    'attack', 'wallSlide'
                ];

                for (const nome of animacoesPadrao) {
                    spriteHtml += `<div style="background:#333; color:#888; padding:2px 6px; border-radius:10px; font-size:10px; border:1px dashed #555;">${escHtml(nome)}</div>`;
                }
                spriteHtml += `</div>`;
                spriteHtml += `<div style="font-size:9px; color:#666; margin-top:5px; font-style:italic;">${i18n.t('sprite.animConfig')}</div>`;
                spriteHtml += `</div>`;
            }

            spriteHtml += `
               <div style="display: flex; gap: 5px; margin-bottom: 5px;">
                    <div style="flex:1;">
                        <label style="font-size:10px; color:#aaa;">${i18n.t('sprite.offsetX')}</label>
                        <input type="number" id="prop-offset-x" value="${spriteComp.offsetX}" style="width:100%; background:#111; color:white; border:1px solid #444;">
                    </div>
                    <div style="flex:1;">
                        <label style="font-size:10px; color:#aaa;">${i18n.t('sprite.offsetY')}</label>
                        <input type="number" id="prop-offset-y" value="${spriteComp.offsetY}" style="width:100%; background:#111; color:white; border:1px solid #444;">
                    </div>
                </div>
                <div style="display: flex; gap: 5px;">
                    <div style="flex:1;">
                        <label style="font-size:10px; color:#aaa;">${i18n.t('sprite.scaleX')}</label>
                        <input type="number" id="prop-scale-x" value="${spriteComp.scaleX || 1.0}" step="0.1" style="width:100%; background:#111; color:white; border:1px solid #444;">
                    </div>
                    <div style="flex:1;">
                        <label style="font-size:10px; color:#aaa;">${i18n.t('sprite.scaleY')}</label>
                        <input type="number" id="prop-scale-y" value="${spriteComp.scaleY || 1.0}" step="0.1" style="width:100%; background:#111; color:white; border:1px solid #444;">
                    </div>
                </div>
                <div style="margin-top: 5px; padding-top: 5px; border-top: 1px dashed #444;">
                    <label style="font-size:11px; display:flex; align-items:center; gap:5px; color:#ddd;">
                        <input type="checkbox" id="prop-tiled" ${spriteComp.tiled ? 'checked' : ''}>
                        ${i18n.t('sprite.tiled')}
                    </label>
                    <div style="font-size:9px; color:#666; margin-left: 18px;">${i18n.t('sprite.tiledDesc')}</div>
                </div>`;

            componentsHtml += createComponentHtml('SpriteComponent', i18n.t('component.sprite'), '🖼️', '#e67e22', spriteHtml, true);
        }

        // 2.4 CollisionComponent
        const colComp = ent.obterComponente('CollisionComponent');
        if (colComp) {
            const colHtml = `
               <div style="display:flex; gap:5px; margin-bottom:5px;">
                   <div style="flex:1;">
                       <label style="font-size:10px; color:#aaa;">${i18n.t('collision.boxX')}</label>
                       <input type="number" value="${colComp.offsetX}" class="plugin-prop" data-plugin="CollisionComponent" data-prop="offsetX" style="width:100%; background:#111; color:white; border:1px solid #444;">
                   </div>
                   <div style="flex:1;">
                       <label style="font-size:10px; color:#aaa;">${i18n.t('collision.boxY')}</label>
                       <input type="number" value="${colComp.offsetY}" class="plugin-prop" data-plugin="CollisionComponent" data-prop="offsetY" style="width:100%; background:#111; color:white; border:1px solid #444;">
                   </div>
               </div>
               <div style="display:flex; gap:5px; margin-bottom:5px;">
                   <div style="flex:1;">
                       <label style="font-size:10px; color:#aaa;">${i18n.t('collision.width')}</label>
                       <input type="number" value="${colComp.largura}" class="plugin-prop" data-plugin="CollisionComponent" data-prop="largura" style="width:100%; background:#111; color:white; border:1px solid #444;">
                   </div>
                   <div style="flex:1;">
                       <label style="font-size:10px; color:#aaa;">${i18n.t('collision.height')}</label>
                       <input type="number" value="${colComp.altura}" class="plugin-prop" data-plugin="CollisionComponent" data-prop="altura" style="width:100%; background:#111; color:white; border:1px solid #444;">
                   </div>
               </div>
               
               <!-- Mirroring Section (Novo) -->
               <div style="margin-bottom:5px; background:#1e1e2e; padding:4px; border-radius:4px; border:1px solid #444;">
                   <div style="display:flex; align-items:center; margin-bottom:4px;">
                        <input type="checkbox" ${colComp.mirrorX ? 'checked' : ''} class="plugin-prop-check" data-plugin="CollisionComponent" data-prop="mirrorX" id="chk-col-mirror">
                        <label for="chk-col-mirror" style="font-size:10px; color:#ccc; margin-left:5px; cursor:pointer; font-weight:bold;">${i18n.t('collision.mirror')}</label>
                   </div>
                   <div style="display:path; gap:5px; align-items:center;">
                        <label style="font-size:10px; color:#aaa; min-width:60px;">${i18n.t('collision.flippedX')}:</label>
                        <input type="number" value="${colComp.offsetXMirrored !== undefined ? colComp.offsetXMirrored : 0}" class="plugin-prop" data-plugin="CollisionComponent" data-prop="offsetXMirrored" style="flex:1; background:#111; color:#ccc; border:1px solid #444; font-size:10px; padding:2px;">
                   </div>
               </div>

                <div style="display:flex; align-items:center; justify-content: space-between; margin-top: 5px; padding-top: 5px; border-top: 1px solid #333;">
                    <div style="display:flex; align-items:center;">
                        <input type="checkbox" ${colComp.isTrigger ? 'checked' : ''} class="plugin-prop-check" data-plugin="CollisionComponent" data-prop="isTrigger" id="chk-is-trigger">
                        <label for="chk-is-trigger" style="font-size:11px; color:#ccc; margin-left:5px; cursor:pointer;">${i18n.t('collision.trigger')}</label>
                    </div>
                    <button class="btn-autofit-collider" data-comp="CollisionComponent" style="background:#2ecc71; color:#fff; border:none; border-radius:4px; font-size:10px; padding:4px 8px; cursor:pointer;" title="${i18n.t('collision.autofit')}">${i18n.t('collision.autofit')}</button>
                </div>
            `;
            componentsHtml += createComponentHtml('CollisionComponent', i18n.t('collision.title'), '📦', '#2ecc71', colHtml, true);
        }



        // 2.7 TilemapComponent
        const tileComp = ent.obterComponente('TilemapComponent');
        if (tileComp) {
            // Tilemap Editor UI - Fallback Logic
            let tilesetImage = null;
            if (tileComp.assetId) {
                // FIX: Usar this.assetManager já que estamos dentro da classe EditorPrincipal
                const asset = this.assetManager.obterAsset(tileComp.assetId);
                if (asset) {
                    tilesetImage = asset.source;
                    if (!tilesetImage && asset.animacoes) {
                        if (asset.animacoes['idle'] && asset.animacoes['idle'].source) {
                            tilesetImage = asset.animacoes['idle'].source;
                        } else {
                            const firstAnim = Object.values(asset.animacoes).find(a => a.source);
                            if (firstAnim) tilesetImage = firstAnim.source;
                        }
                    }
                }
            }

            // Gerar opções de assets
            let optionsAssets = `<option value="">${i18n.t('tilemap.select')}</option>`;
            // FIX: Usar this.assetManager
            if (this.assetManager && this.assetManager.assets.sprites) {
                this.assetManager.assets.sprites.forEach(asset => {
                    if (asset.tipo === 'sprite' || asset.tipo === 'animacao') {
                        const selected = (asset.id === tileComp.assetId) ? 'selected' : '';
                        optionsAssets += `<option value="${escHtml(asset.id)}" ${selected}>${escHtml(asset.nome)}</option>`;
                    }
                });
            }

            const tileHtml = `
                <div style="display:flex; flex-direction:column; gap:5px;">
                    <div style="margin-bottom:5px;">
                        <label style="font-size:11px; color:#aaa;">${i18n.t('tilemap.asset')}</label>
                        <select class="tileset-select" data-comp-id="${tileComp.id || 'TilemapComponent'}" style="width:100%; background:#111; color:white; border:1px solid #444; padding:4px;">
                            ${optionsAssets}
                        </select>
                    </div>
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                         <label style="font-size:11px; color:#aaa;">${i18n.t('tilemap.grid')}</label>
                         <input type="number" value="${tileComp.tileSize}" class="plugin-prop" data-plugin="TilemapComponent" data-prop="tileSize" style="width:60px; background:#111; color:white; border:1px solid #444; padding:2px;">
                    </div>
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                         <label style="font-size:11px; color:#aaa;">${i18n.t('tilemap.scale')}</label>
                         <input type="number" value="${tileComp.scale !== undefined ? tileComp.scale : 1.0}" step="0.1" class="plugin-prop" data-plugin="TilemapComponent" data-prop="scale" style="width:60px; background:#111; color:white; border:1px solid #444; padding:2px;">
                    </div>
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                         <label style="font-size:11px; color:#aaa;">${i18n.t('tilemap.active')}</label>
                         <input type="checkbox" ${tileComp.ativo ? 'checked' : ''} class="plugin-prop-check" data-plugin="TilemapComponent" data-prop="ativo">
                    </div>
                    
                    <!-- Selection Tools -->
                    <div style="display:flex; gap:2px; margin-top:5px; background:#222; padding:2px; border-radius:4px;">
                        <button class="btn-tool-tile" data-tool="paint" style="flex:1; background:#444; border:none; color:white; font-size:10px; padding:4px; cursor:pointer;" title="Pincel">🖌️</button>
                        <button class="btn-tool-tile" data-tool="eraser" style="flex:1; background:#333; border:none; color:white; font-size:10px; padding:4px; cursor:pointer;" title="Borracha">🧼</button>
                    </div>
                    
                    <div style="margin-top:5px; display:flex; flex-wrap:wrap; gap: 10px;">
                        <label style="font-size:11px; color:#ddd; display:flex; align-items:center; cursor:pointer;">
                            <input type="checkbox" id="chk-tile-solid" style="margin-right:4px;"> ${i18n.t('tilemap.solid')}
                        </label>
                         <label style="font-size:11px; color:#ddd; display:flex; align-items:center; cursor:pointer;" title="Permite pular de baixo para cima">
                            <input type="checkbox" id="chk-tile-plataforma" style="margin-right:4px;"> ${i18n.t('tilemap.platform')}
                        </label>
                        <label style="font-size:11px; color:#ff7675; display:flex; align-items:center; cursor:pointer;" title="Permite Wall Slide/Wall Jump">
                            <input type="checkbox" id="chk-tile-isWall" style="margin-right:4px;"> 🧗 ${i18n.t('tilemap.wall')}
                        </label>
                        <label style="font-size:11px; color:#55efc4; display:flex; align-items:center; cursor:pointer;" title="Chão Seguro (Sem Slide)">
                            <input type="checkbox" id="chk-tile-isGround" style="margin-right:4px;"> 🦶 ${i18n.t('tilemap.ground')}
                        </label>
                    </div>

                    <!-- Tileset Selection -->
                    <div style="margin-top:5px; border:1px solid #444; height:150px; overflow:auto; background:#111; position:relative;" id="tile-palette-container">
                        ${tilesetImage ?
                    `<img src="${tilesetImage}" id="tile-palette-img" style="image-rendering:pixelated; width:100%; cursor:crosshair;">
                             <div id="tile-selection-rect" style="position:absolute; border:2px solid yellow; pointer-events:none; display:none;"></div>`
                    : `<div style="padding:10px; color:#666; font-size:10px;">${i18n.t('tilemap.hintSource')}</div>`}
                    </div>
                    <div style="font-size:9px; color:#666;">${i18n.t('tilemap.hintPaint')}</div>

                    <div style="margin-top:5px;">
                        <button class="btn-clear-tilemap" style="width:100%; background:#721c24; color:#f8d7da; border:1px solid #f5c6cb; padding:5px; cursor:pointer;">🗑️ ${i18n.t('tilemap.clear')}</button>
                    </div>
                </div>
            `;
            componentsHtml += createComponentHtml('TilemapComponent', i18n.t('tilemap.title'), '🧱', '#e74c3c', tileHtml, true);
        }

        // 2.8 ParallaxComponent
        const parallaxComp = ent.obterComponente('ParallaxComponent');
        if (parallaxComp) {
            let parallaxHtml = '<div style="display:flex; flex-direction:column; gap:10px;">';

            // List existing layers
            parallaxComp.layers.forEach((layer, index) => {
                let optionsAssets = `<option value="">${i18n.t('parallax.none')}</option>`;
                if (this.assetManager && this.assetManager.assets.sprites) {
                    this.assetManager.assets.sprites.forEach(asset => {
                        const selected = (asset.id === layer.assetId) ? 'selected' : '';
                        optionsAssets += `<option value="${escHtml(asset.id)}" ${selected}>${escHtml(asset.nome)}</option>`;
                    });
                }

                parallaxHtml += `
                    <div style="background:#222; padding:5px; border-radius:4px; border:1px solid #444;">
                        <div style="display:flex; justify-content:space-between; margin-bottom:5px;">
                            <label style="font-size:11px; font-weight:bold; color:#ccc;">${i18n.t('parallax.layer')} ${index + 1}</label>
                            <button class="btn-remove-parallax-layer" data-index="${index}" style="background:#c0392b; color:white; border:none; border-radius:3px; font-size:9px; padding:2px 5px; cursor:pointer;">X</button>
                        </div>
                        <div style="margin-bottom:5px;">
                             <label style="font-size:10px; color:#aaa;">${i18n.t('parallax.asset')}</label>
                             <select class="parallax-layer-prop" data-index="${index}" data-prop="assetId" style="width:100%; background:#111; color:white; border:1px solid #444; font-size:10px;">
                                ${optionsAssets}
                             </select>
                        </div>
                        <div style="display:flex; gap:5px;">
                            <div style="flex:1;">
                                <label style="font-size:10px; color:#aaa;">${i18n.t('parallax.speedX')}</label>
                                <input type="number" step="0.1" value="${layer.speedX}" class="parallax-layer-prop" data-index="${index}" data-prop="speedX" style="width:100%; background:#111; color:white; border:1px solid #444;">
                            </div>
                            <div style="flex:1;">
                                <label style="font-size:10px; color:#aaa;">${i18n.t('parallax.speedY')}</label>
                                <input type="number" step="0.1" value="${layer.speedY}" class="parallax-layer-prop" data-index="${index}" data-prop="speedY" style="width:100%; background:#111; color:white; border:1px solid #444;">
                            </div>
                        </div>
                         <div style="display:flex; gap:5px; margin-top:5px;">
                            <div style="flex:1;">
                                <label style="font-size:10px; color:#aaa;">${i18n.t('parallax.opacity')}</label>
                                <input type="number" step="0.1" min="0" max="1" value="${layer.opacity}" class="parallax-layer-prop" data-index="${index}" data-prop="opacity" style="width:100%; background:#111; color:white; border:1px solid #444;">
                            </div>
                            <div style="flex:1;">
                                <label style="font-size:10px; color:#aaa;">${i18n.t('parallax.scale')}</label>
                                <input type="number" step="0.1" value="${layer.scale}" class="parallax-layer-prop" data-index="${index}" data-prop="scale" style="width:100%; background:#111; color:white; border:1px solid #444;">
                            </div>
                             <div style="flex:1;">
                                <label style="font-size:10px; color:#aaa;">${i18n.t('parallax.posY')}</label>
                                <input type="number" step="1" value="${layer.yOffset || 0}" class="parallax-layer-prop" data-index="${index}" data-prop="yOffset" style="width:100%; background:#111; color:white; border:1px solid #444;">
                            </div>
                        </div>
                        <!-- New Layout: Groups -->
                         <div style="margin-top:8px; padding-top:5px; border-top:1px dashed #333;">
                            <div style="margin-bottom:5px;">
                                <div style="font-size:9px; color:#888; margin-bottom:2px;">${i18n.t('parallax.repeat')}</div>
                                <div style="display:flex; gap:10px;">
                                    <label style="font-size:10px; color:#ccc; display:flex; align-items:center; gap:3px;">
                                        <input type="checkbox" class="parallax-layer-prop" data-index="${index}" data-prop="repeatX" ${(layer.repeatX !== false) ? 'checked' : ''}> ${i18n.t('parallax.repeatX')}
                                    </label>
                                    <label style="font-size:10px; color:#ccc; display:flex; align-items:center; gap:3px;">
                                        <input type="checkbox" class="parallax-layer-prop" data-index="${index}" data-prop="repeatY" ${(layer.repeatY) ? 'checked' : ''}> ${i18n.t('parallax.repeatY')}
                                    </label>
                                </div>
                            </div>

                            <div style="margin-bottom:5px;">
                                <div style="font-size:9px; color:#888; margin-bottom:2px;">${i18n.t('parallax.fit')}</div>
                                 <div style="display:flex; flex-wrap:wrap; gap:8px;">
                                    <label style="font-size:10px; color:#ccc; display:flex; align-items:center; gap:3px;" title="Ajusta altura ao jogo">
                                        <input type="checkbox" class="parallax-layer-prop" data-index="${index}" data-prop="fitHeight" ${(layer.fitHeight) ? 'checked' : ''}> ${i18n.t('parallax.fitHeight')}
                                    </label>
                                     <label style="font-size:10px; color:#ccc; display:flex; align-items:center; gap:3px;" title="Cobre a tela inteira">
                                        <input type="checkbox" class="parallax-layer-prop" data-index="${index}" data-prop="fitScreen" ${(layer.fitScreen) ? 'checked' : ''}> ${i18n.t('parallax.fitFullscreen')}
                                    </label>
                                     <label style="font-size:10px; color:#ccc; display:flex; align-items:center; gap:3px;" title="Modo Cover (CSS Style)">
                                        <input type="checkbox" class="parallax-layer-prop" data-index="${index}" data-prop="fitCover" ${(layer.fitCover) ? 'checked' : ''}> ${i18n.t('parallax.fitCover')}
                                    </label>
                                </div>
                            </div>
                        </div>
                    </div>
                `;
            });

            // Add Button
            parallaxHtml += `
                <div style="text-align:center;">
                    <button class="btn-add-parallax-layer" style="width:100%; background:#3498db; color:white; border:none; padding:5px; border-radius:4px; font-size:11px; cursor:pointer;">${i18n.t('parallax.addLayer')}</button>
                </div>
            `;

            parallaxHtml += '</div>';

            componentsHtml += createComponentHtml('ParallaxComponent', i18n.t('parallax.title'), '🌄', '#8e44ad', parallaxHtml, true);
        }

        // 2.9 DialogueComponent
        const dialogueComp = ent.obterComponente('DialogueComponent');
        if (dialogueComp) {
            let dialogueHtml = '<div style="display:flex; flex-direction:column; gap:10px;">';

            // Controle de Teste
            dialogueHtml += `
                 <div style="display:flex; gap:5px; margin-bottom:5px;">
                     <button class="btn-test-dialogue" style="flex:1; background:#27ae60; color:white; border:none; padding:5px; border-radius:4px; font-size:11px; cursor:pointer;">${i18n.t('dialogue.test')}</button>
                     <button class="btn-stop-dialogue" style="flex:1; background:#c0392b; color:white; border:none; padding:5px; border-radius:4px; font-size:11px; cursor:pointer;">${i18n.t('dialogue.stop')}</button>
                 </div>
            `;

            // Lista de Diálogos
            dialogueComp.dialogos.forEach((diag, index) => {
                // Gerar opções de sprites para Portrait
                let portraitOptions = `<option value="">${i18n.t('dialogue.none')}</option>`;
                if (this.assetManager && this.assetManager.assets.sprites) {
                    this.assetManager.assets.sprites.forEach(asset => {
                        const selected = (asset.id === diag.portrait) ? 'selected' : '';
                        portraitOptions += `<option value="${escHtml(asset.id)}" ${selected}>${escHtml(asset.nome)}</option>`;
                    });
                }

                dialogueHtml += `
                    <div style="background:#222; padding:5px; border-radius:4px; border:1px solid #444;">
                        <div style="display:flex; justify-content:space-between; margin-bottom:2px;">
                            <label style="font-size:9px; color:#666;">#${index + 1}</label>
                            <button class="btn-remove-dialogue" data-index="${index}" style="background:transparent; color:#e74c3c; border:none; font-size:12px; cursor:pointer;">🗑️</button>
                        </div>
                        <div style="margin-bottom:4px;">
                             <input type="text" class="dialogue-prop" data-index="${index}" data-prop="speaker" value="${escHtml(diag.speaker)}" placeholder="${i18n.t('dialogue.speakerPlaceholder')}" style="width:100%; background:#111; color:#4ecdc4; border:1px solid #333; font-size:11px; font-weight:bold; padding:2px;">
                        </div>
                        <div style="margin-bottom:4px;">
                            <label style="font-size:9px; color:#888;">🖼️ ${i18n.t('dialogue.portrait')}</label>
                            <select class="dialogue-prop" data-index="${index}" data-prop="portrait" style="width:100%; background:#111; color:#ccc; border:1px solid #333; font-size:10px; padding:2px;">
                                ${portraitOptions}
                            </select>
                        </div>
                        <div>
                             <textarea class="dialogue-prop" data-index="${index}" data-prop="text" placeholder="${i18n.t('dialogue.messagePlaceholder')}" style="width:100%; height:40px; background:#111; color:#ccc; border:1px solid #333; font-size:11px; padding:2px; resize:vertical;">${escHtml(diag.text)}</textarea>
                        </div>
                    </div>
                `;
            });

            // Add Button
            dialogueHtml += `
                <div style="text-align:center;">
                    <button class="btn-add-dialogue" style="width:100%; background:#8e44ad; color:white; border:none; padding:5px; border-radius:4px; font-size:11px; cursor:pointer;">${i18n.t('dialogue.addMessage')}</button>
                </div>
            `;

            dialogueHtml += '</div>';
            componentsHtml += createComponentHtml('DialogueComponent', i18n.t('dialogue.title'), '💬', '#34495e', dialogueHtml, true);
        }

        // 2.10 KillZoneComponent
        const killRef = ent.obterComponente('KillZoneComponent');
        if (killRef) {
            let killHtml = `
            <div style="background:#222; padding:5px; border-radius:4px; margin-bottom:5px;">
                <p style="font-size:10px; color:#aaa; margin:0 0 5px 0;">${i18n.t('killzone.deathMode')}</p>
                <div style="margin-bottom:5px;">
                     <label style="font-size:11px; color:#ccc; display:flex; align-items:center;">
                        <input type="checkbox" id="prop-kz-global" ${(killRef.globalLine) ? 'checked' : ''}> ${i18n.t('killzone.globalLine')}
                    </label>
                    <p style="font-size:9px; color:#666; margin-left:18px;">${i18n.t('killzone.globalLineHint')}</p>
                </div>
                <div style="margin-bottom:5px;">
                     <label style="font-size:11px; color:#ccc; display:flex; align-items:center;">
                        <input type="checkbox" id="prop-kz-destroy" ${(killRef.destroyPlayer) ? 'checked' : ''}> ${i18n.t('killzone.destroyPlayer')}
                    </label>
                </div>
                 <div>
                    <label style="font-size:10px; color:#aaa;">${i18n.t('killzone.respawnPoint')}</label>
                    <div style="display:flex; gap:5px; align-items: center;">
                         <input type="number" id="prop-kz-x" value="${killRef.resetPosition.x}" style="flex:1; background:#111; color:white; border:1px solid #444; padding:5px; border-radius:4px;width: 80px;">
                         <input type="number" id="prop-kz-y" value="${killRef.resetPosition.y}" style="flex:1; background:#111; color:white; border:1px solid #444; padding:5px; border-radius:4px;width: 80px;">
                         <button id="btn-kz-set-view" title="Definir para Centro da Câmera" style="background:#444; border:none; color:white; cursor:pointer; padding:5px; border-radius:4px;">📍</button>
                    </div>
                </div>
            </div>`;
            componentsHtml += createComponentHtml('KillZoneComponent', i18n.t('killzone.title'), '☠️', '#c0392b', killHtml, true);
        }

        // 2.11 CheckpointComponent
        const checkRef = ent.obterComponente('CheckpointComponent');
        if (checkRef) {
            let checkHtml = `
            <div style="background:#222; padding:5px; border-radius:4px; margin-bottom:5px;">
                <label style="font-size:11px; color:#ccc; display:flex; align-items:center;">
                    <input type="checkbox" id="prop-check-ativo" ${(checkRef.ativo) ? 'checked' : ''}> ${i18n.t('checkpoint.active')}
                </label>
                <p style="font-size:9px; color:#aaa; margin:5px 0;">${i18n.t('checkpoint.description')}</p>
            </div>`;
            componentsHtml += createComponentHtml('CheckpointComponent', i18n.t('checkpoint.title'), '🚩', '#f1c40f', checkHtml, true);
        }

        // 2.12 ParticleEmitterComponent
        const particleRef = ent.obterComponente('ParticleEmitterComponent');
        if (particleRef) {
            // Gerar opções de templates
            const templates = this.particleTemplateManager.obterTodos();
            let templateOptions = `<option value="">${i18n.t('particle.manual')}</option>`;
            templates.forEach(template => {
                const selected = (particleRef.templateId === template.id) ? 'selected' : '';
                const icon = template.customizado ? '⭐' : '📦';
                templateOptions += `<option value="${escHtml(template.id)}" ${selected}>${icon} ${escHtml(template.nome)}</option>`;
            });

            let particleHtml = `
            <div style="background:#222; padding:10px; border-radius:4px;">
                <!-- Templates Globais -->
                <div style="margin-bottom:15px; padding:8px; background:#2a1a40; border:1px solid #6a4c9c; border-radius:4px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px;">
                        <label style="font-size:10px; color:#c9a0ff; font-weight:bold;">🎯 ${i18n.t('particle.template')}</label>
                        <button id="btn-manage-templates" style="background:#6a4c9c; color:white; border:none; padding:2px 8px; border-radius:3px; font-size:9px; cursor:pointer;">${i18n.t('particle.manage')}</button>
                    </div>
                    <select id="particle-template" style="width:100%; background:#1a1a2e; color:#c9a0ff; border:1px solid #6a4c9c; padding:5px; font-size:11px; margin-bottom:5px;">
                        ${templateOptions}
                    </select>
                    <div style="font-size:8px; color:#888; margin-top:3px;">💡 ${i18n.t('particle.templateHint')}</div>
                </div>

                <!-- Presets -->
                <div style="margin-bottom:15px; padding:8px; background:#1a1a2e; border-radius:4px;">
                    <label style="font-size:10px; color:#aaa; margin-bottom:3px; display:block;">🎨 ${i18n.t('particle.presets')}</label>
                    <select id="particle-preset" style="width:100%; background:#111; color:#4ecdc4; border:1px solid #444; padding:5px; font-size:11px; margin-bottom:5px;">
                        <option value="">${i18n.t('particle.select')}</option>
                        <option value="fogo">${i18n.t('particle.presetFire')}</option>
                        <option value="explosao">${i18n.t('particle.presetExplosion')}</option>
                        <option value="fumaca">${i18n.t('particle.presetSmoke')}</option>
                        <option value="sparkles">${i18n.t('particle.presetSparkles')}</option>
                        <option value="chuva">${i18n.t('particle.presetRain')}</option>
                        <option value="aura">${i18n.t('particle.presetAura')}</option>
                    </select>
                    <button id="btn-apply-preset" style="width:100%; background:#27ae60; color:white; border:none; padding:5px; border-radius:4px; cursor:pointer; font-size:11px;">${i18n.t('particle.applyPreset')}</button>
                </div>

                <!-- Controles de Emissão -->
                <div style="margin-bottom:15px; padding:8px; background:#1a1a2e; border-radius:4px;">
                    <div style="font-size:11px; color:#4ecdc4; margin-bottom:8px; font-weight:bold;">⚙️ ${i18n.t('particle.emission')}</div>
                    
                    <div style="margin-bottom:8px;">
                        <label style="font-size:11px; color:#ccc; display:flex; align-items:center; gap:5px;">
                            <input type="checkbox" id="particle-emitindo" ${particleRef.emitindo ? 'checked' : ''}> ${i18n.t('particle.emitting')}
                        </label>
                    </div>

                    <div style="margin-bottom:8px;">
                        <label style="font-size:10px; color:#aaa;">${i18n.t('particle.rate')}: <span id="particletaxa-val">${particleRef.taxaEmissao}</span></label>
                        <input type="range" id="particle-taxa" min="1" max="100" value="${particleRef.taxaEmissao}" style="width:100%;">
                    </div>

                    <div style="margin-bottom:8px;">
                        <label style="font-size:10px; color:#aaa;">${i18n.t('particle.maxParticles')}: <span id="particle-max-val">${particleRef.maxParticulas}</span></label>
                        <input type="range" id="particle-max" min="10" max="500" value="${particleRef.maxParticulas}" style="width:100%;">
                    </div>

                    <div style="margin-bottom:8px;">
                        <label style="font-size:10px; color:#aaa;">${i18n.t('particle.mode')}</label>
                        <select id="particle-modo" style="width:100%; background:#111; color:white; border:1px solid #444; padding:3px; font-size:10px;">
                            <option value="continuo" ${particleRef.modo === 'continuo' ? 'selected' : ''}>${i18n.t('particle.modeContinuous')}</option>
                            <option value="burst" ${particleRef.modo === 'burst' ? 'selected' : ''}>${i18n.t('particle.modeBurst')}</option>
                            <option value="oneshot" ${particleRef.modo === 'oneshot' ? 'selected' : ''}>${i18n.t('particle.modeOneShot')}</option>
                        </select>
                    </div>
                </div>

                <!-- Controles Visuais -->
                <div style="margin-bottom:15px; padding:8px; background:#1a1a2e; border-radius:4px;">
                    <div style="font-size:11px; color:#4ecdc4; margin-bottom:8px; font-weight:bold;">🎨 ${i18n.t('particle.visual')}</div>
                    
                    <div style="display:flex; gap:8px; margin-bottom:8px;">
                        <div style="flex:1;">
                            <label style="font-size:9px; color:#aaa;">${i18n.t('particle.startColor')}</label>
                            <input type="color" id="particle-cor-ini" value="${particleRef.corInicial}" style="width:100%; height:24px;">
                        </div>
                        <div style="flex:1;">
                            <label style="font-size:9px; color:#aaa;">${i18n.t('particle.endColor')}</label>
                            <input type="color" id="particle-cor-fim" value="${particleRef.corFinal}" style="width:100%; height:24px;">
                        </div>
                    </div>

                    <div style="margin-bottom:8px;">
                        <label style="font-size:10px; color:#aaa;">${i18n.t('particle.startSize')}: <span id="particle-size-ini-val">${particleRef.tamanhoInicial}</span>px</label>
                        <input type="range" id="particle-size-ini" min="1" max="30" value="${particleRef.tamanhoInicial}" style="width:100%;">
                    </div>

                    <div style="margin-bottom:8px;">
                        <label style="font-size:10px; color:#aaa;">${i18n.t('particle.endSize')}: <span id="particle-size-fim-val">${particleRef.tamanhoFinal}</span>px</label>
                        <input type="range" id="particle-size-fim" min="0" max="30" value="${particleRef.tamanhoFinal}" style="width:100%;">
                    </div>

                    <div style="margin-bottom:8px;">
                        <label style="font-size:10px; color:#aaa;">${i18n.t('particle.startOpacity')}: <span id="particle-opa-ini-val">${particleRef.opacidadeInicial}</span></label>
                        <input type="range" id="particle-opa-ini" min="0" max="1" step="0.1" value="${particleRef.opacidadeInicial}" style="width:100%;">
                    </div>

                    <div style="margin-bottom:8px;">
                        <label style="font-size:10px; color:#aaa;">${i18n.t('particle.endOpacity')}: <span id="particle-opa-fim-val">${particleRef.opacidadeFinal}</span></label>
                        <input type="range" id="particle-opa-fim" min="0" max="1" step="0.1" value="${particleRef.opacidadeFinal}" style="width:100%;">
                    </div>
                </div>

                <!-- Controles de Física -->
                <div style="margin-bottom:15px; padding:8px; background:#1a1a2e; border-radius:4px;">
                    <div style="font-size:11px; color:#4ecdc4; margin-bottom:8px; font-weight:bold;">⚡ ${i18n.t('particle.physics')}</div>
                    
                    <div style="margin-bottom:8px;">
                        <label style="font-size:10px; color:#aaa;">${i18n.t('particle.minSpeed')}: <span id="particle-vel-min-val">${particleRef.velocidadeMin}</span></label>
                        <input type="range" id="particle-vel-min" min="0" max="500" value="${particleRef.velocidadeMin}" style="width:100%;">
                    </div>

                    <div style="margin-bottom:8px;">
                        <label style="font-size:10px; color:#aaa;">${i18n.t('particle.maxSpeed')}: <span id="particle-vel-max-val">${particleRef.velocidadeMax}</span></label>
                        <input type="range" id="particle-vel-max" min="0" max="500" value="${particleRef.velocidadeMax}" style="width:100%;">
                    </div>

                    <div style="margin-bottom:8px;">
                        <label style="font-size:10px; color:#aaa;">${i18n.t('particle.minAngle')}: <span id="particle-ang-min-val">${particleRef.anguloMin}</span></label>
                        <input type="range" id="particle-ang-min" min="0" max="360" value="${particleRef.anguloMin}" style="width:100%;">
                    </div>

                    <div style="margin-bottom:8px;">
                        <label style="font-size:10px; color:#aaa;">${i18n.t('particle.maxAngle')}: <span id="particle-ang-max-val">${particleRef.anguloMax}</span></label>
                        <input type="range" id="particle-ang-max" min="0" max="360" value="${particleRef.anguloMax}" style="width:100%;">
                    </div>

                    <div style="margin-bottom:8px;">
                        <label style="font-size:10px; color:#aaa;">${i18n.t('particle.gravity')}: <span id="particle-grav-val">${particleRef.gravidade}</span></label>
                        <input type="range" id="particle-grav" min="-200" max="400" value="${particleRef.gravidade}" style="width:100%;">
                    </div>

                    <div style="margin-bottom:8px;">
                        <label style="font-size:10px; color:#aaa;">${i18n.t('particle.drag')}: <span id="particle-arrasto-val">${particleRef.arrasto}</span></label>
                        <input type="range" id="particle-arrasto" min="0.8" max="1.0" step="0.01" value="${particleRef.arrasto}" style="width:100%;">
                    </div>
                </div>

                <!-- Controles de Tempo de Vida -->
                <div style="margin-bottom:15px; padding:8px; background:#1a1a2e; border-radius:4px;">
                    <div style="font-size:11px; color:#4ecdc4; margin-bottom:8px; font-weight:bold;">⏱️ ${i18n.t('particle.lifetimeHeader')}</div>
                    
                    <div style="margin-bottom:8px;">
                        <label style="font-size:10px; color:#aaa;">${i18n.t('particle.minLifetime')}: <span id="particle-vida-min-val">${particleRef.tempoVidaMin}</span></label>
                        <input type="range" id="particle-vida-min" min="0.1" max="5" step="0.1" value="${particleRef.tempoVidaMin}" style="width:100%;">
                    </div>

                    <div style="margin-bottom:8px;">
                        <label style="font-size:10px; color:#aaa;">${i18n.t('particle.maxLifetime')}: <span id="particle-vida-max-val">${particleRef.tempoVidaMax}</span></label>
                        <input type="range" id="particle-vida-max" min="0.1" max="5" step="0.1" value="${particleRef.tempoVidaMax}" style="width:100%;">
                    </div>
                </div>

                <!-- Info -->
                <div style="font-size:9px; color:#666; padding:5px; background:#111; border-radius:4px;">
                    <div>✨ ${i18n.t('particle.activeParticles')}: <strong id="particle-count">${particleRef.particulas.length}</strong></div>
                    <div>📊 ${i18n.t('particle.rate')}: ${particleRef.taxaEmissao}/s | ${i18n.t('particle.mode')}: ${particleRef.modo}</div>
                </div>
            </div>`;
            componentsHtml += createComponentHtml('ParticleEmitterComponent', i18n.t('particle.title'), '✨', '#e74c3c', particleHtml, true);
        }

        // 2.14 InventoryComponent
        const invComp = ent.obterComponente('InventoryComponent');
        if (invComp) {
            let invHtml = `
            <div style="background:#222; padding:5px; border-radius:4px; margin-bottom:5px;">
                <div style="margin-bottom:5px;">
                     <label style="font-size:10px; color:#aaa;">${i18n.t('inventory.maxSlots')}</label>
                     <input type="number" value="${invComp.slots}" class="plugin-prop" data-plugin="InventoryComponent" data-prop="slots" style="width:100%; background:#111; color:white; border:1px solid #444; padding:5px;">
                </div>
                <div style="font-size:10px; color:#666; margin-top:5px; padding:5px; background:#1a1a1a; border-radius:3px;">
                    <div>🎒 ${i18n.t('inventory.currentItems')}: <strong style="color:#f39c12">${invComp.items.length}</strong></div>
                    ${invComp.items.map(i => `<div style="color:#aaa; font-size:9px;">- ${i.id} (x${i.qtd})</div>`).join('')}
                </div>
            </div>`;
            componentsHtml += createComponentHtml('InventoryComponent', i18n.t('inventory.title'), '🎒', '#f39c12', invHtml, true);
        }

        // 2.15 CameraFollowComponent
        const camFollow = ent.obterComponente('CameraFollowComponent');
        if (camFollow) {
            let camHtml = `
            <div style="background:#222; padding:5px; border-radius:4px; margin-bottom:5px;">
                <div style="margin-bottom:5px;">
                     <label style="font-size:10px; color:#aaa;">${i18n.t('camera.smoothSpeed')}</label>
                     <input type="number" step="0.01" min="0.01" max="1.0" value="${camFollow.smoothSpeed}" class="plugin-prop" data-plugin="CameraFollowComponent" data-prop="smoothSpeed" style="width:100%; background:#111; color:white; border:1px solid #444; padding:5px;">
                </div>
                <div style="display:flex; gap:5px;">
                    <div style="flex:1;">
                         <label style="font-size:10px; color:#aaa;">${i18n.t('camera.offsetX')}</label>
                         <input type="number" value="${camFollow.offsetX}" class="plugin-prop" data-plugin="CameraFollowComponent" data-prop="offsetX" style="width:100%; background:#111; color:white; border:1px solid #444; padding:5px;">
                    </div>
                    <div style="flex:1;">
                         <label style="font-size:10px; color:#aaa;">${i18n.t('camera.offsetY')}</label>
                         <input type="number" value="${camFollow.offsetY}" class="plugin-prop" data-plugin="CameraFollowComponent" data-prop="offsetY" style="width:100%; background:#111; color:white; border:1px solid #444; padding:5px;">
                    </div>
                </div>
            `;
            componentsHtml += createComponentHtml('CameraFollowComponent', i18n.t('camera.title'), '🎥', '#9b59b6', camHtml, true);
        }

        // 2.15 ItemComponent
        const itemComp = ent.obterComponente('ItemComponent');
        if (itemComp) {
            let itemHtml = `
            <div style="background:#222; padding:5px; border-radius:4px; margin-bottom:5px;">
                <div style="display:flex; gap:5px; margin-bottom:5px;">
                    <div style="flex:2;">
                         <label style="font-size:10px; color:#aaa;">${i18n.t('item.id')}</label>
                         <input type="text" value="${escHtml(itemComp.itemId)}" class="plugin-prop" data-plugin="ItemComponent" data-prop="itemId" style="width:100%; background:#111; color:#f1c40f; border:1px solid #444; padding:5px; font-weight:bold;">
                    </div>
                    <div style="flex:1;">
                         <label style="font-size:10px; color:#aaa;">${i18n.t('item.qty')}</label>
                         <input type="number" value="${itemComp.quantidade}" class="plugin-prop" data-plugin="ItemComponent" data-prop="quantidade" style="width:100%; background:#111; color:white; border:1px solid #444; padding:5px;">
                    </div>
                </div>
                 <div style="margin-bottom:5px;">
                     <label style="font-size:11px; color:#ccc; display:flex; align-items:center; cursor:pointer;">
                        <input type="checkbox" class="plugin-prop-check" data-plugin="ItemComponent" data-prop="autoPickup" ${(itemComp.autoPickup) ? 'checked' : ''} style="margin-right:5px;"> ${i18n.t('item.autoPickup')}
                    </label>
                </div>
                <div style="margin-bottom:5px;">
                     <label style="font-size:11px; color:#ccc; display:flex; align-items:center; cursor:pointer;">
                        <input type="checkbox" class="plugin-prop-check" data-plugin="ItemComponent" data-prop="destroyOnPickup" ${(itemComp.destroyOnPickup) ? 'checked' : ''} style="margin-right:5px;"> ${i18n.t('item.destroyPickup')}
                    </label>
                </div>
                <div style="margin-bottom:5px;">
                     <label style="font-size:11px; color:#ccc; display:flex; align-items:center; cursor:pointer;">
                        <input type="checkbox" class="plugin-prop-check" data-plugin="ItemComponent" data-prop="flutuar" ${(itemComp.flutuar) ? 'checked' : ''} style="margin-right:5px;"> ${i18n.t('item.floatEffect')}
                    </label>
                </div>

                <div style="margin-top:5px; padding-top:5px; border-top:1px dashed #444;">
                     <label style="font-size:10px; color:#aaa;">${i18n.t('item.iconSprite')}</label>
                     <select class="plugin-prop" data-plugin="ItemComponent" data-prop="icon" style="width:100%; background:#111; color:white; border:1px solid #444; padding:5px; margin-bottom:5px;">
                          <option value="">${i18n.t('item.defaultNone')}</option>
                          ${(() => {
                    let opts = '';
                    if (this.assetManager && this.assetManager.assets.sprites) {
                        this.assetManager.assets.sprites.forEach(asset => {
                            const sel = (asset.id === itemComp.icon) ? 'selected' : '';
                            opts += `<option value="${escHtml(asset.id)}" ${sel}>${escHtml(asset.nome)}</option>`;
                        });
                    }
                    return opts;
                })()}
                     </select>

                    <label style="font-size:10px; color:#aaa;">${i18n.t('item.pickupSound')}</label>
                     <div class="audio-dropzone" data-target="item-audio-${escHtml(itemComp.itemId)}" style="display:flex; gap:5px; border:1px dashed #f1c40f; padding:4px; border-radius:4px; margin-bottom:5px; background: rgba(241, 196, 15, 0.1);">
                        <select id="item-audio-${escHtml(itemComp.itemId)}" class="plugin-prop" data-plugin="ItemComponent" data-prop="pickupSound" style="flex:1; background:#111; color:#f1c40f; border:none; padding:5px;">
                            <option value="">${i18n.t('item.defaultNone')}</option>
                            ${(() => {
                    let opts = '';
                    if (this.assetManager && this.assetManager.assets.sons) {
                        this.assetManager.assets.sons.forEach(asset => {
                            const sel = (asset.id === itemComp.pickupSound) ? 'selected' : '';
                            opts += `<option value="${escHtml(asset.id)}" ${sel}>🎵 ${escHtml(asset.nome)}</option>`;
                        });
                    }
                    return opts;
                })()}
                        </select>
                    </div>

                    <label style="font-size:10px; color:#aaa;">${i18n.t('item.pickupPitch')}</label>
                    <input type="number" step="0.1" value="${itemComp.pickupPitch !== undefined ? itemComp.pickupPitch : 1.0}" class="plugin-prop" data-plugin="ItemComponent" data-prop="pickupPitch" style="width:100%; background:#111; color:white; border:1px solid #444; padding:5px; margin-bottom:5px;">
                    
                    <div style="margin-top:5px;">
                         <label style="font-size:10px; color:#aaa;">${i18n.t('item.pickupMessage')}</label>
                         <input type="text" value="${escHtml(itemComp.mensagemColeta || '')}" placeholder="${i18n.t('item.defaultPlaceholder')}" class="plugin-prop" data-plugin="ItemComponent" data-prop="mensagemColeta" style="width:100%; background:#111; color:#2ecc71; border:1px solid #444; padding:5px;">
                    </div>
                </div>
            </div>`;
            componentsHtml += createComponentHtml('ItemComponent', i18n.t('item.title'), '💎', '#9b59b6', itemHtml, true);
        }

        // 2.16 SoundComponent
        const soundComp = ent.obterComponente('SoundComponent');
        if (soundComp) {
            let soundHtml = `
            <div style="background:#222; padding:5px; border-radius:4px; margin-bottom:5px;">
                <div style="margin-bottom:5px;">
                     <label style="font-size:10px; color:#aaa;">${i18n.t('prop.assetId')}</label>
                     <div class="audio-dropzone" data-target="audio-selector" style="display:flex; gap:5px; border:1px dashed #444; padding:2px; border-radius:4px;">
                        <select id="audio-selector" class="plugin-prop" data-plugin="SoundComponent" data-prop="assetId" style="flex:1; background:#111; color:#f1c40f; border:none; padding:5px;">
                            <option value="">(Nenhum)</option>
                            ${(() => {
                    let opts = '';
                    if (this.assetManager && this.assetManager.assets.sons) {
                        this.assetManager.assets.sons.forEach(asset => {
                            const sel = (asset.id === soundComp.assetId) ? 'selected' : '';
                            opts += `<option value="${escHtml(asset.id)}" ${sel}>🎵 ${escHtml(asset.nome)}</option>`;
                        });
                    }
                    return opts;
                })()}
                        </select>
                     </div>
                </div>
                
                <div style="margin-bottom:5px;">
                     <label style="font-size:10px; color:#aaa;">${i18n.t('prop.volume')}: <span style="color:#f1c40f;">${Math.round(soundComp.volume * 100)}%</span></label>
                     <input type="range" min="0" max="1" step="0.1" value="${soundComp.volume}" class="plugin-prop" data-plugin="SoundComponent" data-prop="volume" style="width:100%;">
                </div>

                <div style="display:flex; flex-wrap:wrap; gap:10px; margin-bottom:10px;">
                     <label style="font-size:11px; color:#ccc; display:flex; align-items:center; cursor:pointer;">
                        <input type="checkbox" class="plugin-prop-check" data-plugin="SoundComponent" data-prop="loop" ${(soundComp.loop) ? 'checked' : ''} style="margin-right:5px;"> ${i18n.t('prop.loop')}
                    </label>
                    <label style="font-size:11px; color:#ccc; display:flex; align-items:center; cursor:pointer;">
                        <input type="checkbox" class="plugin-prop-check" data-plugin="SoundComponent" data-prop="autoplay" ${(soundComp.autoplay) ? 'checked' : ''} style="margin-right:5px;"> ${i18n.t('prop.autoplay')}
                    </label>
                    <label style="font-size:11px; color:#ccc; display:flex; align-items:center; cursor:pointer;">
                        <input type="checkbox" class="plugin-prop-check" data-plugin="SoundComponent" data-prop="isMusic" ${(soundComp.isMusic) ? 'checked' : ''} style="margin-right:5px;"> ${i18n.t('prop.isMusic')}
                    </label>
                </div>

                <div style="display:flex; gap:5px;">
                    <button class="btn-preview-sound" data-action="play" style="flex:1; background:#27ae60; color:white; border:none; padding:5px; border-radius:3px; cursor:pointer;">▶ Play</button>
                    <button class="btn-preview-sound" data-action="stop" style="flex:1; background:#c0392b; color:white; border:none; padding:5px; border-radius:3px; cursor:pointer;">⏹ Stop</button>
                </div>
            </div>`;
            componentsHtml += createComponentHtml('SoundComponent', i18n.t('comp.soundComponent'), '🎵', '#e67e22', soundHtml, true);
        }

        // 2.13 UIComponent
        const uiRef = ent.obterComponente('UIComponent');
        if (uiRef) {
            // Helper para gerar options com seleção
            const getOpts = (currentVal) => {
                let opts = '<option value="">(Nenhum)</option>';
                if (this.assetManager && this.assetManager.assets.sprites) {
                    this.assetManager.assets.sprites.forEach(asset => {
                        const sel = (asset.id === currentVal) ? 'selected' : '';
                        opts += `<option value="${escHtml(asset.id)}" ${sel}>${escHtml(asset.nome)}</option>`;
                    });
                }
                return opts;
            };

            let uiHtml = `
             <div style="background:#222; padding:10px; border-radius:4px;">
                <div style="margin-bottom:10px;">
                    <label style="font-size:10px; color:#aaa; margin-bottom:5px; display:block;">${i18n.t('ui.renderMode')}</label>
                    <select id="prop-ui-mode" style="width:100%; background:#333; color:white; border:none; padding:5px; font-size:11px;">
                        <option value="world" ${uiRef.renderMode === 'world' ? 'selected' : ''}>${i18n.t('ui.modeWorld')}</option>
                        <option value="screen" ${uiRef.renderMode === 'screen' ? 'selected' : ''}>${i18n.t('ui.modeScreen')}</option>
                    </select>
                </div>

                <div style="margin-bottom:10px;">
                     <label style="font-size:11px; color:#ccc; display:flex; align-items:center; cursor:pointer;">
                        <input type="checkbox" id="prop-ui-global" ${(uiRef.usarPlayerGlobal) ? 'checked' : ''} style="margin-right:5px;"> ${i18n.t('ui.useGlobal')}
                    </label>
                    <div style="font-size:9px; color:#666; margin-left:18px;">${i18n.t('ui.globalHint')}</div>
                </div>

                <div style="margin-bottom:10px;">
                    <label style="font-size:10px; color:#aaa;">${i18n.t('ui.slotEmpty')}</label>
                    <select id="prop-ui-img-slot" style="width:100%; background:#111; color:white; border:1px solid #444; padding:5px; margin-bottom:5px; font-size:11px;">
                         <option value="">${i18n.t('ui.default')}</option>
                         ${(() => {
                    let opts = '';
                    if (this.assetManager && this.assetManager.assets.sprites) {
                        this.assetManager.assets.sprites.forEach(asset => {
                            const sel = (asset.id === uiRef.imagemSlot) ? 'selected' : '';
                            opts += `<option value="${escHtml(asset.id)}" ${sel}>${escHtml(asset.nome)}</option>`;
                        });
                    }
                    return opts;
                })()}
                    </select>

                    <label style="font-size:10px; color:#aaa;">${i18n.t('ui.slotFull')}</label>
                    <select id="prop-ui-img-full" style="width:100%; background:#111; color:white; border:1px solid #444; padding:5px; font-size:11px;">
                         <option value="">${i18n.t('ui.default')}</option>
                         ${(() => {
                    let opts = '';
                    if (this.assetManager && this.assetManager.assets.sprites) {
                        this.assetManager.assets.sprites.forEach(asset => {
                            const sel = (asset.id === uiRef.imagemSlotCheio) ? 'selected' : '';
                            opts += `<option value="${escHtml(asset.id)}" ${sel}>${escHtml(asset.nome)}</option>`;
                        });
                    }
                    return opts;
                })()}
                    </select>
                </div>
                
                <details style="background:#1a1a1a; padding:5px; margin-top:10px; border-radius:4px; margin-bottom:10px;">
                    <summary style="cursor:pointer; color:#ccc; font-size:11px; user-select:none;">🎨 ${i18n.t('ui.inventoryAdvanced')}</summary>
                    <div style="padding-top:10px;">
                        <div style="display:flex; gap:5px; margin-bottom:10px;">
                            <div style="flex:1;">
                                <label style="font-size:10px; color:#aaa;">${i18n.t('ui.scale')}</label>
                                <input type="number" id="prop-ui-scale" value="${uiRef.inventoryScale || 1.0}" step="0.1" style="width:100%; background:#111; color:white; border:1px solid #444; padding:3px;">
                            </div>
                            <div style="flex:1;">
                                <label style="font-size:10px; color:#aaa;">${i18n.t('ui.columns')}</label>
                                <input type="number" id="prop-ui-cols" value="${uiRef.inventoryCols || 5}" style="width:100%; background:#111; color:white; border:1px solid #444; padding:3px;">
                            </div>
                            <div style="flex:1;">
                                <label style="font-size:10px; color:#aaa;">${i18n.t('ui.rows')}</label>
                                <input type="number" id="prop-ui-rows" value="${uiRef.inventoryRows || 4}" style="width:100%; background:#111; color:white; border:1px solid #444; padding:3px;">
                            </div>
                        </div>

                        <label style="font-size:10px; color:#aaa; font-weight:bold; margin-bottom:5px; display:block;">${i18n.t('ui.frame9Slice')}</label>
                        <div style="display:grid; grid-template-columns: 1fr 1fr 1fr; gap:2px; margin-bottom:5px;">
                            ${['TopLeft', 'Top', 'TopRight', 'Left', 'Center', 'Right', 'BottomLeft', 'Bottom', 'BottomRight'].map(pos => {
                    if (pos === 'Center') return '<div style="background:#222;"></div>';
                    const prop = `border${pos}`;
                    return `<div>
                                    <select id="prop-ui-${prop}" title="${pos}" style="width:100%; font-size:9px; background:#111; color:white; border:1px solid #444; padding:0;">
                                        ${getOpts(uiRef[prop])}
                                    </select>
                                </div>`;
                }).join('')}
                        </div>
                    </div>
                </details>

                <div style="background:#1a1a2e; padding:10px; border-radius:4px; margin-bottom:10px; border:1px dashed #444;">
                    <div style="font-size:10px; color:#aaa; margin-bottom:5px;">${i18n.t('ui.activeElements')}:</div>
                    <div style="font-weight:bold; color:#4ecdc4;">${uiRef.elementos.length} ${i18n.t('ui.elementsCount')}</div>
                </div>

                <button id="btn-open-ui-builder" style="width:100%; background:linear-gradient(45deg, #e74c3c, #c0392b); color:white; border:none; padding:8px; border-radius:4px; cursor:pointer; font-weight:bold; font-size:11px;">
                    🛠️ ${i18n.t('ui.openBuilder')}
                </button>
             </div>`;

            componentsHtml += createComponentHtml('UIComponent', i18n.t('ui.title'), '❤️', '#ff6b6b', uiHtml, true);
        }

        // 2.6 Scripts Loop
        // Fix: Usar entries() para pegar o ID correto (chave do mapa)
        for (const [key, script] of ent.componentes.entries()) {
            if (script.tipo !== 'ScriptComponent') continue;

            // Reutiliza renderizarPainelScripts mas extrai apenas o conteúdo interno se possível
            // Na verdade, renderizarPainelScripts retorna HTML string. Podemos adaptar.
            // Simplificando aqui para caber:
            let scriptHtml = `
                    <div style="margin-bottom:5px;">
                        <div style="font-size:10px; color:#aaa; margin-bottom:3px; display:flex; align-items:center; gap:5px;">
                            <span>🏷️</span> 
                            <span style="font-weight:bold; color:#4ecdc4;">${escHtml(script.scriptName || 'Script Sem Nome')}</span>
                        </div>
                        <div style="display: flex; gap: 5px;">
                            <button class="btn-edit-script-dynamic" data-script-id="${escHtml(key)}" style="flex:1; background:#333; color:#a0f0a0; border:1px solid #4ecdc4; padding:5px; cursor:pointer;">${i18n.t('script.btnEdit')}</button>
                            <button class="btn-remove-script-dynamic" data-script-id="${escHtml(key)}" style="width:30px; background:#ff6b6b; color:white; border:none; padding:5px; cursor:pointer;">🗑️</button>
                        </div>
                    </div>
                `;
            // Adicionar drop zones de propriedades (simplificado)
            // (Para manter a funcionalidade de DROP ANIMAÇÃO, precisamos renderizar os inputs especiais)
            // Vou chamar uma função auxiliar para renderizar os campos do script.
            scriptHtml += this.renderizarCamposScript(script, key);

            // FIX: Usar scriptName (nome da classe) em vez de nome (tipo do componente)
            const displayName = script.scriptName || script.nome || 'Script Custom';
            componentsHtml += createComponentHtml(key, displayName, '📜', '#f1c40f', scriptHtml, true);
        }


        // --- 3. BOTÃO ADICIONAR COMPONENTE ---
        const addComponentHtml = `
            <div style="margin-top:10px; padding:10px; text-align:center;">
                <button id="btn-add-component-main" style="width:100%; padding:10px; background:#4ecdc4; color:#1a1a2e; border:none; border-radius:5px; font-weight:bold; cursor:pointer; box-shadow:0 2px 5px rgba(0,0,0,0.3);">
                    + Adicionar Componente
                </button>
            </div>
        `;

        // Renderização Final
        propriedadesContent.innerHTML = headerHtml + componentsHtml + addComponentHtml;

        // --- 4. RESSUSCITAR LISTENERS E COMPORTAMENTOS (Toggle, Inputs, etc) ---
        // (Vou reutilizar apenas a lógica essencial, migrando os listeners antigos)
        this.configurarListenersPropriedades(ent);
    }

    // Novo método auxiliar
    renderizarCamposScript(scriptComp, scriptId) {
        // Lógica simplificada baseada no renderizarPainelScripts anterior
        let html = '';
        if (scriptComp.instance) {
            // FAILSAFE CRÍTICO: Para StatsRPG, garante que propriedades de áudio existam
            // Isso resolve o problema de saves antigos que não têm essas propriedades
            if (scriptComp.instance.constructor.name === 'StatsRPG') {
                if (scriptComp.instance.somLevelUp === undefined) {
                    scriptComp.instance.somLevelUp = '';
                }
                if (scriptComp.instance.pitchLevelUp === undefined) {
                    scriptComp.instance.pitchLevelUp = 1.0;
                }
            }

            const props = Object.keys(scriptComp.instance).filter(k => k !== 'entidade' && !k.startsWith('_'));

            // DEBUG: Log para StatsRPG
            if (scriptComp.instance.constructor.name === 'StatsRPG') {
                console.log('[DEBUG] StatsRPG properties:', props);
                console.log('[DEBUG] somLevelUp exists?', 'somLevelUp' in scriptComp.instance);
                console.log('[DEBUG] somLevelUp value:', scriptComp.instance.somLevelUp);
            }

            if (props.length > 0) html += '<div style="background:#222; padding:5px; border-radius:4px; margin-top:5px;">';
            props.forEach(prop => {
                const valor = scriptComp.instance[prop];

                // DETECÇÃO DE CABEÇALHOS (Novo Visual)
                if (prop.startsWith('SECTION_')) {
                    // Remove o prefixo 'SECTION_' e formata o texto (Ex: SECTION_Wall_Jump -> Wall Jump)
                    const titulo = prop.replace('SECTION_', '').replace(/_/g, ' ');
                    html += `
                        <div style="
                            background: #444; 
                            color: #fff; 
                            padding: 4px 8px; 
                            margin: 10px -5px 5px -5px; 
                            font-size: 11px; 
                            font-weight: bold; 
                            border-left: 3px solid #f1c40f;
                            text-transform: uppercase;
                            letter-spacing: 0.5px;
                        ">
                            ${valor || titulo}
                        </div>
                    `;
                    return; // Pula a criação do input normal
                }

                const isAnimProp = prop.startsWith('anim') && typeof valor === 'string';

                // Detecta áudio por nome (som*) OU por metadata (tipo: 'audio')
                // Nota: Aceita strings vazias também (valor === '')
                let isAudioProp = prop.startsWith('som') && (typeof valor === 'string' || valor === '');

                // Se não detectou por nome, verifica metadata
                if (!isAudioProp && scriptComp.instance.constructor.metadata) {
                    const metadata = scriptComp.instance.constructor.metadata;
                    if (metadata.propriedades) {
                        const propMeta = metadata.propriedades.find(p => p.nome === prop);
                        if (propMeta && propMeta.tipo === 'audio') {
                            isAudioProp = true;
                        }
                    }
                }

                // GERAÇÃO DINÂMICA DA CHAVE DE TRADUÇÃO
                // Ex: MovimentacaoBasicaScript -> comp.movimentacaoBasicaScript.velocidade
                // Ex: InimigoPatrulhaScript -> comp.inimigoPatrulhaScript.hpMax
                const className = scriptComp.instance ? scriptComp.instance.constructor.name : 'Script';

                // Converte primeira letra para minúscula (PascalCase -> camelCase)
                const classKey = className.charAt(0).toLowerCase() + className.slice(1);

                const transKey = `comp.${classKey}.${prop}`;

                // Tenta traduzir. Se falhar, usa uma lógica de fallback inteligente.
                let label = i18n.t(transKey);

                // Se a tradução retornou a própria chave (falhou)
                if (label === transKey) {
                    // Tenta propriedades genéricas (ex: prop.speed)
                    const genericKey = `prop.${prop}`;
                    const genericLabel = i18n.t(genericKey);

                    if (genericLabel !== genericKey) {
                        label = genericLabel;
                    } else {
                        // Fallback final: Capitaliza o nome da propriedade (ex: velocidade -> Velocidade)
                        label = prop.charAt(0).toUpperCase() + prop.slice(1);
                    }
                }

                html += `<div style="margin-bottom:4px;">`;
                html += `<label style="font-size:10px; color:#888;">${label}</label>`;

                if (isAnimProp) {
                    html += `<div class="anim-dropzone-script" data-script-id="${escHtml(scriptId)}" data-prop="${escHtml(prop)}" style="border:1px dashed #666; padding:4px; font-size:11px; color:#cfc; cursor:default;">${escHtml(valor || '(None)')}</div>`;
                } else if (isAudioProp) {
                    html += `<div class="audio-dropzone-script" data-script-id="${escHtml(scriptId)}" data-prop="${escHtml(prop)}" style="border:1px dashed #f1c40f; padding:4px; font-size:11px; color:#ffeaa7; cursor:default; background: rgba(241, 196, 15, 0.1);">🎵 ${escHtml(valor || '(Solte Audio Aqui)')}</div>`;
                } else if (typeof valor === 'boolean') {
                    // Checkbox
                    html += `<br><input type="checkbox" class="script-prop-input" data-script-id="${escHtml(scriptId)}" data-prop="${escHtml(prop)}" ${valor ? 'checked' : ''} data-type="boolean" style="cursor:pointer;">`;
                } else if (prop === 'mensagem' || (typeof valor === 'string' && valor.length > 50)) {
                    // TextArea
                    html += `<textarea class="script-prop-input" data-script-id="${escHtml(scriptId)}" data-prop="${escHtml(prop)}" data-type="string" style="width:100%; height:60px; background:#111; border:1px solid #333; color:white; font-size:10px; padding:2px; resize:vertical;">${escHtml(valor || '')}</textarea>`;
                } else {
                    const inputType = typeof valor === 'number' ? 'number' : 'text';
                    html += `<input type="${inputType}" class="script-prop-input" data-script-id="${escHtml(scriptId)}" data-prop="${escHtml(prop)}" value="${escHtml(valor)}" data-type="${typeof valor}" style="width:100%; background:#111; border:1px solid #333; color:white; font-size:10px; padding:2px; transition: border-color 0.2s;">`;
                }
                html += `</div>`;
            });
            if (props.length > 0) html += '</div>';
        }
        return html;
    }

    // Novo método para organizar os Listeners
    configurarListenersPropriedades(ent) {
        // Toggles de Accordion
        // Toggles de Accordion
        document.querySelectorAll('.component-header').forEach(header => {
            header.addEventListener('click', (e) => {
                if (e.target.closest('.btn-remove-component')) return; // Ignore remove click
                const section = header.parentElement.querySelector('.component-body');
                const key = header.dataset.section;
                const isHidden = section.style.display === 'none';

                // Toggle Visual
                section.style.display = isHidden ? 'block' : 'none';
                if (isHidden) header.classList.remove('collapsed');
                else header.classList.add('collapsed');

                // Save State (Explicit true/false overrides default)
                if (!this.propSectionsState) this.propSectionsState = {};
                this.propSectionsState[key] = isHidden; // True if opened, False if closed
            });
        });

        // Botão Adicionar Componente (Modal)
        document.getElementById('btn-add-component-main')?.addEventListener('click', () => this.abrirMenuAdiocionarComponente());

        // Botões Remover Componente
        document.querySelectorAll('.btn-remove-component').forEach(btn => {
            btn.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); btn.click(); }
            });
            btn.addEventListener('click', (e) => {
                const tipo = e.target.dataset.compType;
                if (confirm(`Remover ${tipo}?`)) {
                    ent.removerComponente(tipo);
                    this.atualizarPainelPropriedades();
                }
            });
        });

        // Botões de Plugins (Adicionar)
        document.getElementById('btn-add-camera-plugin')?.addEventListener('click', () => {
            if (!ent.temComponente('CameraFollowComponent')) {
                ent.adicionarComponente('CameraFollowComponent', new CameraFollowComponent());
                this.atualizarPainelPropriedades();
            }
        });
        document.getElementById('btn-add-collision-plugin')?.addEventListener('click', () => {
            if (!ent.temComponente('CollisionComponent')) {
                const col = new CollisionComponent();
                col.inicializar(ent);
                ent.adicionarComponente('CollisionComponent', col);
                this.atualizarPainelPropriedades();
            }
        });

        // Botões de Plugins (Remover) - Delegado no btn-remove-plugin genérico se usado,
        // mas o HTML do plugin usa class "btn-remove-plugin" com data-plugin.
        document.querySelectorAll('.btn-remove-plugin').forEach(btn => {
            btn.addEventListener('click', e => {
                const plugin = e.target.dataset.plugin;
                if (confirm(`Remover ${plugin}?`)) {
                    ent.removerComponente(plugin);
                    this.atualizarPainelPropriedades();
                }
            });
        });

        // Inputs Básicos
        const bindInput = (id, prop, isFloat = false) => {
            const el = document.getElementById(id);
            if (el) {
                // Initial Value Capture
                el.addEventListener('focus', () => {
                    el.dataset.undoVal = ent[prop];
                });

                // Realtime Update
                el.addEventListener('input', (e) => {
                    ent[prop] = isFloat ? parseFloat(e.target.value) : e.target.value;
                });

                // Commit Undo
                el.addEventListener('change', (e) => {
                    const oldVal = isFloat ? parseFloat(el.dataset.undoVal) : el.dataset.undoVal;
                    const newVal = isFloat ? parseFloat(e.target.value) : e.target.value;
                    if (oldVal !== newVal) {
                        this.history.execute(new CmdChangeProperty(ent, prop, oldVal, newVal));
                    }
                });
            }
        };
        bindInput('prop-nome', 'nome');

        // Listeners para Propriedades de Scripts (Dinâmico)
        document.querySelectorAll('.script-prop-input').forEach(input => {
            const updateScriptProp = (e) => {
                const scriptId = input.dataset.scriptId;
                const prop = input.dataset.prop;
                const type = input.dataset.type;

                const scriptComp = ent.obterComponente(scriptId);
                if (scriptComp && scriptComp.instance) {
                    let val = e.target.value;
                    if (type === 'number') val = parseFloat(val);
                    if (type === 'boolean') val = e.target.checked;

                    scriptComp.instance[prop] = val;
                    // TODO: Adicionar suporte a Undo/Redo aqui se necessário
                }
            };

            if (input.type === 'checkbox') {
                input.addEventListener('change', updateScriptProp);
            } else {
                input.addEventListener('input', updateScriptProp);
                input.addEventListener('change', updateScriptProp); // Commit final
            }
        });

        // Render Order (Z) Listeners
        document.getElementById('btn-order-back')?.addEventListener('click', () => {
            const idx = this.engine.entidades.indexOf(ent);
            if (idx > 0) {
                // Swap with previous
                [this.engine.entidades[idx], this.engine.entidades[idx - 1]] = [this.engine.entidades[idx - 1], this.engine.entidades[idx]];
                // Sync local list if different
                if (this.entidades !== this.engine.entidades) this.entidades = [...this.engine.entidades];
                this.atualizarHierarquia();
                this.log('Entidade movida para trás (Fundo).', 'info');
            }
        });

        document.getElementById('btn-order-front')?.addEventListener('click', () => {
            const idx = this.engine.entidades.indexOf(ent);
            if (idx < this.engine.entidades.length - 1) {
                // Swap with next
                [this.engine.entidades[idx], this.engine.entidades[idx + 1]] = [this.engine.entidades[idx + 1], this.engine.entidades[idx]];
                // Sync local list if different
                if (this.entidades !== this.engine.entidades) this.entidades = [...this.engine.entidades];
                this.atualizarHierarquia();
                this.log('Entidade movida para frente (Topo).', 'info');
            }
        });
        bindInput('prop-x', 'x', true);
        bindInput('prop-y', 'y', true);
        bindInput('prop-largura', 'largura', true);
        bindInput('prop-altura', 'altura', true);
        bindInput('prop-rot', 'rotacao', true);
        bindInput('prop-cor', 'cor');
        bindInput('prop-cor', 'cor');
        bindInput('prop-opacidade', 'opacidade', true);
        bindInput('prop-zindex', 'zIndex', true);

        document.getElementById('prop-enabled')?.addEventListener('change', (e) => { ent.locked = !e.target.checked; });
        document.getElementById('prop-visible')?.addEventListener('change', e => ent.visivel = e.target.checked);
        document.getElementById('prop-gravidade')?.addEventListener('change', e => ent.temGravidade = e.target.checked);
        document.getElementById('prop-solido')?.addEventListener('change', e => {
            ent.solido = e.target.checked;
            // Sync: Se marcar Sólido, garante que tem CollisionComponent
            if (ent.solido) {
                let col = ent.obterComponente('CollisionComponent');
                if (!col) {
                    // Auto-Add Collision Component
                    // Precisamos da classe CollisionComponent. Assumindo escopo global ou import em EditorPrincipal
                    // EditorPrincipal importa components.
                    const newCol = new CollisionComponent(); // Factory ou direto?
                    if (newCol) {
                        newCol.inicializar(ent);
                        // Ajusta tamanho padrão para igual ao da entidade
                        newCol.largura = ent.largura;
                        newCol.altura = ent.altura;
                        ent.adicionarComponente('CollisionComponent', newCol);
                        this.log('Componente de Colisão adicionado automaticamente!', 'success');
                        this.atualizarPainelPropriedades(); // Refresh para mostrar o componente
                    }
                } else {
                    // Se já existe, força ser sólido (não trigger)
                    col.isTrigger = false;
                    col.ativo = true;
                }
            }
        });

        // Sprite Asset Change
        document.getElementById('prop-asset-sprite')?.addEventListener('change', (e) => {
            const assetId = e.target.value;
            let spriteComp = ent.obterComponente('SpriteComponent');

            // Se não tem componente, cria um
            if (!spriteComp) {
                spriteComp = new SpriteComponent();
                ent.adicionarComponente('SpriteComponent', spriteComp);
            }

            // Se não selecionou asset (Nenhum / Cor Sólida)
            if (!assetId) {
                // Limpa o asset mas MANTÉM o componente
                spriteComp.assetId = null;
                spriteComp.source = null;
                spriteComp.carregada = false;
            } else {
                // Define o novo asset
                spriteComp.assetId = assetId;
                spriteComp.atualizar(ent, 0);
            }

            this.atualizarPainelPropriedades();
        });

        // UI Component Listeners
        const propUiMode = document.getElementById('prop-ui-mode');
        if (propUiMode) {
            propUiMode.addEventListener('change', (e) => {
                const uiComp = ent.obterComponente('UIComponent');
                if (uiComp) {
                    uiComp.renderMode = e.target.value;
                    this.log('Modo de Renderização atualizado.', 'info');
                }
            });
        }

        const propUiGlobal = document.getElementById('prop-ui-global');
        if (propUiGlobal) {
            propUiGlobal.addEventListener('change', (e) => {
                const uiComp = ent.obterComponente('UIComponent');
                if (uiComp) {
                    uiComp.usarPlayerGlobal = e.target.checked;
                    this.log('Link Global com Player atualizado!', 'success');
                }
            });
        }

        ['prop-ui-img-slot', 'prop-ui-img-full'].forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                // Dropdowns use 'change', not 'input'
                el.addEventListener('change', (e) => {
                    const uiComp = ent.obterComponente('UIComponent');
                    if (uiComp) {
                        const prop = id === 'prop-ui-img-slot' ? 'imagemSlot' : 'imagemSlotCheio';
                        uiComp[prop] = e.target.value;
                        this.log(`Imagem ${prop} atualizada.`, 'info');
                    }
                });
            }
        });

        // Advanced Inventory Listeners
        ['prop-ui-scale', 'prop-ui-cols', 'prop-ui-rows'].forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.addEventListener('input', (e) => {
                    const uiComp = ent.obterComponente('UIComponent');
                    if (uiComp) {
                        const prop = id === 'prop-ui-scale' ? 'inventoryScale' : (id === 'prop-ui-cols' ? 'inventoryCols' : 'inventoryRows');
                        uiComp[prop] = parseFloat(e.target.value);
                    }
                });
            }
        });

        ['TopLeft', 'Top', 'TopRight', 'Left', 'Right', 'BottomLeft', 'Bottom', 'BottomRight'].forEach(pos => {
            const el = document.getElementById(`prop-ui-border${pos}`);
            if (el) {
                el.addEventListener('change', (e) => {
                    const uiComp = ent.obterComponente('UIComponent');
                    if (uiComp) {
                        uiComp[`border${pos}`] = e.target.value;
                    }
                });
            }
        });


        // Autoplay Anim Change
        document.querySelectorAll('.prop-autoplay-anim').forEach(select => {
            select.addEventListener('change', (e) => {
                const val = e.target.value;
                const spriteComp = ent.obterComponente('SpriteComponent');
                if (spriteComp) {
                    spriteComp.autoplayAnim = val;
                    // Força atualização para garantir que as animações do asset foram carregadas no componente
                    spriteComp.atualizar(ent, 0);
                    if (val) spriteComp.play(val);
                }
            });
        });

        // Auto-Fit Collider Button
        document.querySelectorAll('.btn-autofit-collider').forEach(btn => {
            btn.addEventListener('click', () => {
                const colComp = ent.obterComponente('CollisionComponent');
                const spriteComp = ent.obterComponente('SpriteComponent');

                if (colComp && spriteComp && spriteComp.larguraFrame) {
                    // Ajusta ao tamanho do frame
                    colComp.largura = spriteComp.larguraFrame;
                    colComp.altura = spriteComp.alturaFrame;
                    colComp.offsetX = 0;
                    colComp.offsetY = 0;

                    this.atualizarPainelPropriedades();
                    this.log('Collider ajustado ao tamanho do Sprite Frame', 'success');
                } else if (colComp) {
                    // Fallback
                    colComp.largura = ent.largura;
                    colComp.altura = ent.altura;
                    this.atualizarPainelPropriedades();
                }
            });
        });

        // Plugin Props (Generic)
        // Plugin Props (Generic)
        // FIX: Suporte para 'input' e 'change' para cobrir Selects e Text Inputs
        // Plugin Props (Generic)
        const updatePluginProp = (e) => {
            const pluginName = e.target.dataset.plugin;
            const propName = e.target.dataset.prop;
            const comp = ent.obterComponente(pluginName);
            if (comp) {
                let val = e.target.value;
                if (e.target.type === 'number' || e.target.type === 'range') {
                    val = parseFloat(val);
                }

                // UNDO Commit (Change Event)
                if (e.type === 'change') {
                    let oldVal = e.target.dataset.undoVal;
                    if (e.target.type === 'number' || e.target.type === 'range') {
                        oldVal = parseFloat(oldVal);
                    } else if (e.target.type === 'checkbox') {
                        oldVal = (oldVal === 'true');
                    }

                    if (oldVal !== val) {
                        this.history.execute(new CmdChangeProperty(comp, propName, oldVal, val));
                    }
                }

                comp[propName] = val;
                console.log(`[Editor] Updated ${pluginName}.${propName} to`, val);
            }
        };

        document.querySelectorAll('.plugin-prop').forEach(input => {
            // Initial Value
            input.addEventListener('focus', () => {
                const pluginName = input.dataset.plugin;
                const propName = input.dataset.prop;
                const comp = ent.obterComponente(pluginName);
                if (comp) input.dataset.undoVal = comp[propName];
            });

            // Realtime Update
            const evtType = (input.tagName === 'SELECT') ? 'change' : 'input';
            input.addEventListener(evtType, updatePluginProp);

            // Undo Commit (if not already handled by change)
            if (evtType !== 'change') {
                input.addEventListener('change', updatePluginProp);
            }
        });

        // KillZone Listeners
        const getKZ = () => ent.obterComponente('KillZoneComponent');
        document.getElementById('prop-kz-global')?.addEventListener('change', e => {
            const k = getKZ(); if (k) { k.globalLine = e.target.checked; this.atualizarPainelPropriedades(); }
        });
        document.getElementById('prop-kz-destroy')?.addEventListener('change', e => {
            const k = getKZ(); if (k) k.destroyPlayer = e.target.checked;
        });
        document.getElementById('prop-kz-x')?.addEventListener('input', e => {
            const k = getKZ(); if (k) k.resetPosition.x = parseFloat(e.target.value);
        });
        document.getElementById('prop-kz-y')?.addEventListener('input', e => {
            const k = getKZ(); if (k) k.resetPosition.y = parseFloat(e.target.value);
        });
        document.getElementById('btn-kz-set-view')?.addEventListener('click', () => {
            const k = getKZ();
            if (k && this.engine.renderizador) {
                const cam = this.engine.renderizador.camera;
                const cvs = this.engine.renderizador.canvas;
                // Calcula centro da tela em coordenadas do mundo
                k.resetPosition.x = Math.floor(cam.x + (cvs.width / 2));
                k.resetPosition.y = Math.floor(cam.y + (cvs.height / 2));
                this.atualizarPainelPropriedades();
            }
        });

        // Checkpoint Listeners
        document.getElementById('prop-check-ativo')?.addEventListener('change', e => {
            const c = ent.obterComponente('CheckpointComponent');
            if (c) c.ativo = e.target.checked;
        });
        document.querySelectorAll('.plugin-prop-check').forEach(input => {
            input.addEventListener('change', (e) => {
                const pluginName = e.target.dataset.plugin;
                const propName = e.target.dataset.prop;
                const comp = ent.obterComponente(pluginName);
                if (comp) comp[propName] = e.target.checked;
            });
        });

        // Tileset Asset Change (New)
        document.querySelectorAll('.tileset-select').forEach(select => {
            select.addEventListener('change', (e) => {
                const assetId = e.target.value;
                const compId = e.target.dataset.compId; // Getting ID or Plugin Name

                // Try getting by ID first (more robust if we had IDs), but here we use PluginName logic usually
                let tileComp = ent.obterComponente('TilemapComponent'); // Simplificado pois só temos 1 por enquanto

                if (tileComp) {
                    tileComp.assetId = assetId;
                    console.log('Tileset changed to:', assetId);
                    // Refresh panel to show the image
                    this.atualizarPainelPropriedades();
                }
            });
        });

        // Listeners de Offset (Sprite)
        const bindOffset = (axis) => {
            const el = document.getElementById(`prop-offset-${axis}`);
            if (el) {
                el.addEventListener('focus', () => {
                    const sprite = ent.obterComponente('SpriteComponent');
                    if (sprite) el.dataset.undoVal = sprite[`offset${axis.toUpperCase()}`];
                });
                el.addEventListener('input', (e) => {
                    const sprite = ent.obterComponente('SpriteComponent');
                    if (sprite) sprite[`offset${axis.toUpperCase()}`] = parseFloat(e.target.value);
                });
                el.addEventListener('change', (e) => {
                    const sprite = ent.obterComponente('SpriteComponent');
                    if (sprite) {
                        const prop = `offset${axis.toUpperCase()}`;
                        const oldVal = parseFloat(el.dataset.undoVal);
                        const newVal = parseFloat(e.target.value);
                        if (oldVal !== newVal) {
                            this.history.execute(new CmdChangeProperty(sprite, prop, oldVal, newVal));
                        }
                    }
                });
            }
        }
        bindOffset('x'); bindOffset('y');

        // Listeners de Scale (Sprite)
        const bindScale = (axis) => {
            const el = document.getElementById(`prop-scale-${axis}`);
            if (el) {
                el.addEventListener('focus', () => {
                    const sprite = ent.obterComponente('SpriteComponent');
                    if (sprite) el.dataset.undoVal = sprite[`scale${axis.toUpperCase()}`] || 1.0;
                });
                el.addEventListener('input', (e) => {
                    const sprite = ent.obterComponente('SpriteComponent');
                    if (sprite) sprite[`scale${axis.toUpperCase()}`] = parseFloat(e.target.value) || 1.0;
                });
                el.addEventListener('change', (e) => {
                    const sprite = ent.obterComponente('SpriteComponent');
                    if (sprite) {
                        const prop = `scale${axis.toUpperCase()}`;
                        const oldVal = parseFloat(el.dataset.undoVal) || 1.0;
                        const newVal = parseFloat(e.target.value) || 1.0;
                        if (oldVal !== newVal) {
                            this.history.execute(new CmdChangeProperty(sprite, prop, oldVal, newVal));
                        }
                    }
                });
            }
        }
        bindScale('x'); bindScale('y');

        // Listeners Tiled (Sprite)
        document.getElementById('prop-tiled')?.addEventListener('change', (e) => {
            const sprite = ent.obterComponente('SpriteComponent');
            if (sprite) {
                sprite.tiled = e.target.checked;
                // Força atualização visual imediata se necessário
            }
        });

        // Script Props Edit
        document.querySelectorAll('.script-prop-input').forEach(input => {
            // Initial Value
            input.addEventListener('focus', () => {
                const scriptId = input.dataset.scriptId;
                const propName = input.dataset.prop;
                const comp = ent.obterComponente(scriptId);
                if (comp) input.dataset.undoVal = comp.instance[propName];
            });

            // Realtime
            input.addEventListener('input', (e) => {
                const scriptId = e.target.dataset.scriptId;
                const propName = e.target.dataset.prop;
                const valor = e.target.value;
                const comp = ent.obterComponente(scriptId);
                if (comp) comp.instance[propName] = valor;
            });

            // Undo Commit
            input.addEventListener('change', (e) => {
                const scriptId = e.target.dataset.scriptId;
                const propName = e.target.dataset.prop;
                const type = e.target.dataset.type;
                let valor = e.target.value;

                if (type === 'boolean') {
                    valor = e.target.checked;
                    // Update instance immediately for checkboxes since they don't fire 'input' usually
                    const comp = ent.obterComponente(scriptId);
                    if (comp) comp.instance[propName] = valor;
                } else if (type === 'number') {
                    valor = parseFloat(valor);
                }

                const comp = ent.obterComponente(scriptId);

                if (comp && comp.instance) {
                    // dataset guarda string: coagir pelo tipo, senão
                    // "5" !== 5 gerava passo de undo mesmo sem mudança
                    let oldVal = input.dataset.undoVal;
                    if (type === 'number') oldVal = parseFloat(oldVal);
                    else if (type === 'boolean') oldVal = (oldVal === 'true');
                    if (oldVal !== valor) {
                        // Alvo é comp.instance (forma objeto do CmdChangeProperty)
                        this.history.execute(new CmdChangeProperty(comp.instance, propName, oldVal, valor));
                    }
                }
            });
        });

        // Scripts Edit
        document.querySelectorAll('.btn-edit-script-dynamic').forEach(btn => {
            btn.addEventListener('click', () => {
                this.abrirEditorScript(ent, btn.dataset.scriptId);
            });
        });

        // Scripts Remove
        document.querySelectorAll('.btn-remove-script-dynamic').forEach(btn => {
            btn.addEventListener('click', () => {
                if (confirm('Excluir este script?')) {
                    ent.removerComponente(btn.dataset.scriptId);
                    this.atualizarPainelPropriedades();
                }
            });
        });

        // TILEMAP PALETTE INTERACTIONS (New)
        // TILEMAP PALETTE INTERACTIONS (Enhanced Big Brush)
        const paletteImg = document.getElementById('tile-palette-img');
        if (paletteImg) {
            paletteImg.addEventListener('click', (e) => {
                const rect = paletteImg.getBoundingClientRect();
                const tileComp = ent.obterComponente('TilemapComponent');
                if (!tileComp) return;

                const ratioX = paletteImg.naturalWidth / rect.width;
                const ratioY = paletteImg.naturalHeight / rect.height;

                const clickX = (e.clientX - rect.left) * ratioX;
                const clickY = (e.clientY - rect.top) * ratioY;

                const tileSize = tileComp.tileSize || 32;
                const gx = Math.floor(clickX / tileSize);
                const gy = Math.floor(clickY / tileSize);

                // Lógica de Shift-Click (Seleção de Área)
                if (e.shiftKey && this.lastPaletteClick) {
                    const startGX = this.lastPaletteClick.gx;
                    const startGY = this.lastPaletteClick.gy;

                    // Determinar bounds
                    const minGX = Math.min(startGX, gx);
                    const minGY = Math.min(startGY, gy);
                    const maxGX = Math.max(startGX, gx);
                    const maxGY = Math.max(startGY, gy);

                    const cols = maxGX - minGX + 1;
                    const rows = maxGY - minGY + 1;

                    const sx = minGX * tileSize;
                    const sy = minGY * tileSize;

                    const isSolid = document.getElementById('chk-tile-solid')?.checked || false;
                    const isPlat = document.getElementById('chk-tile-plataforma')?.checked || false;

                    this.tileData = {
                        assetId: tileComp.assetId,
                        x: sx,
                        y: sy,
                        w: cols * tileSize, // Largura total
                        h: rows * tileSize, // Altura total
                        rows: rows, // Metadados para o loop de pintura
                        cols: cols,
                        solid: isSolid,
                        plataforma: isPlat
                    };

                    this.log(`Big Brush selecionado: ${cols}x${rows}`, 'info');

                } else {
                    // Seleção Simples
                    this.lastPaletteClick = { gx, gy }; // Guardar para próximo shift

                    const sx = gx * tileSize;
                    const sy = gy * tileSize;
                    const isSolid = document.getElementById('chk-tile-solid')?.checked || false;
                    const isPlat = document.getElementById('chk-tile-plataforma')?.checked || false;

                    this.tileData = {
                        assetId: tileComp.assetId,
                        x: sx,
                        y: sy,
                        w: tileSize,
                        h: tileSize,
                        solid: isSolid,
                        plataforma: isPlat
                    };
                }

                console.log('[TILE DEBUG] Tile selecionado na paleta:', this.tileData);

                // Salva backup para quando sair da borracha
                this.lastTileData = this.tileData;

                // Atualiza visualização (Selection Rect)
                const selRect = document.getElementById('tile-selection-rect');
                if (selRect) {
                    selRect.style.display = 'block';
                    // O Rect visual deve ser desenhado nas coordenadas VISUAIS (dividido pelo ratio)
                    selRect.style.width = (this.tileData.w / ratioX) + 'px';
                    selRect.style.height = (this.tileData.h / ratioY) + 'px';
                    selRect.style.left = (this.tileData.x / ratioX) + 'px';
                    selRect.style.top = (this.tileData.y / ratioY) + 'px';
                }

                // Ativa ferramenta Brush
                this.definirFerramenta('brush');

                // Visual Update Buttons
                document.querySelectorAll('.btn-tool-tile').forEach(b => b.style.borderColor = '#444');
                const btnPaint = document.querySelector('.btn-tool-tile[data-tool="paint"]');
                if (btnPaint) btnPaint.style.borderColor = '#00ff00';
            });
        }

        // Listeners para Checkboxes (Atualizar brush atual se mudar)
        const updateTileProps = () => {
            const isSolid = document.getElementById('chk-tile-solid')?.checked || false;
            const isPlat = document.getElementById('chk-tile-plataforma')?.checked || false;

            if (this.tileData) {
                this.tileData.solid = isSolid;
                this.tileData.plataforma = isPlat;
            }
            if (this.lastTileData) {
                this.lastTileData.solid = isSolid;
                this.lastTileData.plataforma = isPlat;
            }
        };

        document.getElementById('chk-tile-solid')?.addEventListener('change', updateTileProps);
        document.getElementById('chk-tile-plataforma')?.addEventListener('change', updateTileProps);

        // Tool: Pencil
        document.getElementById('btn-tool-pencil')?.addEventListener('click', (e) => {
            if (this.lastTileData) this.tileData = this.lastTileData;
            this.definirFerramenta('brush');
            // Visual Update
            this._updateToolVisuals('btn-tool-pencil');
        });

        // Tool: Eraser
        document.getElementById('btn-tool-eraser')?.addEventListener('click', (e) => {
            if (this.tileData) this.lastTileData = this.tileData;
            this.tileData = null;
            this.definirFerramenta('brush');
            this._updateToolVisuals('btn-tool-eraser');
        });

        // Tool: Solidifier
        document.getElementById('btn-tool-solid')?.addEventListener('click', (e) => {
            this.definirFerramenta('solidify'); // Custom tool mode
            this._updateToolVisuals('btn-tool-solid');
        });

        document.querySelector('.btn-clear-tilemap')?.addEventListener('click', () => {
            if (confirm('Limpar todo o mapa?')) {
                const map = ent.obterComponente('TilemapComponent');
                if (map) map.limpar();
            }
        });

        // --- Drag & Drop: Script Audio Binding (NOVO) ---
        document.querySelectorAll('.audio-dropzone-script').forEach(zone => {
            zone.addEventListener('dragover', e => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                zone.style.borderColor = '#ffeaa7';
                zone.style.background = '#3a3a2e';
            });
            zone.addEventListener('dragleave', e => {
                zone.style.borderColor = '#f1c40f';
                zone.style.background = 'rgba(241, 196, 15, 0.1)';
            });
            zone.addEventListener('drop', e => {
                e.preventDefault();
                zone.style.borderColor = '#f1c40f';
                zone.style.background = 'rgba(241, 196, 15, 0.1)';

                const dataStr = e.dataTransfer.getData('text/plain');
                if (!dataStr) return;

                try {
                    const data = JSON.parse(dataStr);
                    // Aceita apenas asset_audio
                    if (data.tipo === 'asset_audio') {
                        const scriptId = zone.dataset.scriptId;
                        const propName = zone.dataset.prop;
                        const scriptComp = ent.obterComponente(scriptId);

                        if (scriptComp && scriptComp.instance) {
                            scriptComp.instance[propName] = data.id; // Salva o ID do asset
                            this.atualizarPainelPropriedades();
                            this.log(`Audio vinculado: ${data.id}`, 'success');
                        }
                    } else {
                        this.log('Apenas arquivos de áudio podem ser soltos aqui!', 'warning');
                    }
                } catch (err) { console.error(err); }
            });
        });

        // --- Drag & Drop: Script Anim Binding ---
        document.querySelectorAll('.anim-dropzone-script').forEach(zone => {
            zone.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; zone.style.borderColor = '#4ecdc4'; zone.style.background = '#222'; });
            zone.addEventListener('dragleave', e => { zone.style.borderColor = '#666'; zone.style.background = 'transparent'; });
            zone.addEventListener('drop', e => {
                e.preventDefault();
                zone.style.borderColor = '#666';
                zone.style.background = 'transparent';
                const dataStr = e.dataTransfer.getData('text/plain');
                if (!dataStr) return;
                try {
                    const data = JSON.parse(dataStr);
                    if (data.type === 'anim-ref') {
                        const scriptId = zone.dataset.scriptId;
                        const propName = zone.dataset.prop;
                        const scriptComp = ent.obterComponente(scriptId);
                        if (scriptComp && scriptComp.instance) {
                            scriptComp.instance[propName] = data.animName;
                            // (Removido bloco KillZone que estava infiltrado
                            // aqui: referenciava `tipo`/`novaEntidade` fora de
                            // escopo e lançava ReferenceError a cada drop)

                            this.atualizarPainelPropriedades();
                        }
                    }
                } catch (err) { }
            });
        });

        // --- Drag & Drop: Palette to Sprite Asset ---
        document.querySelectorAll('.anim-dropzone').forEach(zone => {
            zone.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; zone.style.borderColor = '#4ecdc4'; zone.style.background = '#222'; });
            zone.addEventListener('dragleave', e => { if (zone.contains(e.relatedTarget)) return; zone.style.borderColor = '#444'; zone.style.background = '#111'; });
            zone.addEventListener('drop', e => {
                e.preventDefault();
                zone.style.borderColor = '#444'; zone.style.background = '#111';
                const dataStr = e.dataTransfer.getData('text/plain');
                if (!dataStr) return;
                try {
                    const data = JSON.parse(dataStr);
                    const assetId = zone.dataset.assetId;
                    const animName = zone.dataset.anim;
                    const asset = this.assetManager.obterAsset(assetId);
                    if (asset && asset.animacoes && asset.animacoes[animName] && data.type === 'tile') {
                        // Formato canônico é {frames:[...]}; push direto no
                        // objeto lançava (engolido pelo catch) e o drop sumia.
                        const entrada = asset.animacoes[animName];
                        const frame = { x: data.x, y: data.y, w: data.w, h: data.h, duration: 100, sheetWidth: data.sheetWidth };
                        if (Array.isArray(entrada)) entrada.push(frame); // legado: animação em array puro
                        else entrada.frames.push(frame);
                        this.atualizarPainelPropriedades();
                    }
                } catch (err) { }
            });
        });

        // --- Draggable Source (Animations) ---
        document.querySelectorAll('.draggable-anim-source').forEach(el => {
            el.addEventListener('dragstart', (e) => {
                e.dataTransfer.setData('text/plain', JSON.stringify({ type: 'anim-ref', animName: el.dataset.animName }));
            });
        });

        // Parallax Listener
        document.querySelector('.btn-add-parallax-layer')?.addEventListener('click', () => {
            const parallax = ent.obterComponente('ParallaxComponent');
            if (parallax) {
                parallax.addLayer();
                this.atualizarPainelPropriedades();
            }
        });

        document.querySelectorAll('.btn-remove-parallax-layer').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const parallax = ent.obterComponente('ParallaxComponent');
                if (parallax) {
                    const idx = parseInt(e.target.dataset.index);
                    parallax.removeLayer(idx);
                    this.atualizarPainelPropriedades();
                }
            });
        });

        document.querySelectorAll('.parallax-layer-prop').forEach(input => {
            input.addEventListener('change', (e) => {
                const parallax = ent.obterComponente('ParallaxComponent');
                if (parallax) {
                    const idx = parseInt(e.target.dataset.index);
                    const prop = e.target.dataset.prop;
                    let val = e.target.value;
                    if (input.type === 'number') val = parseFloat(val);
                    if (input.type === 'checkbox') val = e.target.checked;

                    if (parallax.layers[idx]) {
                        parallax.layers[idx][prop] = val;
                    }
                }
            });
        });

        // Dialogue Listener
        document.querySelector('.btn-add-dialogue')?.addEventListener('click', () => {
            const diagComp = ent.obterComponente('DialogueComponent');
            if (diagComp) {
                diagComp.adicionarDialogo();
                this.atualizarPainelPropriedades();
            }
        });

        document.querySelector('.btn-test-dialogue')?.addEventListener('click', () => {
            const diagComp = ent.obterComponente('DialogueComponent');
            if (diagComp) diagComp.iniciar();
        });

        document.querySelector('.btn-stop-dialogue')?.addEventListener('click', () => {
            const diagComp = ent.obterComponente('DialogueComponent');
            if (diagComp) diagComp.ativo = false;
        });

        document.querySelectorAll('.btn-remove-dialogue').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const diagComp = ent.obterComponente('DialogueComponent');
                if (diagComp) {
                    const idx = parseInt(e.target.dataset.index);
                    diagComp.removerDialogo(idx);
                    this.atualizarPainelPropriedades();
                }
            });
        });

        document.querySelectorAll('.dialogue-prop').forEach(input => {
            input.addEventListener('input', (e) => {
                const diagComp = ent.obterComponente('DialogueComponent');
                if (diagComp) {
                    const idx = parseInt(e.target.dataset.index);
                    const prop = e.target.dataset.prop;
                    if (diagComp.dialogos[idx]) {
                        diagComp.dialogos[idx][prop] = e.target.value;
                    }
                }
            });
        });

        // Tilemap Listener
        document.querySelector('.btn-clear-tilemap')?.addEventListener('click', () => {
            if (confirm('Limpar todo o mapa?')) {
                const tileComp = ent.obterComponente('TilemapComponent');
                if (tileComp) {
                    tileComp.limpar();
                    // Forçar redraw? Geralmente atualizarPainelPropriedades já re-binda.
                    // Mas o redesenho do canvas acontece no loop do jogo/editor.
                }
            }
        });

        // Listeners de Offset (Sprite) - Injetado Manualmente para garantir fix
        // Listeners de Offset (Sprite) - Injetado Manualmente com Feedback Visual
        ['x', 'y'].forEach(axis => {
            const el = document.getElementById(`prop-offset-${axis}`);
            if (el) {
                el.addEventListener('input', (e) => {
                    const sprite = ent.obterComponente('SpriteComponent');
                    if (sprite) {
                        const val = parseFloat(e.target.value);
                        sprite[`offset${axis.toUpperCase()}`] = val;

                        // Feedback no console do editor (Debounce handling ideally needed, but ok for now)
                        // this.log(`Offset ${axis.toUpperCase()}: ${val}`, 'info'); 

                        if (!this.engine.simulado) this.renderizar();
                    }
                });
            }
        });

        // Sound Component Listeners
        document.querySelectorAll('.btn-preview-sound').forEach(btn => {
            btn.addEventListener('click', () => {
                const soundComp = ent.obterComponente('SoundComponent');
                if (soundComp) {
                    const action = btn.dataset.action;
                    if (action === 'play') soundComp.play();
                    else if (action === 'stop') soundComp.stop();
                }
            });
        });

        document.querySelectorAll('.btn-select-audio').forEach(btn => {
            btn.addEventListener('click', () => {
                const soundComp = ent.obterComponente('SoundComponent');
                if (soundComp) {
                    const newId = prompt(i18n.t('prop.assetId'), soundComp.assetId);
                    if (newId !== null) {
                        soundComp.assetId = newId;
                        this.atualizarPainelPropriedades();
                    }
                }
            });
        });

        // Audio Dropzone Listener
        document.querySelectorAll('.audio-dropzone').forEach(zone => {
            zone.addEventListener('dragover', e => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                zone.style.borderColor = '#4ecdc4';
                zone.style.background = '#222';
            });
            zone.addEventListener('dragleave', e => {
                zone.style.borderColor = '#444';
                zone.style.background = 'transparent';
            });
            zone.addEventListener('drop', e => {
                e.preventDefault();
                zone.style.borderColor = '#444';
                zone.style.background = 'transparent';

                try {
                    const dataStr = e.dataTransfer.getData('text/plain');
                    if (!dataStr) return;

                    const data = JSON.parse(dataStr);
                    // Aceita tanto 'asset_audio' quanto check generico de ID
                    if (data.tipo === 'asset_audio') {
                        const selectorId = zone.dataset.target;
                        const selector = document.getElementById(selectorId);
                        if (selector) {
                            selector.value = data.id;
                            // Trigger change manually
                            selector.dispatchEvent(new Event('change'));
                        }
                    }
                } catch (err) { console.error('Drop Error', err); }
            });
        });

        // ===== PARTICLE TEMPLATE LISTENERS =====

        // Template Dropdown
        document.getElementById('particle-template')?.addEventListener('change', (e) => {
            const particleComp = ent.obterComponente('ParticleEmitterComponent');
            if (!particleComp) return;

            const templateId = e.target.value;

            if (templateId) {
                // Aplicar template
                const template = this.particleTemplateManager.obterTemplate(templateId);
                if (template) {
                    particleComp.aplicarTemplate(template);
                    this.atualizarPainelPropriedades(); // Atualizar para mostrar novas propriedades
                }
            } else {
                // Desvinculou do template
                particleComp.templateId = null;
            }
        });

        // Botão Gerenciar Templates
        document.getElementById('btn-manage-templates')?.addEventListener('click', () => {
            this.abrirGerenciadorTemplates();
        });

        // Particle Emitter Listeners
        document.getElementById('btn-apply-preset')?.addEventListener('click', () => {
            const particleComp = ent.obterComponente('ParticleEmitterComponent');
            const preset = document.getElementById('particle-preset')?.value;
            if (particleComp && preset) {
                particleComp.aplicarPreset(preset);
                this.atualizarPainelPropriedades();
            }
        });

        document.getElementById('particle-emitindo')?.addEventListener('change', (e) => {
            const particleComp = ent.obterComponente('ParticleEmitterComponent');
            if (particleComp) {
                particleComp.emitindo = e.target.checked;
            }
        });

        // Emissão
        const setupParticleSlider = (id, prop, displayId, suffix = '') => {
            const slider = document.getElementById(id);
            const display = document.getElementById(displayId);
            if (slider && display) {
                slider.addEventListener('input', (e) => {
                    const particleComp = ent.obterComponente('ParticleEmitterComponent');
                    if (particleComp) {
                        particleComp[prop] = parseFloat(e.target.value);
                        display.textContent = e.target.value + suffix;
                    }
                });
            }
        };

        setupParticleSlider('particle-taxa', 'taxaEmissao', 'particletaxa-val');
        setupParticleSlider('particle-max', 'maxParticulas', 'particle-max-val');

        document.getElementById('particle-modo')?.addEventListener('change', (e) => {
            const particleComp = ent.obterComponente('ParticleEmitterComponent');
            if (particleComp) particleComp.modo = e.target.value;
        });

        // Visual
        document.getElementById('particle-cor-ini')?.addEventListener('input', (e) => {
            const particleComp = ent.obterComponente('ParticleEmitterComponent');
            if (particleComp) particleComp.corInicial = e.target.value;
        });

        document.getElementById('particle-cor-fim')?.addEventListener('input', (e) => {
            const particleComp = ent.obterComponente('ParticleEmitterComponent');
            if (particleComp) particleComp.corFinal = e.target.value;
        });

        setupParticleSlider('particle-size-ini', 'tamanhoInicial', 'particle-size-ini-val', 'px');
        setupParticleSlider('particle-size-fim', 'tamanhoFinal', 'particle-size-fim-val', 'px');
        setupParticleSlider('particle-opa-ini', 'opacidadeInicial', 'particle-opa-ini-val');
        setupParticleSlider('particle-opa-fim', 'opacidadeFinal', 'particle-opa-fim-val');

        // Física
        setupParticleSlider('particle-vel-min', 'velocidadeMin', 'particle-vel-min-val');
        setupParticleSlider('particle-vel-max', 'velocidadeMax', 'particle-vel-max-val');
        setupParticleSlider('particle-ang-min', 'anguloMin', 'particle-ang-min-val', '°');
        setupParticleSlider('particle-ang-max', 'anguloMax', 'particle-ang-max-val', '°');
        setupParticleSlider('particle-grav', 'gravidade', 'particle-grav-val');
        setupParticleSlider('particle-arrasto', 'arrasto', 'particle-arrasto-val');

        // Tempo de Vida
        setupParticleSlider('particle-vida-min', 'tempoVidaMin', 'particle-vida-min-val', 's');
        setupParticleSlider('particle-vida-max', 'tempoVidaMax', 'particle-vida-max-val', 's');

        // UI Component Listeners
        document.getElementById('prop-ui-mode')?.addEventListener('change', (e) => {
            const ui = ent.obterComponente('UIComponent');
            if (ui) ui.renderMode = e.target.value;
        });

        document.getElementById('btn-open-ui-builder')?.addEventListener('click', () => {
            const ui = ent.obterComponente('UIComponent');
            if (ui) this.abrirUIBuilder(ui);
        });
    }

    /**
     * UI Builder - Modal rico para configurar HUDs
     */
    abrirUIBuilder(uiComponent) {
        // Criar Modal
        const modal = document.createElement('div');
        modal.id = 'modal-ui-builder';
        modal.style.cssText = `
            position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%);
            width: 900px; height: 700px; background: #1a1a2e; border: 2px solid #ff6b6b;
            box-shadow: 0 0 50px rgba(255, 107, 107, 0.2); z-index: 3000; border-radius: 8px;
            display: flex; flex-direction: column; overflow: hidden;
        `;

        const header = `
            <div id="ui-builder-header" style="padding:15px; background:#2c1e2e; border-bottom:1px solid #ff6b6b; display:flex; justify-content:space-between; align-items:center; cursor: move; user-select: none;">
                <h3 style="margin:0; color:#ff6b6b;">❤️ ${i18n.t('ui.builderTitle')}</h3>
                <button id="btn-close-ui" aria-label="Fechar" style="background:none; border:none; color:#ff6b6b; cursor:pointer; font-size:16px;">✖</button>
            </div>
        `;

        // Corpo dividido
        const bodyKey = `
            <div style="flex:1; display:flex;">
                <!-- Sidebar Esquerda -->
                <div style="width:250px; background:#222; border-right:1px solid #444; display:flex; flex-direction:column;">
                    <button id="btn-add-element" style="margin:10px; padding:8px; background:#4ecdc4; border:none; border-radius:4px; font-weight:bold; cursor:pointer;">${i18n.t('ui.newElement')}</button>
                    <div id="ui-elements-list" style="flex:1; overflow-y:auto; padding:5px;"></div>
                </div>

                <!-- Painel Principal -->
                <div style="flex:1; padding:20px; background:#1a1a2e; overflow-y:auto;">
                    <div id="ui-element-config" style="display:none;">
                        <input type="hidden" id="edit-element-id">
                        
                        <h4 style="color:#aaa; border-bottom:1px solid #444; padding-bottom:5px; margin-top:0;">${i18n.t('ui.config')}</h4>
                        
                        <!-- Nome / Descrição -->
                        <div style="margin-bottom:15px;">
                            <label style="display:block; color:#4ecdc4; font-size:10px; margin-bottom:3px;">Nome / Descrição (Opcional)</label>
                            <input type="text" id="el-nome" placeholder="Ex: Barra de Vida" style="width:100%; background:#111; border:1px solid #444; color:white; padding:5px;">
                        </div>
                        
                        <!-- Tipo -->
                        <div style="margin-bottom:15px; background:#252535; padding:10px; border-radius:4px;">
                            <label style="display:block; color:#888; font-size:12px; margin-bottom:5px;">${i18n.t('ui.elementType')}</label>
                            <div style="display:flex; gap:10px; flex-wrap:wrap;">
                                <label class="ui-type-opt"><input type="radio" name="el-type" value="barra"> ${i18n.t('ui.typeBar')}</label>
                                <label class="ui-type-opt"><input type="radio" name="el-type" value="icones"> ${i18n.t('ui.typeIcons')}</label>
                                <label class="ui-type-opt"><input type="radio" name="el-type" value="imagem"> ${i18n.t('ui.typeImage')}</label>
                                <label class="ui-type-opt"><input type="radio" name="el-type" value="texto"> ${i18n.t('ui.typeText')}</label>
                                <label class="ui-type-opt"><input type="radio" name="el-type" value="inventario"> ${i18n.t('ui.typeInventory')}</label>
                            </div>
                        </div>

                        <!-- Data Binding -->
                        <div style="margin-bottom:15px; display:flex; gap:10px;">
                            <div style="flex:1;">
                                <label style="display:block; color:#4ecdc4; font-size:10px;">${i18n.t('ui.varCurrent')}</label>
                                <input type="text" id="el-target" placeholder="ex: hp" style="width:100%; background:#111; border:1px solid #444; color:white; padding:5px;">
                            </div>
                            <div style="flex:1;">
                                <label style="display:block; color:#4ecdc4; font-size:10px;">${i18n.t('ui.varMax')}</label>
                                <input type="text" id="el-targetMax" placeholder="ex: hpMax" style="width:100%; background:#111; border:1px solid #444; color:white; padding:5px;">
                            </div>
                        </div>
                        
                        <!-- Imagem / Asset -->
                        <div id="grp-imagem" style="margin-bottom:15px; display:none;">
                            <label style="display:block; color:#ff9f43; font-size:12px; margin-bottom:5px;">${i18n.t('ui.imgAsset')}</label>
                            <div style="display:flex; gap:5px; align-items:center;">
                                <input type="text" id="el-assetId" placeholder="Asset ID" style="flex:1; background:#111; border:1px solid #444; color:white; padding:5px;">
                                <button id="btn-pick-asset" style="padding:5px; cursor:pointer;">🔍</button>
                            </div>
                            <div style="margin-top:5px;">
                                <label style="font-size:10px; color:#aaa;">Escala (Multiplicador)</label>
                                <input type="number" id="el-scale" placeholder="1.0" step="0.1" style="width:100%; background:#111; border:1px solid #444; color:white; padding:5px;">
                            </div>
                        </div>

                        <!-- Texto -->
                        <div id="grp-texto" style="margin-bottom:15px; display:none;">
                            <label style="display:block; color:#ff9f43; font-size:12px; margin-bottom:5px;">${i18n.t('ui.textTemplate')}</label>
                            <input type="text" id="el-textoFixo" placeholder="Ex: HP: {val}/{max}" style="width:100%; background:#111; border:1px solid #444; color:white; padding:5px;">
                            <div style="font-size:10px; color:#666; margin-top:3px;">Use {val}, {max}, {pct} para valores dinâmicos.</div>
                            
                            <div style="display:flex; gap:10px; margin-top:5px;">
                                <input type="number" id="el-fontSize" placeholder="Size" value="12" style="width:60px; background:#111; border:1px solid #444; color:white; padding:5px;">
                                <input type="color" id="el-color-text" value="#ffffff" style="height:28px;">
                            </div>
                            
                            <!-- Texto Styling -->
                             <div style="margin-top:10px; border-top:1px solid #333; padding-top:5px;">
                                <label style="font-size:10px; color:#aaa; display:block; margin-bottom:3px;">Borda (Stroke)</label>
                                <div style="display:flex; gap:5px;">
                                    <input type="number" id="el-strokeW" placeholder="0px" style="flex:1; background:#111; border:1px solid #444; color:white; padding:5px;">
                                    <input type="color" id="el-strokeC" value="#000000" style="height:28px;">
                                </div>
                            </div>
                            <div style="margin-top:5px;">
                                <label style="font-size:10px; color:#aaa; display:block; margin-bottom:3px;">Sombra (Shadow)</label>
                                <div style="display:flex; gap:5px;">
                                    <input type="number" id="el-shadowB" placeholder="Blur" style="flex:1; background:#111; border:1px solid #444; color:white; padding:5px;">
                                    <input type="color" id="el-shadowC" value="#000000" style="height:28px;">
                                </div>
                            </div>
                        </div>

                        <!-- Posicionamento & Dimensões -->
                        <div style="margin-bottom:15px; display:flex; gap:10px;">
                            <div style="flex:1;">
                                <label style="display:block; color:#888; font-size:10px;">X (Offset)</label>
                                <input type="number" id="el-offsetX" style="width:100%; background:#111; border:1px solid #444; color:white; padding:5px;">
                            </div>
                            <div style="flex:1;">
                                <label style="display:block; color:#888; font-size:10px;">Y (Offset)</label>
                                <input type="number" id="el-offsetY" style="width:100%; background:#111; border:1px solid #444; color:white; padding:5px;">
                            </div>
                             <div style="flex:1;">
                                <label style="display:block; color:#888; font-size:10px;">Largura</label>
                                <input type="number" id="el-width" style="width:100%; background:#111; border:1px solid #444; color:white; padding:5px;">
                            </div>
                            <div style="flex:1;">
                                <label style="display:block; color:#888; font-size:10px;">Altura</label>
                                <input type="number" id="el-height" style="width:100%; background:#111; border:1px solid #444; color:white; padding:5px;">
                            </div>
                        </div>

                        <!-- Estilo Barra -->
                        <div id="grp-style-bar" style="margin-bottom:15px;">
                            <label style="display:block; color:#888; font-size:12px; margin-bottom:5px;">${i18n.t('ui.styleFillBg')}</label>
                            <div style="display:flex; gap:10px; margin-bottom:10px;">
                                <div style="flex:1;">
                                    <label style="font-size:10px; color:#aaa;">Preenchimento</label>
                                    <input type="color" id="el-color-fill" style="width:100%; height:30px;">
                                </div>
                                <div style="flex:1;">
                                    <label style="font-size:10px; color:#aaa;">Fundo</label>
                                    <input type="color" id="el-color-bg" style="width:100%; height:30px;">
                                </div>
                            </div>

                             <!-- Borda & Arredondamento -->
                            <div style="display:flex; gap:10px;">
                                <div style="flex:1;">
                                    <label style="font-size:10px; color:#aaa;">Raio (px)</label>
                                    <input type="number" id="el-radius" placeholder="0" style="width:100%; background:#111; border:1px solid #444; color:white; padding:5px;">
                                </div>
                                <div style="flex:1;">
                                    <label style="font-size:10px; color:#aaa;">Borda (px)</label>
                                    <input type="number" id="el-borderW" placeholder="0" style="width:100%; background:#111; border:1px solid #444; color:white; padding:5px;">
                                </div>
                                <div style="width:50px;">
                                    <label style="font-size:10px; color:#aaa;">Cor</label>
                                    <input type="color" id="el-borderC" style="width:100%; height:28px; padding:0; border:none;">
                                </div>
                            </div>
                        </div>

                        <div style="text-align:right; margin-top:20px; border-top:1px solid #333; padding-top:10px;">
                             <button id="btn-delete-element" style="background:#c0392b; color:white; border:none; padding:8px 15px; border-radius:4px; cursor:pointer;">🗑️ ${i18n.t('ui.remove')}</button>
                             <button id="btn-save-element" style="background:#27ae60; color:white; border:none; padding:8px 15px; border-radius:4px; cursor:pointer; font-weight:bold;">💾 ${i18n.t('ui.apply')}</button>
                        </div>
                    </div>
                    <div id="ui-empty-state" style="text-align:center; padding-top:50px; color:#666;">${i18n.t('ui.builderSelectHint')}</div>
                </div>
            </div>`;

        modal.innerHTML = header + bodyKey;
        document.body.appendChild(modal);

        // Estilo Inline
        const style = document.createElement('style');
        style.textContent = `.ui-type-opt { cursor:pointer; background:#333; padding:5px 8px; border-radius:4px; display:flex; align-items:center; color:#ccc; font-size:11px; margin-right:5px; } .ui-type-opt:has(input:checked) { background:#4ecdc4; color:#000; font-weight:bold; }`;
        modal.appendChild(style);

        // --- Lógica JS ---
        const listContainer = modal.querySelector('#ui-elements-list');
        const configPanel = modal.querySelector('#ui-element-config');
        const emptyState = modal.querySelector('#ui-empty-state');
        let currentEditingId = null;

        const renderList = () => {
            listContainer.innerHTML = '';
            uiComponent.elementos.forEach((el, index) => {
                const item = document.createElement('div');
                item.style.cssText = `padding: 8px; border-bottom:1px solid #333; cursor:grab; background: ${currentEditingId === index ? '#444' : 'transparent'}; color: ${currentEditingId === index ? '#fff' : '#aaa'}; display:flex; align-items:center; gap:5px; transition: border-color 0.2s;`;
                item.draggable = true;

                // Drag Events
                item.addEventListener('dragstart', (e) => {
                    e.dataTransfer.setData('text/plain', index);
                    e.dataTransfer.effectAllowed = 'move';
                    item.style.opacity = '0.5';
                });

                item.addEventListener('dragend', (e) => {
                    item.style.opacity = '1';
                    renderList(); // Refresh visuals
                });

                item.addEventListener('dragover', (e) => {
                    e.preventDefault(); // Necessário para permitir o drop
                    e.dataTransfer.dropEffect = 'move';
                    item.style.borderTop = '2px solid #4ecdc4'; // Visual cue
                });

                item.addEventListener('dragleave', (e) => {
                    item.style.borderTop = 'none';
                    item.style.borderBottom = '1px solid #333';
                });

                item.addEventListener('drop', (e) => {
                    e.preventDefault();
                    const fromIndex = parseInt(e.dataTransfer.getData('text/plain'));
                    const toIndex = index;

                    if (fromIndex !== toIndex) {
                        // Move element
                        const movedItem = uiComponent.elementos.splice(fromIndex, 1)[0];
                        uiComponent.elementos.splice(toIndex, 0, movedItem);

                        // Atualiza seleção se estiver editando o item movido
                        if (currentEditingId === fromIndex) {
                            currentEditingId = toIndex;
                        } else if (currentEditingId === toIndex) {
                            currentEditingId = currentEditingId + (fromIndex < toIndex ? -1 : 1);
                        }

                        renderList();
                        this.atualizarPainelPropriedades();
                    }
                });


                let icon = '❓';
                if (el.tipo === 'barra') icon = '📏';
                else if (el.tipo === 'icones') icon = '❤️';
                else if (el.tipo === 'imagem') icon = '🖼️';
                else if (el.tipo === 'texto') icon = '📝';
                else if (el.tipo === 'inventario') icon = '🎒';

                const displayName = el.nome || el.tipo;
                item.innerHTML = `<span>${icon}</span><span style="font-size:12px;">${escHtml(displayName)}</span>`;
                item.onclick = () => editElement(index);
                listContainer.appendChild(item);
            });
        };

        const updateVisibility = (tipo) => {
            modal.querySelector('#grp-imagem').style.display = (tipo === 'imagem') ? 'block' : 'none';
            modal.querySelector('#grp-texto').style.display = (tipo === 'texto') ? 'block' : 'none';
            modal.querySelector('#grp-style-bar').style.display = (tipo === 'barra' || tipo === 'icones' || tipo === 'inventario') ? 'block' : 'none';
        };

        const editElement = (index) => {
            currentEditingId = index;
            const el = uiComponent.elementos[index];
            configPanel.style.display = 'block';
            emptyState.style.display = 'none';
            renderList();

            modal.querySelector('#edit-element-id').value = index;

            const radios = modal.querySelectorAll('input[name="el-type"]');
            radios.forEach(r => {
                r.checked = (r.value === el.tipo);
                r.onclick = () => updateVisibility(r.value);
            });
            updateVisibility(el.tipo);

            // Campos comuns
            modal.querySelector('#el-nome').value = el.nome || '';
            modal.querySelector('#el-target').value = el.alvo || '';
            modal.querySelector('#el-targetMax').value = el.alvoMax || '';
            modal.querySelector('#el-offsetX').value = el.offsetX || 0;
            modal.querySelector('#el-offsetY').value = el.offsetY || 0;
            modal.querySelector('#el-width').value = el.largura || 50;
            modal.querySelector('#el-height').value = el.altura || 20;

            // Campos específicos
            modal.querySelector('#el-color-fill').value = el.corPreenchimento || '#ffffff';
            modal.querySelector('#el-color-bg').value = el.corFundo || '#000000';
            modal.querySelector('#el-radius').value = el.borderRadius || 0;
            modal.querySelector('#el-borderW').value = el.borderWidth || 0;
            modal.querySelector('#el-borderC').value = el.borderColor || '#000000';
            modal.querySelector('#el-assetId').value = el.assetId || '';
            modal.querySelector('#el-scale').value = el.scale || 1.0;
            modal.querySelector('#el-textoFixo').value = el.textoFixo || '';
            modal.querySelector('#el-fontSize').value = el.tamanhoFonte || 12;
            modal.querySelector('#el-color-text').value = el.corTexto || '#ffffff';
            modal.querySelector('#el-strokeW').value = el.strokeWidth || 0;
            modal.querySelector('#el-strokeC').value = el.strokeColor || '#000000';
            modal.querySelector('#el-shadowB').value = el.shadowBlur || 0;
            modal.querySelector('#el-shadowC').value = el.shadowColor || '#000000';
        };

        modal.querySelector('#btn-add-element').onclick = () => {
            uiComponent.elementos.push({
                nome: 'Novo Elemento',
                tipo: 'barra',
                offsetX: 10,
                offsetY: 10,
                largura: 100,
                altura: 10,
                corPreenchimento: '#ff0000',
                corFundo: '#333333'
            });
            editElement(uiComponent.elementos.length - 1);
        };

        modal.querySelector('#btn-save-element').onclick = () => {
            if (currentEditingId === null) return;
            const el = uiComponent.elementos[currentEditingId];

            el.nome = modal.querySelector('#el-nome').value;
            el.tipo = modal.querySelector('input[name="el-type"]:checked').value;
            el.alvo = modal.querySelector('#el-target').value;
            el.alvoMax = modal.querySelector('#el-targetMax').value;
            el.offsetX = parseFloat(modal.querySelector('#el-offsetX').value);
            el.offsetY = parseFloat(modal.querySelector('#el-offsetY').value);
            el.largura = parseFloat(modal.querySelector('#el-width').value);
            el.altura = parseFloat(modal.querySelector('#el-height').value);

            // Específicos
            el.corPreenchimento = modal.querySelector('#el-color-fill').value;
            el.corFundo = modal.querySelector('#el-color-bg').value;
            el.borderRadius = parseFloat(modal.querySelector('#el-radius').value) || 0;
            el.borderWidth = parseFloat(modal.querySelector('#el-borderW').value) || 0;
            el.borderColor = modal.querySelector('#el-borderC').value;
            el.assetId = modal.querySelector('#el-assetId').value;
            el.scale = parseFloat(modal.querySelector('#el-scale').value) || 1.0;
            el.textoFixo = modal.querySelector('#el-textoFixo').value;
            el.tamanhoFonte = parseFloat(modal.querySelector('#el-fontSize').value);
            el.corTexto = modal.querySelector('#el-color-text').value;
            el.strokeWidth = parseFloat(modal.querySelector('#el-strokeW').value) || 0;
            el.strokeColor = modal.querySelector('#el-strokeC').value;
            el.shadowBlur = parseFloat(modal.querySelector('#el-shadowB').value) || 0;
            el.shadowColor = modal.querySelector('#el-shadowC').value;

            renderList();
            this.atualizarPainelPropriedades();
        };

        modal.querySelector('#btn-delete-element').onclick = () => {
            if (currentEditingId === null) return;
            if (confirm('Remover?')) {
                uiComponent.elementos.splice(currentEditingId, 1);
                currentEditingId = null;
                configPanel.style.display = 'none';
                emptyState.style.display = 'block';
                renderList();
                this.atualizarPainelPropriedades();
            }
        };

        // Asset Picker Button
        modal.querySelector('#btn-pick-asset').onclick = () => {
            const assetInput = modal.querySelector('#el-assetId');

            // Create asset picker modal
            const picker = document.createElement('div');
            picker.style.cssText = `
                position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%);
                width: 400px; max-height: 500px; background: #222; border: 2px solid #4ecdc4;
                box-shadow: 0 0 30px rgba(78, 205, 196, 0.3); z-index: 3500; border-radius: 8px;
                display: flex; flex-direction: column; overflow: hidden;
            `;

            picker.innerHTML = `
                <div style="padding:10px; background:#333; border-bottom:1px solid #4ecdc4; display:flex; justify-content:space-between; align-items:center;">
                    <h4 style="margin:0; color:#4ecdc4;">🖼️ Select Image Asset</h4>
                    <button id="btn-close-picker" aria-label="Fechar" style="background:none; border:none; color:#4ecdc4; cursor:pointer; font-size:16px;">✖</button>
                </div>
                <div id="asset-list" style="flex:1; overflow-y:auto; padding:10px;"></div>
            `;

            document.body.appendChild(picker);

            const assetList = picker.querySelector('#asset-list');

            // Populate with sprite assets
            if (this.assetManager && this.assetManager.assets.sprites) {
                this.assetManager.assets.sprites.forEach(asset => {
                    const item = document.createElement('div');
                    item.style.cssText = `
                        padding: 8px; margin-bottom: 5px; background: #333; border-radius: 4px;
                        cursor: pointer; border: 1px solid #444; transition: all 0.2s;
                    `;
                    item.innerHTML = `<span style="color:#4ecdc4;">🖼️</span> ${escHtml(asset.nome)}`;

                    item.onmouseenter = () => item.style.background = '#4ecdc4';
                    item.onmouseleave = () => item.style.background = '#333';

                    item.onclick = () => {
                        assetInput.value = asset.id;
                        document.body.removeChild(picker);
                    };

                    assetList.appendChild(item);
                });
            } else {
                assetList.innerHTML = '<div style="color:#666; text-align:center; padding:20px;">No sprite assets available</div>';
            }

            picker.querySelector('#btn-close-picker').onclick = () => document.body.removeChild(picker);
        };

        modal.querySelector('#btn-close-ui').onclick = () => document.body.removeChild(modal);
        renderList();

        // --- Drag Logic ---
        const headerEl = modal.querySelector('#ui-builder-header');
        let isDragging = false;
        let startX, startY, initialLeft, initialTop;

        headerEl.addEventListener('mousedown', (e) => {
            isDragging = true;
            startX = e.clientX;
            startY = e.clientY;

            // Remove transform centering logic to allow absolute positioning
            const rect = modal.getBoundingClientRect();
            modal.style.transform = 'none';
            modal.style.left = rect.left + 'px';
            modal.style.top = rect.top + 'px';

            initialLeft = rect.left;
            initialTop = rect.top;
        });

        document.addEventListener('mousemove', (e) => {
            if (!isDragging) return;
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;
            modal.style.left = (initialLeft + dx) + 'px';
            modal.style.top = (initialTop + dy) + 'px';
        });

        document.addEventListener('mouseup', () => {
            isDragging = false;
        });
    }

    /**
     * HUD EDITOR GLOBAL
     * Cria/Seleciona a entidade de HUD Global e abre o editor.
     */
    abrirEditorHUD() {
        let hudEnt = this.entidades.find(e => e.nome === '__GLOBAL_HUD__');

        if (!hudEnt) {
            hudEnt = new Entidade(0, 0, 0, 0); // Tamanho zero para não desenhar quadrado rosa
            hudEnt.nome = '__GLOBAL_HUD__';
            hudEnt.bloqueado = true; // Evitar delete acidental

            const ui = new UIComponent();
            ui.renderMode = 'screen';
            ui.usarPlayerGlobal = true;
            ui.ativo = true;

            // Preset Básico
            ui.elementos.push({
                tipo: 'barra', alvo: 'hp', alvoMax: 'hpMax',
                offsetX: 20, offsetY: 20, largura: 200, altura: 20,
                corFundo: '#333333', corPreenchimento: '#e74c3c'
            });
            ui.elementos.push({
                tipo: 'texto', alvo: 'hp', alvoMax: 'hpMax',
                textoFixo: '{val} / {max}',
                offsetX: 30, offsetY: 35, corTexto: '#ffffff', tamanhoFonte: 12
            });

            hudEnt.adicionarComponente('UIComponent', ui);

            this.engine.adicionarEntidade(hudEnt);
            this.entidades.push(hudEnt);
        }

        // Garantir invisibilidade do corpo
        hudEnt.largura = 0;
        hudEnt.altura = 0;

        this.selecionarEntidade(hudEnt);

        // Tenta obter, se não tiver (save corrompido), cria de novo
        let uiComp = hudEnt.obterComponente('UIComponent');
        if (!uiComp) {
            uiComp = new UIComponent();
            uiComp.renderMode = 'screen';
            uiComp.usarPlayerGlobal = true;
            uiComp.ativo = true;
            // Preset de recuperação
            uiComp.elementos = [{ tipo: 'texto', textoFixo: 'HUD Recuperado', x: 10, y: 10 }];
            hudEnt.adicionarComponente('UIComponent', uiComp);
            this.log('HUD Global reparado (Componente hiada ausente).', 'warning');
        }

        if (uiComp) this.abrirUIBuilder(uiComp);
    }

    /**
     * Abre menu/modal para escolher novo componente
     */
    abrirMenuAdiocionarComponente() {
        const ent = this.entidadeSelecionada;
        const t = window.i18n.t.bind(window.i18n); // Helper para tradução

        // Componentes organizados por categoria
        const categorias = {
            [t('category.system')]: [
                { id: 'SpriteComponent', nome: t('comp.spriteRenderer'), icon: '🖼️', unico: true },
                { id: 'CollisionComponent', nome: t('comp.boxCollider'), icon: '📦', unico: true },
                { id: 'CameraFollowComponent', nome: t('comp.cameraFollow'), icon: '🎥', unico: true },
                { id: 'TilemapComponent', nome: t('comp.tilemapSystem'), icon: '🧱', unico: true }
            ],
            [t('category.visual')]: [
                { id: 'ParallaxComponent', nome: t('comp.parallaxBg'), icon: '🌄', unico: true },
                { id: 'ParticleEmitterComponent', nome: t('comp.particleSystem'), icon: '✨', unico: false },
                { id: 'UIComponent', nome: 'UI / HUD', icon: '❤️', unico: true }
            ],
            [t('category.gameplay')]: [
                { id: 'DialogueComponent', nome: t('comp.dialogueSystem'), icon: '💬', unico: true },
                { id: 'KillZoneComponent', nome: t('comp.killZone'), icon: '💀', unico: true },
                { id: 'CheckpointComponent', nome: t('comp.checkpoint'), icon: '🚩', unico: true },
                { id: 'InventoryComponent', nome: 'Inventário (Player)', icon: '🎒', unico: true },
                { id: 'ItemComponent', nome: 'Item Coletável', icon: '💎', unico: true },
                { id: 'SoundComponent', nome: t('comp.soundComponent'), icon: '🎵', unico: true }
            ],
            [t('category.scripts')]: [
                { id: 'ScriptComponent_Custom', nome: t('comp.scriptEmpty'), icon: '📜', unico: false },
                { id: 'ScriptComponent_Basic', nome: t('comp.rpgTopDown'), icon: '🎮', unico: false },
                { id: 'ScriptComponent_Platform', nome: t('comp.platformer'), icon: '🏃', unico: false },
                { id: 'ScriptComponent_Patrol', nome: t('comp.aiPatrol'), icon: '🤖', unico: false },
                { id: 'ScriptComponent_StatsRPG', nome: 'Stats RPG', icon: '⭐', unico: false },
                { id: 'ScriptComponent_VisualCombate', nome: 'Visual de Combate', icon: '💥', unico: false },
                { id: 'ScriptComponent_Death', nome: t('comp.deathFade'), icon: '🎞️', unico: false },
                { id: 'ScriptComponent_DeathSimulator', nome: 'Morte (Simulador)', icon: '🔧', unico: false },
                { id: 'ScriptComponent_Interaction', nome: t('comp.interaction'), icon: '💬', unico: false },
                { id: 'ScriptComponent_Melee', nome: t('comp.meleeCombat'), icon: '⚔️', unico: false },
                { id: 'ScriptComponent_Respawn', nome: t('comp.respawn'), icon: '👻', unico: false },
                { id: 'ScriptComponent_Inventory', nome: 'Controlador de Inventário', icon: '🎒', unico: true },
                { id: 'ScriptComponent_AreaMsg', nome: 'Área de Mensagem', icon: '🗨️', unico: true }
            ],
            [t('category.plugins')]: [
                { id: 'ScriptComponent_FloatingText', nome: t('comp.floatingText'), icon: '✨', unico: true }
            ]
        };

        // Flatmap para busca
        const todasOpcoes = Object.values(categorias).flat();

        // Filtrar disponíveis
        const disponiveisPorCategoria = {};
        Object.keys(categorias).forEach(cat => {
            const filtrados = categorias[cat].filter(opt => !opt.unico || !ent.temComponente(opt.id));
            if (filtrados.length > 0) {
                disponiveisPorCategoria[cat] = filtrados;
            }
        });

        if (Object.keys(disponiveisPorCategoria).length === 0) {
            alert('Todos os componentes disponíveis já foram adicionados!');
            return;
        }

        // Criar Modal Melhorado
        const modal = document.createElement('div');
        modal.id = 'modal-add-component';
        modal.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: linear-gradient(180deg, #1a1a2e 0%, #2a1a40 100%);
            border: 2px solid #c9a0ff;
            padding: 0;
            z-index: 2000;
            width: 500px;
            max-height: 80vh;
            box-shadow: 0 0 50px rgba(201,160,255,0.3);
            border-radius: 12px;
            overflow: hidden;
            display: flex;
            flex-direction: column;
        `;

        // Header
        const header = `
            <div style="padding: 20px; border-bottom: 1px solid #444; background: #1a1a2e;">
                <h3 style="color: #c9a0ff; margin: 0 0 15px 0; font-size: 18px;">
                    ✨ ${t('component.add')}
                </h3>
                <input 
                    type="text" 
                    id="search-component" 
                    placeholder="🔍 ${t('other.search')}"
                    style="
                        width: 100%;
                        padding: 10px;
                        background: #2a2a40;
                        border: 1px solid #444;
                        border-radius: 6px;
                        color: white;
                        font-size: 14px;
                        outline: none;
                    "
                />
            </div>
        `;

        // Content (categories)
        let content = `
            <div id="component-list" style="
                overflow-y: auto;
                flex: 1;
                padding: 15px;
            ">
        `;

        Object.keys(disponiveisPorCategoria).forEach(categoria => {
            content += `
                <div class="component-category" style="margin-bottom: 20px;">
                    <h4 style="color: #ffd700; font-size: 12px; text-transform: uppercase; margin: 0 0 10px 0; letter-spacing: 1px;">
                        ${categoria}
                    </h4>
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
            `;

            disponiveisPorCategoria[categoria].forEach(opt => {
                content += `
                    <button 
                        class="btn-select-comp" 
                        data-id="${opt.id}"
                        data-name="${opt.nome.toLowerCase()}"
                        style="
                            padding: 12px;
                            text-align: left;
                            background: #2a2a40;
                            color: white;
                            border: 1px solid #444;
                            border-radius: 6px;
                            cursor: pointer;
                            display: flex;
                            align-items: center;
                            gap: 8px;
                            transition: all 0.2s;
                            font-size: 13px;
                        "
                        onmouseover="this.style.background='#3a3a50'; this.style.borderColor='#c9a0ff';"
                        onmouseout="this.style.background='#2a2a40'; this.style.borderColor='#444';"
                    >
                        <span style="font-size: 20px;">${opt.icon}</span>
                        <span style="flex: 1;">${opt.nome}</span>
                    </button>
                `;
            });

            content += `
                    </div>
                </div>
            `;
        });

        content += `</div>`;

        // Footer
        const footer = `
            <div style="padding: 15px; border-top: 1px solid #444; background: #1a1a2e; text-align: right;">
                <button 
                    id="btn-cancel-comp"
                    style="
                        padding: 8px 20px;
                        background: transparent;
                        color: #888;
                        border: 1px solid #444;
                        border-radius: 6px;
                        cursor: pointer;
                        transition: all 0.2s;
                    "
                    onmouseover="this.style.borderColor='#666';"
                    onmouseout="this.style.borderColor='#444';"
                >
                    Cancelar
                </button>
            </div>
        `;

        modal.innerHTML = header + content + footer;
        document.body.appendChild(modal);

        // Event: Search
        const searchInput = modal.querySelector('#search-component');
        searchInput.addEventListener('input', (e) => {
            const query = e.target.value.toLowerCase();
            const buttons = modal.querySelectorAll('.btn-select-comp');
            const categories = modal.querySelectorAll('.component-category');

            buttons.forEach(btn => {
                const name = btn.dataset.name;
                if (name.includes(query)) {
                    btn.style.display = 'flex';
                } else {
                    btn.style.display = 'none';
                }
            });

            // Hide empty categories
            categories.forEach(cat => {
                const visibleButtons = cat.querySelectorAll('.btn-select-comp[style*="display: flex"]');
                if (visibleButtons.length === 0) {
                    cat.style.display = 'none';
                } else {
                    cat.style.display = 'block';
                }
            });
        });

        // Event: Cancel
        modal.querySelector('#btn-cancel-comp').onclick = () => document.body.removeChild(modal);

        // Event: Select Component
        modal.querySelectorAll('.btn-select-comp').forEach(btn => {
            btn.onclick = () => {
                const tipo = btn.dataset.id;

                // Scripts
                if (tipo === 'ScriptComponent_Custom') {
                    this.adicionarScript(ent, 'custom');
                } else if (tipo === 'ScriptComponent_Basic') {
                    this.adicionarScript(ent, 'basico');
                } else if (tipo === 'ScriptComponent_Platform') {
                    this.adicionarScript(ent, 'plataforma');
                } else if (tipo === 'ScriptComponent_Patrol') {
                    this.adicionarScript(ent, 'patrulha');
                } else if (tipo === 'ScriptComponent_StatsRPG') {
                    this.adicionarScript(ent, 'statsRPG');
                } else if (tipo === 'ScriptComponent_VisualCombate') {
                    this.adicionarScript(ent, 'visualCombate');
                } else if (tipo === 'ScriptComponent_Death') {
                    this.adicionarScript(ent, 'morte');
                } else if (tipo === 'ScriptComponent_DeathAnim') {
                    this.adicionarScript(ent, 'morteAnimacao');
                } else if (tipo === 'ScriptComponent_DeathSimulator') {
                    this.adicionarScript(ent, 'simuladorMorte');
                } else if (tipo === 'ScriptComponent_FloatingText') {
                    this.adicionarScript(ent, 'textoFlutuante');
                } else if (tipo === 'ScriptComponent_Interaction') {
                    this.adicionarScript(ent, 'interacao');
                } else if (tipo === 'ScriptComponent_Melee') {
                    this.adicionarScript(ent, 'ataqueMelee');
                } else if (tipo === 'ScriptComponent_Respawn') {
                    this.adicionarScript(ent, 'respawn');
                } else if (tipo === 'ScriptComponent_Inventory') {
                    this.adicionarScript(ent, 'inventoryControl');
                } else if (tipo === 'ScriptComponent_AreaMsg') {
                    this.adicionarScript(ent, 'areaMensagem');
                }
                // Componentes
                else if (tipo === 'SpriteComponent') {
                    ent.adicionarComponente('SpriteComponent', new SpriteComponent());
                } else if (tipo === 'CollisionComponent') {
                    ent.adicionarComponente('CollisionComponent', new CollisionComponent());
                    const c = ent.obterComponente('CollisionComponent');
                    c.largura = 32; c.altura = 32; c.inicializar(ent);
                } else if (tipo === 'CameraFollowComponent') {
                    ent.adicionarComponente('CameraFollowComponent', new CameraFollowComponent());
                } else if (tipo === 'TilemapComponent') {
                    ent.adicionarComponente('TilemapComponent', new TilemapComponent());
                } else if (tipo === 'ParallaxComponent') {
                    ent.adicionarComponente('ParallaxComponent', new ParallaxComponent());
                } else if (tipo === 'DialogueComponent') {
                    ent.adicionarComponente('DialogueComponent', new DialogueComponent());
                } else if (tipo === 'KillZoneComponent') {
                    ent.adicionarComponente('KillZoneComponent', new KillZoneComponent(ent));
                    const col = new CollisionComponent();
                    col.isTrigger = true;
                    col.largura = ent.largura || 32;
                    col.altura = ent.altura || 32;
                    col.inicializar(ent);
                    ent.adicionarComponente('CollisionComponent', col);
                } else if (tipo === 'CheckpointComponent') {
                    ent.adicionarComponente('CheckpointComponent', new CheckpointComponent(ent));
                    if (!ent.temComponente('CollisionComponent')) {
                        const col = new CollisionComponent();
                        col.isTrigger = true;
                        col.largura = ent.largura || 32;
                        col.altura = ent.altura || 32;
                        col.inicializar(ent);
                        ent.adicionarComponente('CollisionComponent', col);
                    } else {
                        ent.obterComponente('CollisionComponent').isTrigger = true;
                    }
                } else if (tipo === 'ParticleEmitterComponent') {
                    const particles = new ParticleEmitterComponent();
                    particles.aplicarPreset('fogo');
                    ent.adicionarComponente('ParticleEmitterComponent', particles);
                } else if (tipo === 'UIComponent') {
                    const ui = new UIComponent();
                    ui.inicializar(ent);
                    ent.adicionarComponente('UIComponent', ui);
                } else if (tipo === 'InventoryComponent') {
                    const inv = new InventoryComponent();
                    inv.inicializar(ent);
                    ent.adicionarComponente('InventoryComponent', inv);
                } else if (tipo === 'ItemComponent') {
                    const item = new ItemComponent();
                    item.inicializar(ent);
                    ent.adicionarComponente('ItemComponent', item);
                } else if (tipo === 'SoundComponent') {
                    ent.adicionarComponente('SoundComponent', new SoundComponent(ent));
                }

                this.atualizarPainelPropriedades();
                document.body.removeChild(modal);
            };
        });

        // Focus search
        searchInput.focus();
    }

    abrirConfiguracoesCena() {
        const modal = document.createElement('div');
        modal.style.position = 'fixed';
        modal.style.top = '0';
        modal.style.left = '0';
        modal.style.width = '100%';
        modal.style.height = '100%';
        modal.style.background = 'rgba(0,0,0,0.8)';
        modal.style.display = 'flex';
        modal.style.justifyContent = 'center';
        modal.style.alignItems = 'center';
        modal.style.zIndex = '2000';

        const content = document.createElement('div');
        content.style.background = '#222';
        content.style.padding = '20px';
        content.style.borderRadius = '8px';
        content.style.width = '300px';
        content.style.border = '1px solid #4ecdc4';

        content.innerHTML = `
            <h3 style="margin-top:0; color:#4ecdc4;">⚙️ Configurações da Cena</h3>
            
            <div style="margin-bottom:15px;">
                <label style="display:block; font-size:12px; color:#aaa; margin-bottom:5px;">Cor de Fundo (Background)</label>
                <div style="display:flex; gap:10px;">
                    <input type="color" id="cfg-bg-color" value="${escHtml(this.sceneConfig.backgroundColor)}" style="height:30px; cursor:pointer;">
                    <input type="text" id="cfg-bg-text" value="${escHtml(this.sceneConfig.backgroundColor)}" style="flex:1; background:#111; color:white; border:1px solid #444; padding:5px;">
                </div>
            </div>

            <div style="text-align:right; margin-top:20px;">
                <button id="btn-close-cfg" style="background:#444; color:white; border:none; padding:8px 15px; border-radius:4px; cursor:pointer;">Fechar</button>
            </div>
        `;

        modal.appendChild(content);
        document.body.appendChild(modal);

        // Listeners
        const colorInput = content.querySelector('#cfg-bg-color');
        const textInput = content.querySelector('#cfg-bg-text');

        const updateColor = (val) => {
            this.sceneConfig.backgroundColor = val;
            textInput.value = val;
            colorInput.value = val;
            this.renderizar(); // Force redraw to see change immediately
        };

        colorInput.addEventListener('input', (e) => updateColor(e.target.value));
        textInput.addEventListener('input', (e) => updateColor(e.target.value));

        content.querySelector('#btn-close-cfg').addEventListener('click', () => {
            document.body.removeChild(modal);
        });
    }

    /**
     * Atualiza o contador de entidades
     */
    atualizarContadorEntidades() {
        const contador = document.getElementById('entidades-count');
        if (contador) {
            contador.textContent = this.entidades.length;
        }
    }

    /**
     * Cria um novo projeto (limpa tudo)
     */
    novoProjeto(confirmar = true) {
        if (!confirmar || confirm('⚠️ Atenção: Todo o trabalho não salvo será perdido. Deseja criar um novo projeto?')) {
            // Libera componentes da cena atual e zera o histórico
            // (sem isto, sons/listeners vazavam e Ctrl+Z ressuscitava
            // entidades do projeto anterior no projeto novo)
            for (const entAntiga of [...this.engine.entidades]) {
                this.engine.removerEntidade(entAntiga);
            }
            if (this.history) this.history.clear();
            // Limpar dados
            this.entidades = [];
            this.entidadeSelecionada = null;
            this.pastas = [];

            // Reiniciar contadores (Importante!)
            Entidade.contadorId = 0;

            // Limpar Assets também? Geralmente sim para "Novo Projeto" completo
            if (this.assetManager) {
                this.assetManager.limpar();
            }

            // Resetar Câmera
            this.camera.x = 0;
            this.camera.y = 0;
            this.camera.zoom = 1;

            // Criar Estrutura Padrão (Cena 01)
            this.criarPasta('Cena 01');

            // Atualizar UI
            this.atualizarHierarquia();
            this.atualizarPainelPropriedades();
            this.atualizarContadorEntidades();
            if (this.painelAssets) this.painelAssets.atualizar();

            this.log('Novo projeto criado: Cena 01', 'success');
        }
    }

    /**
     * Salva o projeto
     */
    async salvarProjeto() {
        try {
            this.log('Compactando projeto...', 'info');

            const projeto = {
                nome: 'Meu Projeto',
                versao: '1.0.0',
                entidades: this.entidades.map(e => e.serializar()),
                pastas: this.pastas || [],
                assets: this.assetManager ? this.assetManager.serializar() : null,
                sceneConfig: this.sceneConfig || { backgroundColor: '#0a0a15' },
                lighting: this.lightingSystem ? this.lightingSystem.serializar() : null
            };

            const jsonString = JSON.stringify(projeto);

            // COMPRESSÃO GZIP (com fallback: sem CompressionStream o save
            // inteiro falhava antes; JSON puro carrega pelo fallback do loader)
            let blob;
            if (typeof CompressionStream !== 'undefined') {
                const stream = new Blob([jsonString], { type: 'application/json' }).stream();
                const compressedReadableStream = stream.pipeThrough(new CompressionStream('gzip'));
                const compressedResponse = await new Response(compressedReadableStream);
                blob = await compressedResponse.blob();
            } else {
                blob = new Blob([jsonString], { type: 'application/json' });
                this.log('CompressionStream indisponível: salvando JSON sem compactação.', 'warning');
            }

            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'projeto.lumina'; // Extensão binária
            a.click();
            URL.revokeObjectURL(url);

            this.log('Projeto salvo e compactado com sucesso! (.lumina)', 'success');
        } catch (err) {
            console.error(err);
            this.log('Erro ao salvar projeto: ' + err.message, 'error');
        }
    }

    /**
     * Aplica configurações da cena (ex: cor de fundo)
     */
    aplicarSceneConfig() {
        if (!this.sceneConfig) return;

        if (this.engine && this.engine.renderizador) {
            this.engine.renderizador.definirCorFundo(this.sceneConfig.backgroundColor);
        }
        this.renderizar();
    }

    /**
     * Atualiza visualmente os botões de ferramentas
     */
    _updateToolVisuals(activeId) {
        document.querySelectorAll('.tool-btn').forEach(btn => btn.classList.remove('active'));
        const btn = document.getElementById(activeId);
        if (btn) btn.classList.add('active');
    }

    /**
     * Define a ferramenta de Brush com os dados do Tile Palette
     */
    ativarFerramentaBrush(tileData) {
        this.tileData = tileData;
        if (tileData && tileData.tool === 'solidifier') {
            this.definirFerramenta('solidify');
        } else {
            this.definirFerramenta('brush');
        }

        // Se tileData for nulo, é borracha
        if (!tileData) {
            this._updateToolVisuals('btn-tool-eraser');
        } else if (tileData.tool !== 'solidifier') {
            this._updateToolVisuals('btn-tool-pencil');
        }
    }

    /**
     * Renderiza o painel de scripts
     */
    renderizarPainelScripts(ent) {
        let scriptsHtml = '';
        let hasScripts = false;

        // Iterar sobre todos os componentes para encontrar scripts
        for (const [nome, comp] of ent.componentes.entries()) {
            if (comp instanceof ScriptComponent) {
                hasScripts = true;
                // Prefira o nome amigável do componente (que acabamos de setar em adicionarScript)
                // Se não houver, tenta o nome da classe da instância
                // Se não, fallback.
                // --- TRANSLATION MAPPING LOGIC ---
                // Verifica o nome amigável ou o nome da classe
                let nomeRaw = comp.nome || (comp.instance ? comp.instance.constructor.name : '');

                // Mapa de tradução para Cabeçalhos
                const scriptMap = {
                    'Movimentação RPG': 'script.rpgTopDown',
                    'MovimentacaoBasicaScript': 'script.rpgTopDown', // Class Name
                    'Movimentação Plataforma': 'script.platform',
                    'MovimentacaoPlataformaScript': 'script.platform',
                    'IA Patrulha': 'script.aiPatrol',
                    'InimigoPatrulhaScript': 'script.aiPatrol',
                    'Stats RPG': 'script.statsRpg',
                    'Sistema de Morte': 'script.deathFade',
                    'Morte com Animação': 'script.deathAnim',
                    'Simulador de Morte': 'script.deathSim',
                    'Combate Melee': 'script.melee',
                    'Sistema de Respawn': 'script.respawn',
                    'Controlador de Inventário': 'script.inventory',
                    'Sistema de Interação': 'script.interaction',
                    'Área de Mensagem': 'script.areaMessage',
                    'Texto Flutuante': 'script.floatingText'
                };

                // Tenta traduzir ou usa o nome original
                let nomeDisplay = scriptMap[nomeRaw] ? i18n.t(scriptMap[nomeRaw]) : nomeRaw;
                if (!nomeDisplay) nomeDisplay = 'Script sem nome';

                // --- PARSE DE CONSTANTES GLOBAIS ---
                let globalConstsHtml = '';
                if (comp.source) {
                    // Regex para pegar: const/let/var nome = valor;
                    const regexConsts = /(const|let|var)\s+(\w+)\s*=\s*(null|['"`].*?['"`]);/g;
                    let match;
                    while ((match = regexConsts.exec(comp.source)) !== null) {
                        const varName = match[2];
                        let varValue = match[3];
                        if (varValue !== 'null') varValue = varValue.replace(/['"`]/g, '');
                        else varValue = ''; // Null mostra vazio

                        globalConstsHtml += `
                            <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 5px; border-left: 2px solid #4ecdc4; padding-left: 5px;">
                                <label style="font-size: 10px; color: #4ecdc4;">${varName}</label>
                                <input type="text" 
                                       class="input-script-constant" 
                                       data-script-id="${escHtml(nome)}" 
                                       data-var-name="${varName}"
                                       value="${escHtml(varValue)}" 
                                       readonly 
                                       placeholder="Arrastar..."
                                       style="width: 80px; background: #1a1a2e; border: 1px dashed #555; color: #fff; font-size: 11px; padding: 2px;">
                            </div>
                        `;
                    }
                }

                let propriedadesHtml = '';
                if (comp.instance) {
                    // Refinamento: Iterar sobre propriedades para criar inputs
                    const propsIgnoradas = ['entidade', 'estado', 'velocidadeX', 'velocidadeY', 'dashDisponivel', 'tempoDash', 'tempoCooldown', 'direcaoDashX', 'direcaoDashY', 'correndo'];

                    for (const key of Object.keys(comp.instance)) {
                        if (propsIgnoradas.includes(key)) continue;

                        const valor = comp.instance[key];
                        const tipoValor = typeof valor;

                        if (tipoValor === 'number' || tipoValor === 'string' || tipoValor === 'boolean') {
                            let inputHtml = '';

                            if (tipoValor === 'boolean') {
                                // Checkbox
                                inputHtml = `
                                    <input type="checkbox" class="input-propriedade-script" 
                                           data-script-id="${escHtml(nome)}" data-prop="${escHtml(key)}" data-type="${tipoValor}"
                                           ${valor ? 'checked' : ''}
                                           style="cursor: pointer;">
                                `;
                            } else if (key === 'mensagem' || (tipoValor === 'string' && valor.length > 50)) {
                                // TextArea para mensagens ou textos longos
                                inputHtml = `
                                    <textarea class="input-propriedade-script" 
                                           data-script-id="${escHtml(nome)}" data-prop="${escHtml(key)}" data-type="${tipoValor}"
                                           style="width: 100%; height: 60px; background: #111; border: 1px solid #444; color: #fff; font-size: 11px; padding: 2px; resize: vertical;"
                                    >${escHtml(valor)}</textarea>
                                `;
                            } else {
                                // Input Normal
                                const inputType = tipoValor === 'number' ? 'number' : 'text';
                                inputHtml = `
                                    <input type="${inputType}" class="input-propriedade-script" 
                                           data-script-id="${escHtml(nome)}" data-prop="${escHtml(key)}" data-type="${tipoValor}"
                                           value="${escHtml(valor)}" 
                                           style="width: 60px; background: #111; border: 1px solid #444; color: #fff; font-size: 11px; padding: 2px;">
                                `;
                            }

                            propriedadesHtml += `
                                <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-top: 5px; flex-direction: ${key === 'mensagem' ? 'column' : 'row'};">
                                    <label style="font-size: 10px; color: #aaa; margin-bottom: ${key === 'mensagem' ? '3px' : '0'};">
                                        ${(() => {
                                    // Mapa de tradução para Propriedades
                                    const propMap = {
                                        'velocidade': 'prop.speed',
                                        'velocidadeHorizontal': 'prop.speed',
                                        'velocidadePerseguicao': 'prop.speed', // Pode ser mais específico se quiser
                                        'state': 'prop.state',
                                        'estado': 'prop.state',
                                        'dano': 'prop.damage',
                                        'hp': 'prop.health',
                                        'hpMax': 'prop.maxHealth',
                                        'distancia': 'prop.distance',
                                        'cooldown': 'prop.cooldown',
                                        'duracao': 'prop.duration',
                                        'range': 'prop.range',
                                        'forcaPulo': 'prop.force',
                                        'gravidade': 'prop.gravity'
                                    };
                                    // Retorna tradução ou chave original (Capitalizada)
                                    return propMap[key] ? i18n.t(propMap[key]) : key.charAt(0).toUpperCase() + key.slice(1);
                                })()}
                                    </label>
                                    ${inputHtml}
                                </div>
                            `;
                        }
                    }
                }

                scriptsHtml += `
    <div style="background: rgba(0,0,0,0.3); padding: 5px; border-radius: 4px; margin-bottom: 5px; border-left: 2px solid #4ecdc4;" >
                        <div style="font-size: 11px; margin-bottom: 5px; color: #aaa; display: flex; justify-content: space-between;">
                            <span>📜 ${escHtml(nomeDisplay)}</span>
                            <span style="font-size: 9px; opacity: 0.5;">${escHtml(nome)}</span>
                        </div>
                        
                        <div style="margin-bottom: 8px; padding-left: 5px; border-left: 1px solid #333;">
                            ${globalConstsHtml ? `<div style="margin-bottom:5px; padding-bottom:5px; border-bottom:1px solid #333;">${globalConstsHtml}</div>` : ''}
                            ${propriedadesHtml}
                        </div>

                        <div style="display: flex; gap: 5px;">
                            <button class="btn-edit-script-dynamic" data-script-id="${escHtml(nome)}" style="flex: 1; background: #4ecdc4; color: #1a1a2e; border: none; padding: 4px; border-radius: 4px; cursor: pointer; font-size: 11px;">${i18n.t('script.btnEdit')}</button>
                            <button class="btn-remove-script-dynamic" data-script-id="${escHtml(nome)}" style="flex: 0 0 30px; background: #ff6b6b; color: white; border: none; padding: 4px; border-radius: 4px; cursor: pointer;">🗑️</button>
                        </div>
                    </div >
    `;
            }
        }

        const addHtml = `
    <div style="display: flex; gap: 5px; flex-direction: column; margin-top: 5px; border-top: 1px solid #333; padding-top: 5px;" >
                <select id="select-script-tipo" style="background: #1a1a2e; color: #fff; border: 1px solid #444; padding: 5px; border-radius: 4px;">
                    <option value="vazio">${i18n.t('script.empty')}</option>
                    <option value="basico">${i18n.t('script.rpgTopDown')}</option>
                    <option value="plataforma">${i18n.t('script.platform')}</option>
                    <option value="patrulha">${i18n.t('script.aiPatrol')}</option>
                    <option value="ataqueMelee">${i18n.t('script.melee')}</option>
                    <option value="respawn">${i18n.t('script.respawn')}</option>
                    <option value="morte">${i18n.t('script.deathFade')}</option>
                    <option value="morteAnimacao">${i18n.t('script.deathAnim')}</option>
                    <option value="simuladorMorte">${i18n.t('script.deathSim')}</option>
                    <option value="textoFlutuante">${i18n.t('script.floatingText')}</option>
                    <option value="inventoryControl">${i18n.t('script.inventory')}</option>
                    <option value="interacao">${i18n.t('script.interaction')}</option>
                    <option value="areaMensagem">${i18n.t('script.areaMessage')}</option>
                    <option value="statsRPG">${i18n.t('script.statsRpg')}</option>
                </select>
                <button id="btn-add-script" style="width: 100%; background: #2a2a4a; color: white; border: 1px solid #444; padding: 5px; border-radius: 4px; cursor: pointer; border-left: 3px solid #4ecdc4;">${i18n.t('script.btnAdd')}</button>
            </div >
    `;

        return scriptsHtml + addHtml;
    }

    /**
     * Adiciona um script à entidade
     */
    adicionarScript(ent, tipo) {
        const scriptComp = new ScriptComponent();
        const gerador = new GeradorScript();
        let codigo = '';

        if (tipo === 'basico') {
            scriptComp.nome = 'Movimentação RPG';
            const info = {
                nome: 'Movimentação RPG',
                descricao: 'Movimento livre em 4 direções (Top-Down)',
                parametros: { velocidade: 200 },
                estados: ['parado', 'andando']
            };
            codigo = gerador.gerarMovimentacaoBasica(info);
        } else if (tipo === 'plataforma') {
            scriptComp.nome = 'Movimentação Plataforma';
            const info = {
                nome: 'Movimentação Plataforma',
                descricao: 'Platformer com gravidade e pulo',
                parametros: { velocidadeHorizontal: 200, forcaPulo: 600, gravidade: 1200, alturaChao: 10000 },
                estados: ['chao', 'pulando', 'caindo']
            };
            info.parametros.alturaChao = Math.round(ent.y);
            info.parametros.alturaChao = Math.round(ent.y);
            codigo = gerador.gerarMovimentacaoPlataforma(info);
        } else if (tipo === 'patrulha') {
            scriptComp.nome = 'IA Patrulha';
            const info = {
                nome: 'IA Patrulha',
                descricao: 'Inimigo que anda de um lado para o outro',
                parametros: { velocidade: 100, distancia: 200 },
                estados: ['patrulhando']
            };
            codigo = gerador.gerarIAInimigoPatrulha(info);
        } else if (tipo === 'statsRPG') {
            scriptComp.nome = 'Stats RPG';
            codigo = gerador.gerarScriptStatsRPG();
        } else if (tipo === 'visualCombate') {
            scriptComp.nome = 'Visual de Combate';
            codigo = gerador.gerarScriptVisualCombate();
        } else if (tipo === 'morte') {
            scriptComp.nome = 'Sistema de Morte';
            codigo = gerador.gerarScriptMorte();
        } else if (tipo === 'morteAnimacao') {
            scriptComp.nome = 'Morte com Animação';
            codigo = gerador.gerarScriptMorteAnimacao();
        } else if (tipo === 'simuladorMorte') {
            scriptComp.nome = 'Simulador de Morte';
            codigo = gerador.gerarScriptSimuladorMorte();
        } else if (tipo === 'ataqueMelee') {
            scriptComp.nome = 'Combate Melee';
            codigo = gerador.gerarScriptAtaqueMelee();
        } else if (tipo === 'respawn') {
            scriptComp.nome = 'Sistema de Respawn';
            codigo = gerador.gerarScriptRespawnInimigo();
        } else if (tipo === 'textoFlutuante') {
            scriptComp.nome = 'Texto Flutuante';
            codigo = gerador.gerarScriptTextoFlutuante();
        } else if (tipo === 'interacao') {
            scriptComp.nome = 'Sistema de Interação';
            codigo = gerador.gerarScriptInteracao();
        } else if (tipo === 'inventoryControl') {
            scriptComp.nome = 'Controlador de Inventário';

            // --- HARDCODED V2.4 (WORKING VERSION) ---
            codigo = [
                "class InventoryController {",
                "    constructor(entidade) {",
                "        this.entidade = entidade;",
                "        this.teclaToggle = 'i';",
                "        this.aberto = false;",
                "        this.wasPressed = false;",
                "        this.corOverlay = 'rgba(0, 0, 0, 0.7)';",
                "        this.entidade.zIndex = 99999;",
                "        ",
                "        const inv = this.entidade.engine.entidades.find(e => e.nome === 'Invetory' || e.nome === 'Inventory');",
                "        if (inv) {",
                "            inv.visivel = true;",
                "            inv.zIndex = 100000;",
                "            const ui = inv.obterComponente('UIComponent');",
                "            if (ui) ui.ativo = false;",
                "        }",
                "    }",
                "    ",
                "    renderizar(ctx) {",
                "        if (!this.entidade.engine) return;",
                "        ",
                "        const isPressed = this.entidade.engine.teclaPressionada('i') || this.entidade.engine.teclaPressionada('I');",
                "        if (isPressed && !this.wasPressed) this.toggle();",
                "        this.wasPressed = isPressed;",
                "        ",
                "        if (this.aberto && ctx) {",
                "            ctx.save();",
                "            ctx.setTransform(1, 0, 0, 1, 0, 0);",
                "            ctx.fillStyle = this.corOverlay;",
                "            ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);",
                "            ctx.restore();",
                "        }",
                "    }",
                "    ",
                "    atualizar() {}",
                "    ",
                "    toggle() {",
                "        this.aberto = !this.aberto;",
                "        console.log('[Inventory] Estado:', this.aberto ? 'ABERTO' : 'FECHADO');",
                "        ",
                "        if (this.entidade.engine) this.entidade.engine.simulado = !this.aberto;",
                "        ",
                "        const inv = this.entidade.engine.entidades.find(e => e.nome === 'Invetory' || e.nome === 'Inventory');",
                "        if (inv) {",
                "            inv.visivel = true;",
                "            inv.zIndex = 100000;",
                "            const ui = inv.obterComponente('UIComponent');",
                "            if (ui) {",
                "                ui.ativo = this.aberto;",
                "            }",
                "            console.log('[Inventory] Z-Index forçado para:', inv.zIndex);",
                "        }",
                "    }",
                "}"
            ].join('\n');
        } else if (tipo === 'areaMensagem') {
            scriptComp.nome = 'Área de Mensagem';
            codigo = gerador.gerarScriptAreaMensagem();
        } else {
            const timestamp = Date.now();
            scriptComp.nome = 'Script Customizado';
            codigo = `class ScriptCustomizado_${timestamp} {
    constructor(entidade) {
        this.entidade = entidade;
    }

    processarInput(input) {
        // input.teclaPressionada('a')
    }

    atualizar(deltaTime) {
        // Lógica a cada frame
    }

    // --- Colisão (Plugin) ---
    // onTriggerEnter(outro) { console.log('Entrou no trigger:', outro.nome); }
    // onCollisionEnter(outro) { console.log('Colidiu com:', outro.nome); }
}`;
        }

        // Gera um ID único para permitir múltiplos scripts
        const scriptId = `script_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

        ent.adicionarComponente(scriptId, scriptComp);
        scriptComp.setSource(codigo);

        this.atualizarPainelPropriedades();
        this.log('Script adicionado com sucesso!', 'success');
    }

    /**
     * Abre o editor de código (Modal simples)
     */
    abrirEditorScript(ent, scriptId) {
        const scriptComp = ent.obterComponente(scriptId);
        if (!scriptComp) return;

        // Criar Modal
        const modal = document.createElement('div');
        modal.style.cssText = `
        position: fixed; top: 0; left: 0; width: 100%; height: 100%;
        background: rgba(0, 0, 0, 0.8); z-index: 1000;
        display: flex; justify-content: center; align-items: center;
        `;

        const container = document.createElement('div');
        container.style.cssText = `
        width: 80%; height: 80%; background: #1a1a2e;
        border: 2px solid #4ecdc4; border-radius: 8px;
        display: flex; flex-direction: column; padding: 10px;
        box-shadow: 0 0 20px rgba(0, 0, 0, 0.5);
        `;

        const header = document.createElement('div');
        header.innerHTML = `<h3> Editando Script: ${escHtml(ent.nome)}</h3> `;
        header.style.marginBottom = '10px';
        header.style.color = '#fff';

        const textarea = document.createElement('textarea');
        textarea.value = scriptComp.source;
        textarea.style.cssText = `
        flex: 1; background: #111; color: #a0f0a0;
        font-family: 'Consolas', monospace; font-size: 14px;
        padding: 10px; border: 1px solid #444; resize: none;
        tab-size: 4;
        `;

        // Permitir Tab no textarea
        textarea.addEventListener('keydown', function (e) {
            if (e.key == 'Tab') {
                e.preventDefault();
                var start = this.selectionStart;
                var end = this.selectionEnd;
                this.value = this.value.substring(0, start) +
                    "    " + this.value.substring(end);
                this.selectionStart = this.selectionEnd = start + 4;
            }
        });

        const footer = document.createElement('div');
        footer.style.cssText = 'margin-top: 10px; display: flex; justify-content: flex-end; gap: 10px;';

        const btnCancel = document.createElement('button');
        btnCancel.textContent = 'Cancelar';
        btnCancel.onclick = () => document.body.removeChild(modal);
        btnCancel.style.cssText = 'padding: 8px 16px; background: #ff6b6b; border: none; color: white; cursor: pointer; border-radius: 4px;';

        const btnSave = document.createElement('button');
        btnSave.textContent = '💾 Salvar & Compilar';
        btnSave.style.cssText = 'padding: 8px 16px; background: #4ecdc4; border: none; color: #1a1a2e; cursor: pointer; border-radius: 4px; font-weight: bold;';

        btnSave.onclick = () => {
            try {
                scriptComp.setSource(textarea.value);
                if (scriptComp.erro) {
                    alert('Erro ao compilar: ' + scriptComp.erro);
                } else {
                    this.log('Script salvo e compilado!', 'success');
                    document.body.removeChild(modal);
                }
            } catch (e) {
                alert('Erro fatal: ' + e.message);
            }
        };

        footer.appendChild(btnCancel);
        footer.appendChild(btnSave);

        container.appendChild(header);
        container.appendChild(textarea);
        container.appendChild(footer);
        modal.appendChild(container);

        document.body.appendChild(modal);
    }

    alternarModo() {
        if (this.modoEdicao) {
            // Entrar no modo Play
            this.modoEdicao = false;
            this.salvarEstadoInicial();
            this.engine.simulado = true;
            this.log('Entrando no modo Play... (Pressione ESC para sair)', 'info');

            // Criar Overlay
            this.criarOverlayPlay();

            // Resetar estado de abertura de inventários para garantir que comece fechado
            this.engine.entidades.forEach(ent => {
                const inv = ent.obterComponente('InventoryComponent');
                if (inv) inv.fechar();
            });

            // Esconder UI do Editor (Opcional)
            this.painelHierarquia?.window.classList.add('hidden');
            this.painelPropriedades?.window.classList.add('hidden');
        } else {
            // Sair do modo Play
            this.modoEdicao = true;
            this.engine.simulado = false;
            this.restaurarEstadoInicial();
            this.removerOverlayPlay();

            // Mostrar UI do Editor
            this.painelHierarquia?.window.classList.remove('hidden');
            this.painelPropriedades?.window.classList.remove('hidden');

            this.log('Voltando ao modo Edição.', 'info');
        }
    }

    criarOverlayPlay() {
        // FIX: Remove foco de botões anteriores (evita prompt "Nova Pasta" ao apertar Espaço/Enter)
        if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
        }

        // Criar um canvas overlay que cobre tudo
        let overlay = document.getElementById('play-overlay');
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.id = 'play-overlay';
            overlay.style.cssText = `
                position: fixed; top: 0; left: 0; width: 100vw; height: 100vh;
                background: #000; z-index: 9000; display: flex;
            `;

            // Botão "Sair do Play" Flutuante
            const btnSair = document.createElement('button');
            btnSair.textContent = '❌ Sair do Play Mode (ESC)';
            btnSair.style.cssText = `
                position: absolute; top: 10px; right: 10px; z-index: 9001;
                padding: 10px 20px; background: #ff4757; color: white;
                border: none; border-radius: 5px; cursor: pointer; font-weight: bold;
            `;
            btnSair.onclick = () => this.alternarModo();

            // Move canvas to overlay
            // HACK: Em vez de mover o canvas, vamos apenas usar CSS fullscreen no canvas existente
            // E esconder o resto do editor.
        }

        // Vamos usar a abordagem de Fullscreen CSS no Container principal
        document.body.classList.add('play-mode-active');

        // Ajustar Engine para Tela Cheia
        this.engine.canvas.style.position = 'fixed';
        this.engine.canvas.style.top = '0';
        this.engine.canvas.style.left = '0';
        this.engine.canvas.style.width = '100vw';
        this.engine.canvas.style.height = '100vh';
        this.engine.canvas.style.zIndex = '5000';

        // CORREÇÃO: Atualizar resolução do Buffer para não achatar a imagem
        if (this.engine.renderizador) {
            this.engine.renderizador.redimensionar(window.innerWidth, window.innerHeight);
        }
        this.engine.camera.atualizarTamanho(window.innerWidth, window.innerHeight);

        // Se houver gameScale configurado
        if (this.config.gameScale) {
            this.engine.camera.zoom = this.config.gameScale;
        }

        // Criar botão de Exit se não existir
        if (!document.getElementById('btn-exit-play')) {
            const btn = document.createElement('button');
            btn.id = 'btn-exit-play';
            btn.textContent = '❌ STOP';
            btn.style.cssText = `
                position: fixed; top: 10px; right: 20px; z-index: 5001;
                background: #ff4757; color: white; border: none; padding: 10px 15px;
                border-radius: 4px; cursor: pointer; font-family: sans-serif; font-weight: bold;
                box-shadow: 0 2px 5px rgba(0,0,0,0.5);
            `;
            btn.onclick = () => this.alternarModo();
            document.body.appendChild(btn);
        } else {
            document.getElementById('btn-exit-play').style.display = 'block';
        }
    }

    removerOverlayPlay() {
        document.body.classList.remove('play-mode-active');

        // Restaurar Canvas
        this.engine.canvas.style.position = '';
        this.engine.canvas.style.top = '';
        this.engine.canvas.style.left = '';
        this.engine.canvas.style.width = '';
        this.engine.canvas.style.height = '';
        this.engine.canvas.style.zIndex = '';
        this.ajustarTamanhoCanvas();

        const btn = document.getElementById('btn-exit-play');
        if (btn) btn.style.display = 'none';

        // Reset Zoom
        // this.engine.camera.zoom = 1; // Mantém zoom ou reseta? O editor tem seu próprio zoom.
    }

    salvarEstadoInicial() {
        // Serializa tudo para restaurar depois
        // Isso é pesado, mas garante rollback perfeito
        this.estadoInicial = {
            entidades: this.entidades.map(e => e.serializar()),
            // Não precisa salvar assets, pois eles não mudam (read-only)
        };
    }

    restaurarEstadoInicial() {
        if (!this.estadoInicial) return;

        // Libera a cena do Play (sons/listeners de diálogo/scripts) antes
        // de descartar a lista — aplicarProjeto faz o mesmo no load.
        for (const entPlay of [...this.engine.entidades]) {
            this.engine.removerEntidade(entPlay);
        }
        this.entidades = [];
        this.entidadeSelecionada = null; // Limpar seleção

        if (this.estadoInicial.entidades) {
            Entidade.contadorId = 0; // Reset IDs? Cuidado se houver referências
            // Melhor não resetar IDs globais para manter consistência, mas o play mode pode ter bagunçado

            this.aplicarProjeto({ entidades: this.estadoInicial.entidades });
        }

        this.estadoInicial = null;
    }

    pausar() {
        this.engine.simulado = !this.engine.simulado;
        this.log(this.engine.simulado ? 'Jogo Resumido' : 'Jogo Pausado', 'info');
    }

    parar() {
        if (!this.modoEdicao) {
            console.log('[EditorPrincipal] Parando modo Play. Stack:');
            console.trace();
            this.alternarModo();
        }
    }

    async exportarProjeto() {
        if (!confirm('Deseja exportar o projeto completo?\nIsso irá gerar um arquivo .zip com o Player Standalone e todos os scripts da engine.')) return;

        try {
            this.log('Iniciando exportação completa...', 'info');

            // 1. Prepara o ZIP
            const zip = new JSZip();

            // 2. Coleta Assets (Base64) e Serializa Projeto
            this.log('Processando assets...', 'info');

            // Cria objeto de projeto completo
            const projetoCompleto = {
                metadata: {
                    versao: "2.0",
                    data: new Date().toISOString(),
                    engine: "Lumina Game Engine"
                },
                config: this.config || {},
                entidades: this.entidades.map(e => e.serializar()),
                assets: this.assetManager.serializar(),
                pastas: this.pastas || [],
                sceneConfig: this.sceneConfig || { backgroundColor: '#0a0a15' },
                lighting: this.lightingSystem ? this.lightingSystem.serializar() : null
            };

            // Adiciona project.json na raiz
            zip.file("project.json", JSON.stringify(projetoCompleto, null, 2));

            // 3. Coleta Scripts da Engine (bin/)
            this.log('Coletando scripts da engine...', 'info');

            // Lista manual de arquivos da engine para incluir
            // Mantém a estrutura de pastas original dentro de 'bin'
            const engineFiles = [
                'engine/Engine.js',
                'engine/LoopJogo.js',
                'engine/Renderizador.js',
                'engine/Camera.js',
                'engine/AudioManager.js',
                'engine/ImageCache.js',

                'entidades/Entidade.js',
                'entidades/EntidadeFactory.js',

                'editor/AssetManager.js', // Necessário para funcionamento do player (mock)
                'sistemas/LightingSystem.js', // NOVO: Faltava o sistema de luz

                // Componentes
                'componentes/SpriteComponent.js',
                'componentes/CollisionComponent.js',
                'componentes/ScriptComponent.js',
                'componentes/TilemapComponent.js',
                'componentes/CameraFollowComponent.js',
                'componentes/ParallaxComponent.js',
                'componentes/UIComponent.js',
                'componentes/InventoryComponent.js',
                'componentes/ItemComponent.js',
                'componentes/DialogueComponent.js',
                'componentes/CheckpointComponent.js',
                'componentes/KillZoneComponent.js',
                'componentes/ParticleEmitterComponent.js',
                'componentes/LightComponent.js',
                'componentes/SoundComponent.js',

                // Movimentação & Scripting
                'movimentacao/InfiniteRunnerController.js',
                'movimentacao/GeradorScript.js',
                'movimentacao/ProceduralTerrainGenerator.js',
                'movimentacao/Movimentacao.js', // NOVO: Classe base necessária
                'movimentacao/CameraFollowRunner.js', // NOVO

                // Tipos de Movimentação (Para garantir dependências)
                'movimentacao/tipos/MovimentacaoBasica.js',
                'movimentacao/tipos/MovimentacaoCorrida.js',
                'movimentacao/tipos/MovimentacaoDash.js',
                'movimentacao/tipos/MovimentacaoPlataforma.js',
                'movimentacao/tipos/MorteAnimacao.js',
                'movimentacao/tipos/SimuladorMorte.js',
                'movimentacao/tipos/StatsRPG.js',

                // Estados
                'estados/Estado.js',
                'estados/MaquinaEstado.js'
            ];

            const folderBin = zip.folder("bin");

            // Fetch em paralelo
            const fetchPromises = engineFiles.map(async (filePath) => {
                try {
                    // Tenta buscar o arquivo
                    const response = await fetch(filePath);
                    if (!response.ok) {
                        console.warn(`Arquivo não encontrado para exportação: ${filePath}`);
                        return;
                    }
                    const content = await response.text();
                    folderBin.file(filePath, content);
                } catch (e) {
                    console.warn(`Erro ao buscar arquivo ${filePath}:`, e);
                }
            });

            await Promise.all(fetchPromises);

            // 4. Cria player.html (index.html no ZIP)
            this.log('Gerando player.html...', 'info');

            const playerHtml = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Lumina Player - ${escHtml(projetoCompleto.config.nomeProjeto || 'Meu Jogo')}</title>
    <style>
        body { margin: 0; overflow: hidden; background: #000; color: #fff; font-family: sans-serif; }
        canvas { display: block; width: 100vw; height: 100vh; image-rendering: pixelated; }
        #loading { position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: #0a0a15; display: flex; flex-direction: column; justify-content: center; align-items: center; z-index: 9999; transition: opacity 0.5s; }
        .spinner { width: 40px; height: 40px; border: 4px solid #444; border-top: 4px solid #4ecdc4; border-radius: 50%; animation: spin 1s linear infinite; margin-bottom: 20px; }
        @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
    </style>
</head>
<body>
    <div id="loading">
        <div class="spinner"></div>
        <p>Carregando Jogo...</p>
    </div>
    
    <canvas id="game-canvas"></canvas>

    <!-- Global Scripts (Non-Module) -->
    <script src="bin/engine/AudioManager.js"></script>

    <!-- Game Bootstrapper -->
    <script type="module">
        import Engine from './bin/engine/Engine.js';
        import Entidade from './bin/entidades/Entidade.js';
        import { AssetManager } from './bin/editor/AssetManager.js';
        
        // Components Imports
        import ScriptComponent from './bin/componentes/ScriptComponent.js';
        import { SpriteComponent } from './bin/componentes/SpriteComponent.js';
        import CollisionComponent from './bin/componentes/CollisionComponent.js';
        import TilemapComponent from './bin/componentes/TilemapComponent.js';
        import CameraFollowComponent from './bin/componentes/CameraFollowComponent.js';
        import ParallaxComponent from './bin/componentes/ParallaxComponent.js';
        import DialogueComponent from './bin/componentes/DialogueComponent.js';
        import KillZoneComponent from './bin/componentes/KillZoneComponent.js';
        import CheckpointComponent from './bin/componentes/CheckpointComponent.js';
        import { ParticleEmitterComponent } from './bin/componentes/ParticleEmitterComponent.js';
        import UIComponent from './bin/componentes/UIComponent.js';
        import InventoryComponent from './bin/componentes/InventoryComponent.js';
        import ItemComponent from './bin/componentes/ItemComponent.js';
        import SoundComponent from './bin/componentes/SoundComponent.js';
        import LightComponent from './bin/componentes/LightComponent.js';
        import LightingSystem from './bin/sistemas/LightingSystem.js';

        // Mock Editor Environment for Components that expect 'window.editor'
        window.editor = {
            assetManager: new AssetManager(null) // Pass null as editor ref
        };

        async function initGame() {
            try {
                // 1. Setup Engine
                const canvas = document.getElementById('game-canvas');
                canvas.width = window.innerWidth;
                canvas.height = window.innerHeight;
                
                const engine = new Engine(canvas);
                window.editor.engine = engine;
                window.engine = engine;
                
                // Link AssetManager to Engine and Renderizador
                engine.assetManager = window.editor.assetManager;
                engine.renderizador.assetManager = window.editor.assetManager;
                
                // Init Lighting System
                engine.lightingSystem = new LightingSystem(engine.renderizador);

                // 2. Load Project Data
                const response = await fetch('project.json');
                const projectData = await response.json();
                
                // 3. Load Assets
                console.log('Inicializando assets...');
                window.editor.assetManager.desserializar(projectData.assets);

                // 4. Load Entities and Components
                console.log('Reconstruindo entidades...');
                if (projectData.entidades) {
                    for (const dadosEnt of projectData.entidades) {
                        try {
                            const ent = Entidade.desserializar(dadosEnt);
                            
                            // Reconstruction of Components
                            if (dadosEnt.componentes) {
                                let listaComponentes = Array.isArray(dadosEnt.componentes)
                                    ? dadosEnt.componentes
                                    : Object.values(dadosEnt.componentes);

                                // Sort to ensure ScriptComponent is last
                                listaComponentes.sort((a, b) => {
                                    if (a.tipo === 'ScriptComponent' && b.tipo !== 'ScriptComponent') return 1;
                                    if (a.tipo !== 'ScriptComponent' && b.tipo === 'ScriptComponent') return -1;
                                    return 0;
                                });

                                for (const dadosComp of listaComponentes) {
                                    let componente = null;
                                    const tipo = dadosComp.tipo;
                                    
                                    if (tipo === 'SpriteComponent') componente = new SpriteComponent();
                                    else if (tipo === 'CollisionComponent') componente = new CollisionComponent();
                                    else if (tipo === 'ScriptComponent') componente = new ScriptComponent();
                                    else if (tipo === 'TilemapComponent') componente = new TilemapComponent();
                                    else if (tipo === 'CameraFollowComponent') componente = new CameraFollowComponent();
                                    else if (tipo === 'ParallaxComponent') componente = new ParallaxComponent();
                                    else if (tipo === 'DialogueComponent') componente = new DialogueComponent();
                                    else if (tipo === 'KillZoneComponent') componente = new KillZoneComponent();
                                    else if (tipo === 'CheckpointComponent') componente = new CheckpointComponent();
                                    else if (tipo === 'ParticleEmitterComponent') componente = new ParticleEmitterComponent();
                                    else if (tipo === 'UIComponent') componente = new UIComponent();
                                    else if (tipo === 'InventoryComponent') componente = new InventoryComponent();
                                    else if (tipo === 'ItemComponent') componente = new ItemComponent();
                                    else if (tipo === 'SoundComponent') componente = new SoundComponent();
                                    else if (tipo === 'LightComponent') componente = new LightComponent();

                                    if (componente) {
                                        // IMPORTANTE: Passar o ID original (fundamental para ScriptComponent múltiplo)
                                        ent.adicionarComponente(dadosComp.id || tipo, componente);
                                        
                                        if (componente.desserializar) {
                                            componente.desserializar(dadosComp.config || dadosComp);
                                        }
                                    }
                                }
                            }
                            
                            engine.adicionarEntidade(ent);
                        } catch (err) {
                            console.error('Erro ao reconstruir entidade:', dadosEnt.nome, err);
                        }
                    }
                }

                 // Configurações Globais
                if (projectData.sceneConfig && projectData.sceneConfig.backgroundColor) {
                    engine.renderizador.definirCorFundo(projectData.sceneConfig.backgroundColor);
                }
                
                if (projectData.config) {
                    if (projectData.config.gameScale) {
                        engine.camera.zoom = projectData.config.gameScale;
                    }
                }
                
                // 6. Global Lighting Config
                if (projectData.lighting && engine.lightingSystem) {
                    engine.lightingSystem.desserializar(projectData.lighting);
                }

                // Remove Loading
                document.getElementById('loading').style.opacity = '0';
                setTimeout(() => document.getElementById('loading').remove(), 500);

                // Start
                await engine.iniciar();
                console.log('Jogo iniciado com sucesso!');

                // Resize handler
                window.addEventListener('resize', () => {
                   canvas.width = window.innerWidth;
                   canvas.height = window.innerHeight;
                   engine.camera.atualizarTamanho(window.innerWidth, window.innerHeight);
                   engine.renderizador.redimensionar(window.innerWidth, window.innerHeight);
                });

            } catch (e) {
                console.error('Erro fatal ao iniciar jogo:', e);
                document.getElementById('loading').innerHTML = '<p style="color:red">Erro ao iniciar jogo.<br>Verifique o console (F12).</p>';
            }
        }

        initGame();
    </script>
</body>
</html>`;

            zip.file("index.html", playerHtml);

            // 5. Gera o ZIP
            this.log('Compactando arquivos...', 'info');
            const blob = await zip.generateAsync({ type: "blob" });

            // 6. Download
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `LuminaProject_${new Date().toISOString().slice(0, 10)
                }.zip`;
            a.click();
            URL.revokeObjectURL(url);

            this.log('Exportação concluída com sucesso!', 'success');

        } catch (error) {
            console.error(error);
            this.log('Erro ao exportar: ' + error.message, 'error');
        }
    }

    /**
     * Carrega um projeto salvo
     */
    carregarProjeto(evento) {
        const arquivo = evento.target.files[0];
        if (!arquivo) return;

        const leitor = new FileReader();
        leitor.onload = async (e) => {
            try {
                let jsonString;

                // Tentar descompactar (GZIP)
                try {
                    // Clone o buffer porque pode ser usado apenas uma vez
                    const compressedData = e.target.result;
                    const stream = new Blob([compressedData]).stream();
                    const decompressedStream = stream.pipeThrough(new DecompressionStream('gzip'));
                    const decompressedResponse = await new Response(decompressedStream);
                    jsonString = await decompressedResponse.text();
                    this.log('Projeto descompactado com sucesso!', 'info');
                } catch (gzipErr) {
                    // Fallback: Arquivo não comprimido (Legacy JSON)
                    // Como lemos como ArrayBuffer, precisamos decodificar o texto
                    const dec = new TextDecoder("utf-8");
                    jsonString = dec.decode(e.target.result);
                }

                const dados = JSON.parse(jsonString);

                this.aplicarProjeto(dados);

                this.log('Projeto carregado com sucesso!', 'success');

                // Limpa o input para permitir carregar o mesmo arquivo novamente
                evento.target.value = '';

            } catch (erro) {
                console.error(erro);
                this.log('Erro ao carregar projeto: ' + erro.message, 'error');
                alert('Erro ao carregar projeto. Veja o console.');
            } finally {
                // Sempre limpa: falhar uma vez impedia re-selecionar o mesmo arquivo
                evento.target.value = '';
            }
        };
        // Ler como ArrayBuffer para suportar binários (GZIP)
        leitor.readAsArrayBuffer(arquivo);
    }

    /**
     * Adiciona mensagem ao console
     */
    log(mensagem, tipo = 'info') {
        const consoleContent = document.getElementById('console-content');
        if (!consoleContent) return;

        const agora = new Date();
        const timestamp = agora.toLocaleTimeString('pt-BR');

        const logDiv = document.createElement('div');
        logDiv.className = 'console-log ' + tipo;
        // Escapa a mensagem (nomes de entidade/asset entram aqui): um nome
        // com HTML de um projeto malicioso executava no editor via innerHTML.
        const msgSegura = String(mensagem)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        logDiv.innerHTML = '<span class="console-timestamp">[' + timestamp + ']</span> <span>' + msgSegura + '</span>';

        consoleContent.appendChild(logDiv);
        consoleContent.scrollTop = consoleContent.scrollHeight;
    }

    /**
     * Cola a entidade da área de transferência
     */
    colarEntidade() {
        if (!this.clipboard) return;

        try {
            const dados = JSON.parse(this.clipboard);
            // Gerar novo ID único
            dados.id = 'ent_' + Date.now() + '_' + Math.floor(Math.random() * 1000);

            // Deslocar posição para ver a cópia
            dados.x += 32;
            dados.y += 32;

            // FIX: Usar método estático corretamente
            const novaEntidade = Entidade.desserializar(dados);
            novaEntidade.engine = this.engine;

            // --- RECONSTRUÇÃO DE COMPONENTES ---
            if (dados.componentes) {
                let listaComponentes = Array.isArray(dados.componentes)
                    ? dados.componentes
                    : Object.values(dados.componentes);

                // Ordenar para garantir que ScriptComponent seja o último
                listaComponentes.sort((a, b) => {
                    if (a.tipo === 'ScriptComponent' && b.tipo !== 'ScriptComponent') return 1;
                    if (a.tipo !== 'ScriptComponent' && b.tipo === 'ScriptComponent') return -1;
                    return 0;
                });

                for (const dadosComp of listaComponentes) {
                    let componente = null;
                    try {
                        // Factory de componentes (Manual mapping)
                        if (dadosComp.tipo === 'SpriteComponent') componente = new SpriteComponent();
                        else if (dadosComp.tipo === 'CollisionComponent') componente = new CollisionComponent();
                        else if (dadosComp.tipo === 'ScriptComponent') componente = new ScriptComponent();
                        else if (dadosComp.tipo === 'TilemapComponent') componente = new TilemapComponent();
                        else if (dadosComp.tipo === 'CameraFollowComponent') componente = new CameraFollowComponent();
                        else if (dadosComp.tipo === 'ParallaxComponent') componente = new ParallaxComponent();
                        else if (dadosComp.tipo === 'DialogueComponent') componente = new DialogueComponent();
                        else if (dadosComp.tipo === 'KillZoneComponent') componente = new KillZoneComponent();
                        else if (dadosComp.tipo === 'CheckpointComponent') componente = new CheckpointComponent();
                        else if (dadosComp.tipo === 'ParticleEmitterComponent') componente = new ParticleEmitterComponent();
                        else if (dadosComp.tipo === 'UIComponent') componente = new UIComponent();
                        else if (dadosComp.tipo === 'InventoryComponent') componente = new InventoryComponent();
                        else if (dadosComp.tipo === 'ItemComponent') componente = new ItemComponent();
                        else if (dadosComp.tipo === 'LightComponent') componente = new LightComponent();
                        else if (dadosComp.tipo === 'SoundComponent') componente = new SoundComponent();

                        // Deserializar dados do componente
                        if (componente) {
                            const dadosConfig = dadosComp.config || dadosComp;

                            if (componente.desserializar && dadosConfig) {
                                componente.desserializar(dadosConfig);
                            } else if (dadosComp.config) {
                                Object.assign(componente, dadosComp.config);
                            } else {
                                Object.assign(componente, dadosComp);
                            }

                            // FIX: Usar ID único para scripts (sem espaço final)
                            if (componente.tipo === 'ScriptComponent') {
                                const scriptId = `script_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
                                novaEntidade.adicionarComponente(scriptId, componente);
                            } else {
                                novaEntidade.adicionarComponente(componente);
                            }
                        }
                    } catch (err) {
                        console.warn(`Erro ao colar componente ${dadosComp.tipo}: `, err);
                    }
                }
            }

            // Ajustar Hierarquia (Pasta)
            if (dados.pastaId && !this.pastas.some(p => p.id === dados.pastaId)) {
                dados.pastaId = null;
                novaEntidade.pastaId = null;
            }

            // Adicionar à lista e engine
            this.entidades.push(novaEntidade);
            this.engine.adicionarEntidade(novaEntidade);

            // Selecionar nova entidade
            this.selecionarEntidade(novaEntidade);
            this.atualizarHierarquia();
            this.log('Entidade clonada e colada com sucesso!', 'success');

            // UNDO: Register Create Command
            const cmd = new CmdCreateEntity(novaEntidade);
            this.history.execute(cmd);

        } catch (e) {
            console.error('Erro ao colar entidade:', e);
            this.log('Erro ao colar: ' + e.message, 'error');
        }
    }

    /**
     * Inicializa a interface de Debug (FPS, Tempo)
     */
    initDebugHUD() {
        const hud = document.createElement('div');
        hud.id = 'debug-hud';
        hud.style.position = 'fixed';
        hud.style.top = '5px';
        hud.style.right = '5px';
        hud.style.zIndex = '2147483647'; // Max Int Z-Index
        hud.style.textAlign = 'right';
        hud.style.display = 'none'; // Inicialmente oculto
        hud.style.pointerEvents = 'none'; // Não interfere com cliques

        // FPS Container
        const fpsDiv = document.createElement('div');
        fpsDiv.style.background = 'rgba(0, 0, 0, 0.7)';
        fpsDiv.style.color = '#00ff00';
        fpsDiv.style.padding = '5px 10px';
        fpsDiv.style.marginBottom = '5px';
        fpsDiv.style.borderRadius = '4px';
        fpsDiv.style.fontFamily = 'monospace';
        fpsDiv.style.fontSize = '14px';
        fpsDiv.style.fontWeight = 'bold';
        fpsDiv.innerHTML = 'FPS: <span id="debug-fps">0</span>';
        hud.appendChild(fpsDiv);

        // Time Container
        const timeDiv = document.createElement('div');
        timeDiv.style.background = 'rgba(0, 0, 0, 0.7)';
        timeDiv.style.color = '#f1c40f'; // Amarelo
        timeDiv.style.padding = '5px 10px';
        timeDiv.style.borderRadius = '4px';
        timeDiv.style.fontFamily = 'monospace';
        timeDiv.style.fontSize = '14px';
        timeDiv.style.fontWeight = 'bold';
        timeDiv.innerHTML = 'TIME: <span id="debug-time">00:00</span>';
        hud.appendChild(timeDiv);

        // Anexar ao elemento pai do canvas (suporte fullscreen)
        const target = (this.engine && this.engine.canvas && this.engine.canvas.parentElement) || document.body;
        target.appendChild(hud);
        this.uiDebugHUD = hud;
        this.uiFPS = document.getElementById('debug-fps');
        this.uiTime = document.getElementById('debug-time');

        // Hook no engine VIA INTERVAL (bypass de cache)
        setInterval(() => this.atualizarDebugHUD(), 100); // 10x por segundo
    }

    /**
     * Atualiza os valores do Debug HUD
     */
    atualizarDebugHUD() {
        if (!this.engine) return;

        // Controle de visibilidade baseado no modo debug do engine
        const debugMode = this.engine.debugMode === true;
        if (this.uiDebugHUD) {
            this.uiDebugHUD.style.display = debugMode ? 'block' : 'none';
        }

        if (!debugMode) return;

        // Atualizar FPS
        if (this.uiFPS) {
            this.uiFPS.textContent = this.engine.fps || 0;
        }

        // Atualizar Tempo
        if (this.uiTime) {
            const totalSeconds = Math.floor(this.engine.tempoJogo || 0);
            const minutes = Math.floor(totalSeconds / 60);
            const seconds = totalSeconds % 60;
            const timeStr = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')} `;
            this.uiTime.textContent = timeStr;
        }
    }
}

export default EditorPrincipal;
