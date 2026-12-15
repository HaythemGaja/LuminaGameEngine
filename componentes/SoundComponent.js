export default class SoundComponent {
    constructor(entidade) {
        this.entidade = entidade;

        // Propriedades Serializáveis
        // Propriedades Serializáveis
        this.tipo = 'SoundComponent';
        this.assetId = '';      // ID do arquivo de áudio
        this._volume = 1.0;      // 0 a 1 (Backing field)
        this.loop = false;      // Repetir?
        this.autoplay = false;  // Tocar ao iniciar?
        this.isMusic = false;   // É música de fundo?

        // Estado Interno
        this.playing = false;
        this.source = null;     // Referência ao AudioSource (se SFX) ou Element (se Music)
    }

    // Getter/Setter para Volume (Atualização em Tempo Real)
    get volume() { return this._volume; }
    set volume(val) {
        this._volume = val;
        if (this.playing && window.AudioManager) {
            if (this.isMusic) {
                window.AudioManager.setMusicVolume(val);
            } else if (this.source && this.source.setVolume) {
                this.source.setVolume(val);
            }
        }
    }

    iniciar() {
        if (this.autoplay && this.assetId) {
            this.play();
        }
    }

    play() {
        if (typeof window === 'undefined' || !window.AudioManager) return;

        if (this.isMusic) {
            window.AudioManager.playMusic(this.assetId, this._volume, this.loop);
            this.playing = true;
        } else {
            // SFX
            this.source = window.AudioManager.play(this.assetId, this._volume, this.loop);
            if (this.source) this.playing = true;
        }
    }

    stop() {
        if (typeof window === 'undefined' || !window.AudioManager) return;

        if (this.isMusic) {
            // Só para a música global se FOI este componente que a iniciou:
            // destruir um componente de música parado matava a faixa de outro.
            if (this.playing) window.AudioManager.stopMusic();
        } else {
            if (this.source && this.source.stop) {
                try { this.source.stop(); } catch (e) { }
                this.source = null;
            }
        }
        this.playing = false;
    }

    serializar() {
        return {
            tipo: 'SoundComponent',
            assetId: this.assetId,
            volume: this._volume,
            loop: this.loop,
            autoplay: this.autoplay,
            isMusic: this.isMusic
        };
    }

    desserializar(dados) {
        const cfg = (dados && dados.config) || dados || {};
        this.assetId = cfg.assetId || '';
        // Finite guard: volume NaN do save envenenava o canal para sempre
        this.volume = Number.isFinite(cfg.volume) ? cfg.volume : 1.0;
        this.loop = cfg.loop || false;
        this.autoplay = cfg.autoplay || false;
        this.isMusic = cfg.isMusic || false;
    }

    // Entidade.destruir()/removerComponente() chamam destruir();
    // sem este método o som continuava tocando após a remoção.
    destruir() {
        this.stop();
    }

    onDestroy() {
        // Parar som ao destruir o objeto (legado: chamado no restore do editor)
        this.stop();
    }
}
