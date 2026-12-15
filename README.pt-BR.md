<p align="center">
  <img src="assets/logo/lumina-logo.png" alt="Lumina Engine Logo" width="700">
</p>

<h1 align="center">✨ Lumina Engine</h1>

<p align="center">
  <strong>Illuminate Your Game Development</strong><br>
  <em>Motor de Jogo 2D completo com Editor Visual em JavaScript puro</em>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-2.0-blue" alt="Version">
  <img src="https://img.shields.io/badge/license-MIT-green" alt="License">
  <img src="https://img.shields.io/badge/javascript-ES6+-yellow" alt="JavaScript">
  <img src="https://img.shields.io/badge/2D-Game%20Engine-purple" alt="2D Game Engine">
</p>

<p align="center">
  <a href="README.md">English</a> •
  <a href="README.pt-BR.md">Português (Brasil)</a>
</p>

---

> ⚠️ **Aviso Importante**  
> Lumina Engine é um projeto open source com foco educacional, experimental e arquitetural.
> Não tem como objetivo competir diretamente com engines comerciais, mas sim demonstrar
> conceitos avançados de game development, arquitetura ECS e ferramentas de editor em JavaScript puro.

---

## 🎯 Público-Alvo

- Desenvolvedores que querem aprender sobre game engines
- Programadores interessados em ECS (Entity-Component-System)
- Estudantes de ciência da computação
- Entusiastas de game dev sem frameworks
- Criadores de jogos 2D simples

---

## ❓ Por que JavaScript Puro?

- **Controle total** sobre a arquitetura da engine
- **Nenhuma dependência de runtime da engine** - o editor carrega o JSZip via CDN apenas para exportação ZIP (requer internet só para esse recurso); o Vite é apenas ferramenta de desenvolvimento
- **Fácil de estudar e debugar** - sem mágica de frameworks
- **Execução direta no navegador** - sem necessidade de build
- **Foco em fundamentos** - aprenda conceitos centrais, não frameworks

---

## ✨ Destaques

- 🖼️ **Editor Visual WYSIWYG** - Crie jogos sem programar
- 🧩 **Arquitetura ECS** - Entity-Component-System modular
- 🎨 **Sistema de Partículas** - Com templates reutilizáveis
- 💡 **Iluminação 2D** - Luzes dinâmicas e sombras
- 🗺️ **Tilemap Editor** - Construa mapas visualmente
- 🎬 **Editor de Animações** - Configure sprites e animações
- 📜 **Sistema de Scripts** - Comportamentos customizáveis
- 🎯 **Física 2D** - Colisões, gravidade e plataformas

---

## 🚀 Quick Start

### 1. Clone o Repositório

```bash
git clone https://github.com/uareke/LuminaGameEngine.git
cd LuminaGameEngine
```

### 2. Abra o Editor

Sirva esta pasta com um servidor local — abrir `index.html` via `file://` não carrega (módulos ES e `fetch` são bloqueados em URLs de arquivo):

> ```bash
> # Opção 1: Python
> python -m http.server 8000
> 
> # Opção 2: Node.js
> npx http-server
> 
> # Opção 3: VS Code Live Server
> # Instale a extensão "Live Server" e clique com botão direito > "Open with Live Server"
> ```

Depois abra a URL local que ele imprimir em um navegador moderno (Chrome, Firefox, Edge).

#### Build de desenvolvimento (opcional)

O caminho com servidor estático acima não precisa de instalação. Para usar o build do Vite — ou rodar a suíte de testes — você precisa de Node.js `^20.19.0 || >=22.12.0`:

```bash
npm install
npm run dev     # servidor de desenvolvimento (imprime sua URL /lumina/)
npm run build   # build de produção em dist/, servido a partir da base /lumina/
npm test        # suíte de testes headless (node --test; funciona sem install)
```

### 3. Crie Seu Primeiro Jogo

1. **Adicione um Asset**
   - Clique no painel de Assets
   - Upload de uma imagem (sprite)
   - Configure frames e animações

2. **Crie uma Entidade**
   - Clique em `+ Criar` → `Player`
   - Selecione a entidade no canvas

3. **Adicione Componentes**
   - No painel de propriedades: `+ Adicionar Componente`
   - Escolha: `Sprite Renderer`, `Box Collider`, `Script Plataforma`

