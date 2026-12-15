import Movimentacao from '../Movimentacao.js';
import Estado from '../../estados/Estado.js';

/**
 * MovimentacaoPlataforma - Movimentação estilo plataforma 2D
 * Estados: Chao, Pulando, Caindo
 */
class MovimentacaoPlataforma extends Movimentacao {
    constructor() {
        super('Movimentação Plataforma', 'Movimentação lateral (A/D) com pulo (Espaço) e gravidade');

        // Parâmetros padrão
        this.definirParametro('velocidadeHorizontal', 200);
        this.definirParametro('forcaPulo', 500);
        this.definirParametro('gravidade', 1000);
        this.definirParametro('alturaChao', 400); // Posição Y do chão
        this.definirParametro('teclaPulo', ' '); // Espaço
    }

    /**
     * Inicializa os estados da movimentação
     */
    inicializar(entidade) {
        const forcaPulo = this.obterParametro('forcaPulo');

        // Habilitar gravidade na engine se não estiver
        entidade.temGravidade = true;
        // Gravidade 0 explícita é válida (|| transformava em 1000)
        const gravidadeParam = this.obterParametro('gravidade');
        const gravidade = Number.isFinite(gravidadeParam) ? gravidadeParam : 1000;
        entidade.gravidade = gravidade;

        // Chão desta classe (usada via Player, que NÃO integra velocidade
        // nem tem CollisionComponent): plano em alturaChao, onde a base da
        // entidade (y + altura) pousa. Sem isto a classe era inerte via
        // Player: estados vazios e noChao nunca setado em lugar nenhum.
        const alturaChao = this.obterParametro('alturaChao');

        // Inicializa variáveis
        entidade.velocidadeY = 0;
        entidade.noChao = (entidade.y + (entidade.altura || 32)) >= alturaChao;

        const aplicarFisica = (ent, dt) => {
            ent.x += ent.velocidadeX * dt;
            ent.velocidadeY += gravidade * dt;
            ent.y += ent.velocidadeY * dt;
            const base = ent.y + (ent.altura || 32);
            if (base >= alturaChao) {
                ent.y = alturaChao - (ent.altura || 32);
                ent.velocidadeY = 0;
                ent.noChao = true;
            } else if (ent.velocidadeY > 0) {
                ent.noChao = false;
            }
        };

        // Estado: No Chão
        const estadoChao = new Estado('chao', {
            aoEntrar: (ent) => {
                ent.velocidadeY = 0;
            },
            aoAtualizar: (ent, dt) => {
                aplicarFisica(ent, dt);
            }
        });

        // Estado: Pulando
        const estadoPulando = new Estado('pulando', {
            aoEntrar: (ent) => {
                ent.velocidadeY = -forcaPulo;
                ent.noChao = false;
            },
            aoAtualizar: (ent, dt) => {
                aplicarFisica(ent, dt);
            }
        });

        // Estado: Caindo
        const estadoCaindo = new Estado('caindo', {
            aoEntrar: (ent) => {
                ent.noChao = false;
            },
            aoAtualizar: (ent, dt) => {
                aplicarFisica(ent, dt);
            }
        });

        // Adiciona estados à máquina
        this.maquinaEstado
            .adicionarEstado('chao', estadoChao)
            .adicionarEstado('pulando', estadoPulando)
            .adicionarEstado('caindo', estadoCaindo)
            .definirEstadoInicial('chao')
            .definirEntidade(entidade);

        // Transições
        const estaNoChao = (ent) => ent.noChao || ent.estavaNoChao;

        this.maquinaEstado.adicionarTransicao('chao', 'pulando', (ent) => {
            return ent.iniciouPulo;
        });

        this.maquinaEstado.adicionarTransicao('chao', 'caindo', (ent) => {
            // Se saiu do chão
            return !estaNoChao(ent);
        });

        this.maquinaEstado.adicionarTransicao('pulando', 'caindo', (ent) => {
            return ent.velocidadeY >= 0;
        });

        this.maquinaEstado.adicionarTransicao('caindo', 'chao', (ent) => {
            return estaNoChao(ent);
        });

        // Safety transition
        this.maquinaEstado.adicionarTransicao('pulando', 'chao', (ent) => {
            return estaNoChao(ent) && ent.velocidadeY >= 0;
        });
    }

    /**
     * Processa input de plataforma
     */
    processarInput(entidade, input) {
        // Se estiver morto, não processa input
        if (entidade.morto) {
            entidade.velocidadeX = 0;
            return;
        }

        const velocidadeHorizontal = this.obterParametro('velocidadeHorizontal');
        const teclaPulo = this.obterParametro('teclaPulo');

        let vx = 0;

        if (input.teclaPressionada('a') || input.teclaPressionada('A')) {
            vx = -velocidadeHorizontal;
        }
        if (input.teclaPressionada('d') || input.teclaPressionada('D')) {
            vx = velocidadeHorizontal;
        }

        entidade.velocidadeX = vx;

        // Verifica pulo (apenas se estiver no chão atual ou frame anterior)
        if (input.teclaPrecionadaAgora(teclaPulo) && (entidade.noChao || entidade.estavaNoChao)) {
            entidade.iniciouPulo = true;
        } else {
            entidade.iniciouPulo = false;
        }
    }
}

export default MovimentacaoPlataforma;
