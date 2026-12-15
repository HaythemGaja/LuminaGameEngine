/**
 * InventoryComponent.js
 * Gerencia o inventário de uma entidade (geralmente o Player)
 */
export default class InventoryComponent {
    constructor() {
        this.tipo = 'InventoryComponent';
        this.nome = 'Inventário';
        this.ativo = true;

        // Configuração
        this.slots = 5; // Número máximo de slots
        this.items = []; // Array de itens { id, qtd, icon }

        // Estado
        this.entidade = null;
        this.aberto = false; // Começa fechado por padrão
    }

    inicializar(entidade) {
        this.entidade = entidade;
    }

    toggle() {
        this.aberto = !this.aberto;
        return this.aberto;
    }

    abrir() { this.aberto = true; }
    fechar() { this.aberto = false; }


    /**
     * Adiciona um item ao inventário
     * @param {string} itemId - ID do item (ex: 'potion')
     * @param {number} qtd - Quantidade a adicionar (default: 1)
     * @param {string} icon - (Opcional) Asset ID do ícone
     * @returns {boolean} - True se adicionou, False se inventário cheio
     */
    addItem(itemId, qtd = 1, icon = null) {
        // Quantidade inválida corromperia a pilha (negativa/NaN/fracionada:
        // item tem contagem inteira — 1.5 gemas não faz sentido na UI/save)
        if (!Number.isInteger(qtd) || qtd <= 0) return false;

        // 1. Tenta empilhar (stack)
        const existingItem = this.items.find(i => i.id === itemId);
        if (existingItem) {
            existingItem.qtd += qtd;
            // Atualiza ícone se o novo tiver e o antigo não (ou sobrescreve?)
            // Vamos assumir que mantém o do primeiro, ou atualiza se vier um novo
            if (icon) existingItem.icon = icon;

            console.log(`[Inventory] Added ${qtd} to existing ${itemId}. Total: ${existingItem.qtd}`);
            return true;
        }

        // 2. Novo slot (se tiver espaço)
        if (this.items.length < this.slots) {
            this.items.push({ id: itemId, qtd: qtd, icon: icon });
            console.log(`[Inventory] Added new item ${itemId} (x${qtd})`);
            return true;
        }

        console.log(`[Inventory] Full! Cannot add ${itemId}`);
        return false;
    }

    /**
     * Remove um item
     */
    removeItem(itemId, qtd = 1) {
        if (!Number.isInteger(qtd) || qtd <= 0) return false;

        const index = this.items.findIndex(i => i.id === itemId);
        if (index === -1) return false;

        const item = this.items[index];
        item.qtd -= qtd;

        if (item.qtd <= 0) {
            this.items.splice(index, 1);
        }
        return true;
    }

    /**
     * Verifica se tem o item
     */
    hasItem(itemId) {
        return this.items.some(i => i.id === itemId);
    }

    // Serialização para salvar o jogo
    serializar() {
        return {
            tipo: 'InventoryComponent',
            ativo: this.ativo, // antes omitido: HUD/inventário desligado renascia ligado
            slots: this.slots,
            items: JSON.parse(JSON.stringify(this.items)) // Deep copy para evitar referência compartilhada
        };
    }

    desserializar(dados) {
        const cfg = (dados && dados.config) || dados || {};
        this.ativo = cfg.ativo !== undefined ? cfg.ativo : true;
        this.slots = cfg.slots || 5;
        // Cópia profunda (idem serializar): addItem após o load mutava o
        // objeto de save do chamador via referência compartilhada.
        this.items = cfg.items ? JSON.parse(JSON.stringify(cfg.items)) : [];
    }
}