4. **Teste**
   - Clique em `▶ Play`
   - Use setas para mover, espaço para pular

5. **Salve**
   - `💾 Salvar` para exportar o projeto

---

## 📚 Documentação

### Documentação Completa
- **[📖 Documentação Completa](docs/GAME_ENGINE_COMPLETA.pt-BR.md)** - Guia completo da engine

### Tutoriais em Vídeo
- **[🎮 Tutorial de Plataforma](docs/PLATFORMER_TUTORIAL.pt-BR.md)** - Como criar um personagem de plataforma ([Português](docs/PLATFORMER_TUTORIAL.pt-BR.md) | [English](docs/PLATFORMER_TUTORIAL.md))
  - 📺 **[Assistir Vídeo](https://youtu.be/cUXe44JrpEs)** - Guia em vídeo passo a passo
- **[📷 Tutorial de Camera Follow](docs/CAMERA_FOLLOW_TUTORIAL.pt-BR.md)** - Fazer a câmera seguir o jogador ([Português](docs/CAMERA_FOLLOW_TUTORIAL.pt-BR.md) | [English](docs/CAMERA_FOLLOW_TUTORIAL.md))
  - 📺 **[Assistir Vídeo](https://youtu.be/5M8ysytr_6g)** - Guia rápido de configuração
- **[🌍 Tutorial de Gravidade](docs/GRAVITY_TUTORIAL.pt-BR.md)** - Adicionar gravidade ao jogador ([Português](docs/GRAVITY_TUTORIAL.pt-BR.md) | [English](docs/GRAVITY_TUTORIAL.md))
  - 📺 **[Assistir Vídeo](https://youtu.be/Tpd6zxvGj38)** - Configuração básica de gravidade
- **[💀 Tutorial de Morte & Respawn](docs/DEATH_RESPAWN_TUTORIAL.pt-BR.md)** - Sistema de zonas de morte e checkpoints ([Português](docs/DEATH_RESPAWN_TUTORIAL.pt-BR.md) | [English](docs/DEATH_RESPAWN_TUTORIAL.md))
  - 📺 **[Assistir Vídeo](https://www.youtube.com/watch?v=liPqRAmKCWk)** - Sistema completo de morte

### Guias Específicos
- **[🏃 Guia de Movimento do Jogador](docs/PLAYER_MOVEMENT_GUIDE.pt-BR.md)** - Sistema de movimento detalhado ([Português](docs/PLAYER_MOVEMENT_GUIDE.pt-BR.md) | [English](docs/PLAYER_MOVEMENT_GUIDE.md))

---

## 🏗️ Arquitetura

### Estrutura do Projeto

```
LuminaGameEngine/
├── index.html              # Editor visual
├── main.js                 # Entry point
├── engine/                 # Core da engine
│   ├── Engine.js
│   ├── LoopJogo.js
│   ├── Renderizador.js
│   └── Camera.js
├── componentes/            # Componentes ECS
│   ├── SpriteComponent.js
│   ├── CollisionComponent.js
│   ├── ParticleEmitterComponent.js
│   ├── LightComponent.js
│   └── ...
├── editor/                 # Editor visual
│   ├── EditorPrincipal.js
│   ├── AssetManager.js
│   ├── EditorAnimation.js
│   └── ...
├── sistemas/               # Sistemas especializados
│   └── LightingSystem.js
└── docs/          # Documentação
```

### Padrão ECS

```javascript
// Entity (Container)
const player = new Entidade('player');

// Components (Dados + Comportamento)
player.adicionarComponente('SpriteComponent', new SpriteComponent());
player.adicionarComponente('CollisionComponent', new CollisionComponent());
player.adicionarComponente('script_movimento', new ScriptComponent());

// Systems (Lógica Global)
// Processam componentes no game loop
```

---

## 🎯 Recursos

### ✅ Implementado

#### Editor
- [x] Interface WYSIWYG completa
- [x] Hierarquia de entidades (tree view)
- [x] Painel de propriedades dinâmico
- [x] Asset manager com preview
- [x] Editor de sprites (fatiar sprite sheets)
- [x] Editor de animações
- [x] Editor de partículas
- [x] Editor de iluminação
- [x] Tilemap painter
- [x] Grid e snap-to-grid
- [x] Gizmos visuais
- [x] Console de debug

#### Engine Core
- [x] Game loop otimizado
- [x] Sistema de renderização 2D
- [x] Câmera com zoom e pan
- [x] Sistema de input (teclado/mouse)
- [x] Delta time preciso
- [x] Serialização/Desserialização

#### Componentes
- [x] **SpriteComponent** - Renderização de sprites
- [x] **CollisionComponent** - Colisões AABB
- [x] **ParticleEmitterComponent** - Sistema de partículas
- [x] **LightComponent** - Iluminação 2D
- [x] **TilemapComponent** - Tilemaps
- [x] **CameraFollowComponent** - Câmera que segue
- [x] **DialogueComponent** - Sistema de diálogos
- [x] **ParallaxComponent** - Fundos parallax
- [x] **ScriptComponent** - Scripts customizados
- [x] **CheckpointComponent** - Checkpoints
- [x] **KillZoneComponent** - Áreas de morte
- [x] **SoundComponent** - Reprodução de som/música

#### Sistemas
- [x] **Física 2D** - Gravidade, colisões
- [x] **Animações** - Frame-based sprites
- [x] **Partículas** - Sistema completo com templates
- [x] **Iluminação** - Luzes dinâmicas e sombras
- [x] **Tilemap** - Editor e renderização
- [x] **Scripts** - Sistema de scripting

#### Recursos Avançados
- [x] Templates de partículas reutilizáveis
- [x] Presets de iluminação
- [x] Gerador de scripts (movimento, IA, combate)
- [x] One-way platforms
- [x] Triggers (colisores sem física)
- [x] Exportação de projetos (JSON)
- [x] Importação de projetos
- [x] Drag & drop de assets

### 🚧 Roadmap

- [ ] Tilemaps com auto-tiling
- [ ] Pathfinding (A*)
- [ ] Shaders customizáveis
- [ ] Visual scripting (nodes)
- [ ] Mobile controls
- [ ] Multiplayer básico
- [ ] Plugin system

---

## 🎨 Exemplos

### Jogo de Plataforma

```javascript
// Player com movimento e física
const player = new Entidade('player');
player.adicionarComponente('SpriteComponent', sprite);
player.adicionarComponente('CollisionComponent', collider);
player.adicionarComponente('script_platform', scriptPlataforma);
player.adicionarComponente('CameraFollowComponent', cameraFollow);
```

### Sistema de Partículas (Fogo)

```javascript
const fogueira = new Entidade('objeto');
const emitter = new ParticleEmitterComponent();
emitter.aplicarPreset('fogo');
emitter.emitindo = true;
fogueira.adicionarComponente('ParticleEmitterComponent', emitter);
```

### NPC com Diálogo

```javascript
const npc = new Entidade('npc');
const dialogue = new DialogueComponent();
dialogue.adicionarDialogo({
    texto: "Bem-vindo à vila!",
    nomePersonagem: "Guardião"
});
npc.adicionarComponente('DialogueComponent', dialogue);
```

Mais exemplos na [documentação completa](docs/GAME_ENGINE_COMPLETA.pt-BR.md#exemplos-de-uso).

---

## 🛠️ Tecnologias

- **JavaScript ES6+** - Linguagem principal
- **HTML5 Canvas** - Renderização
- **CSS3** - Interface do editor
- **O núcleo da engine não tem dependências de runtime** - 100% vanilla (JSZip via CDN só para exportação ZIP; Vite só para builds de desenvolvimento)

---

## 📖 Tutoriais

### Tutorial 1: Criando um Jogo de Plataforma

1. **Setup Inicial**
   - Crie um novo projeto
   - Upload de sprite do player (32x32px)
   - Configure animações: idle, walk, jump

2. **Player**
   - Crie entidade "Player"
   - Adicione: Sprite, Collision, Script Plataforma
   - Configure velocidade: 200px/s
   - Configure pulo: 400px/s

3. **Cenário**
   - Crie entidade "Tilemap"
   - Adicione TilemapComponent
   - Upload de tileset
   - Pinte o mapa com tiles sólidos

4. **Iluminação**
   - Adicione LightComponent ao player
   - Cor: #ffffff, Raio: 150, Intensidade: 0.8
   - Configure cena: Background escuro

5. **Teste**
   - Play → Teste movimento e pulo
   - Ajuste física se necessário

6. **Salve**
   - Salvar projeto → `plataforma_basico.json`

### Tutorial 2: Sistema de Partículas

1. **Abra Editor de Partículas** (botão ✨)

2. **Crie Template**
   - Nome: "fogo_tocha"
   - Taxa: 30 part/s
   - Cor inicial: #ff6600
   - Cor final: #ff000000
   - Ângulo: 260-280° (para cima)
   - Gravidade: -50

3. **Aplique na Cena**
   - Crie entidade "Tocha"
   - Adicione ParticleEmitterComponent
   - Selecione template "fogo_tocha"
   - Ative "Emitindo"

4. **Adicione Luz**
   - Adicione LightComponent
   - Cor: #ff6600 (mesma do fogo)
   - Intensidade: 0.7

Mais tutoriais na [documentação completa](docs/GAME_ENGINE_COMPLETA.pt-BR.md).

---

## 🐛 Troubleshooting

### Assets não carregam

- ✅ Use servidor local (não `file://`)
- ✅ Verifique console para erros CORS
- ✅ Use Base64 para testes rápidos

### Colisões não funcionam

- ✅ Ambas entidades têm CollisionComponent?
- ✅ `largura` e `altura` estão definidos?
- ✅ Colliders não são `isTrigger`?

### Performance ruim

- ✅ Reduza partículas (`maxParticulas`)
- ✅ Desative gizmos no Play
- ✅ Use culling (não renderizar fora da tela)

Mais soluções no [troubleshooting guide](docs/GAME_ENGINE_COMPLETA.pt-BR.md#troubleshooting).

---

## 🤝 Contribuindo

Contribuições são bem-vindas!

1. Fork o projeto
2. Crie uma branch: `git checkout -b feature/minha-feature`
3. Commit: `git commit -m 'Add: minha feature'`
4. Push: `git push origin feature/minha-feature`
5. Abra um Pull Request

### Diretrizes

- Código em **ES6+**
- Documente funções públicas com **JSDoc**
- Teste antes de submeter
- Siga convenção de nomenclatura existente

---

## 📜 Licença

Este projeto é open source sob a licença MIT.

---

## 🎓 Aprendendo Mais

### Recursos Educacionais

- **[Documentação Completa](docs/GAME_ENGINE_COMPLETA.pt-BR.md)** - Aprenda tudo sobre a engine
- **[Exemplos de Código](docs/GAME_ENGINE_COMPLETA.pt-BR.md#exemplos-de-uso)** - Snippets prontos
- **Código Fonte** - Explore e aprenda com o código

### Conceitos Importantes

- **ECS (Entity-Component-System)** - Arquitetura modular
- **Game Loop** - Update → Render
- **Delta Time** - Consistência em qualquer FPS
- **AABB Collision** - Colisões retangulares
- **Sprite Animation** - Frame-based
- **Particle Systems** - Efeitos visuais

---

## 📞 Suporte

- **Bugs**: Abra uma [issue](https://github.com/uareke/LuminaGameEngine/issues)
- **Features**: Sugira no [discussions](https://github.com/uareke/LuminaGameEngine/discussions)
- **Documentação**: Consulte a pasta [`docs/`](docs/)

---

## 🌟 Showcase

Compartilhe seus jogos criados com a engine! Abra uma issue com a tag `showcase`.

---

## 🙏 Agradecimentos

Inspirações:
- **Unity** - Interface e workflow
- **Godot** - Sistema de nós/componentes
- **Phaser.js** - API e estrutura

---

## 📊 Status do Projeto

![Status](https://img.shields.io/badge/status-active-success)
![Commits](https://img.shields.io/github/commit-activity/m/uareke/LuminaGameEngine)
![Issues](https://img.shields.io/github/issues/uareke/LuminaGameEngine)

**Última atualização**: Dezembro 2026  
**Versão**: 2.0  
**Desenvolvedor**: Alex Sandro Martins de Araujo

---

## 🚀 Let's Build Amazing Games!

**Comece agora** servindo esta pasta localmente (veja o Início Rápido) e criando seu primeiro jogo!

  <img src="assets/logo/lumina-logo.png" alt="Lumina Engine Logo" width="700">
> _"Illuminate your creativity, one game at a time"_ ✨

---

**Made with ❤️ using Vanilla JavaScript**

