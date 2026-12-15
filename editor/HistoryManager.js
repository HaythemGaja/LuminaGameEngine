/**
 * Sistema de Undo/Redo usando Command Pattern
 */

export class HistoryManager {
    constructor(editor) {
        this.editor = editor;
        this.undoStack = [];
        this.redoStack = [];
        this.maxHistory = 50;
    }

    /**
     * Executa um comando e o adiciona à pilha de undo
     * @param {Command} command 
     */
    execute(command) {
        if (!command) return;

        // Executa o comando (alguns comandos já são execs na criação, mas o padrão é chamar execute aqui ou ele já ter sido feito)
        // No nosso caso, geralmente a ação já aconteceu (ex: moveu), então o comando armazena o estado.
        // Mas para ações como "Colar", podemos encapsular tudo.
        // Para manter consistência: Se o comando for "State-based" (registra o que JÁ aconteceu), não chamamos execute aqui.
        // Se for "Action-based" (fazer algo novo), chamamos.
        // Vamos assumir que os comandos passados para cá representam ações JÁ EFETUADAS que precisam ser registradas,
        // OU ações que precisam ser executadas agora.

        // Vamos adotar: O chamador executa a ação e CRIA o comando com os dados 'antes' e 'depois',
        // ENTÃO chama history.push(cmd).

        this.undoStack.push(command);

        // Limpa redo ao fazer nova ação
        this.redoStack = [];

        // Limite
        if (this.undoStack.length > this.maxHistory) {
            this.undoStack.shift();
        }

        this.editor.log('Ação registrada: ' + command.name, 'info');
    }

    /**
     * Esvazia as pilhas. Obrigatório ao trocar de projeto/cena:
     * sem limpar, Ctrl+Z após o load ressuscitava entidades do
     * projeto anterior na cena nova (e Ctrl+Y idem).
     */
    clear() {
        this.undoStack = [];
        this.redoStack = [];
    }

    undo() {
        if (this.undoStack.length === 0) {
            this.editor.log('Nada para desfazer.', 'warning');
            return;
        }

        const command = this.undoStack.pop();
        this.redoStack.push(command);
        command.undo(this.editor);
        this.editor.log('Desfeito: ' + command.name, 'success');

        // Atualiza UI se necessário
        this.editor.atualizarHierarquia();
    }

    redo() {
        if (this.redoStack.length === 0) {
            this.editor.log('Nada para refazer.', 'warning');
            return;
        }

        const command = this.redoStack.pop();
        this.undoStack.push(command);
        command.execute(this.editor);
        this.editor.log('Refeito: ' + command.name, 'success');

        // Atualiza UI se necessário
        this.editor.atualizarHierarquia();
    }
}

// --- COMANDOS ---

export class CmdMoveEntity {
    constructor(entity, startX, startY, endX, endY) {
        this.name = `Mover ${entity.nome}`;
        this.entityId = entity.id;
        this.startX = startX;
        this.startY = startY;
        this.endX = endX;
        this.endY = endY;
    }

    undo(editor) {
        const ent = editor.entidades.find(e => e.id === this.entityId);
        if (ent) {
            ent.x = this.startX;
            ent.y = this.startY;
            editor.selecionarEntidade(ent);
        }
    }

    execute(editor) {
        const ent = editor.entidades.find(e => e.id === this.entityId);
        if (ent) {
            ent.x = this.endX;
            ent.y = this.endY;
            editor.selecionarEntidade(ent);
        }
    }
}

export class CmdResizeEntity {
    constructor(entity, startW, startH, endW, endH) {
        this.name = `Redimensionar ${entity.nome}`;
        this.entityId = entity.id;
        this.startW = startW;
        this.startH = startH;
        this.endW = endW;
        this.endH = endH;
    }

    undo(editor) {
        const ent = editor.entidades.find(e => e.id === this.entityId);
        if (ent) {
            ent.largura = this.startW;
            ent.altura = this.startH;
            editor.selecionarEntidade(ent);
        }
    }

    execute(editor) {
        const ent = editor.entidades.find(e => e.id === this.entityId);
        if (ent) {
            ent.largura = this.endW;
            ent.altura = this.endH;
            editor.selecionarEntidade(ent);
        }
    }
}

export class CmdCreateEntity {
    constructor(entity) {
        this.name = `Criar ${entity.nome}`;
        this.entity = entity; // Guarda referência (ou poderia serializar)
        this.entityId = entity.id;
    }

    undo(editor) {
        // Remover
        const idx = editor.entidades.findIndex(e => e.id === this.entityId);
        if (idx !== -1) {
            editor.entidades.splice(idx, 1);
            editor.engine.removerEntidade(this.entity); // Engine espera o objeto, não o id
            editor.selecionarEntidade(null);
        }
    }

    execute(editor) {
        // Recriar / Re-adicionar
        // Verifica se já não está lá (sanity check)
        if (!editor.entidades.some(e => e.id === this.entityId)) {
            editor.entidades.push(this.entity);
            editor.engine.adicionarEntidade(this.entity);
            editor.selecionarEntidade(this.entity);
        }
    }
}

export class CmdDeleteEntity {
    constructor(entity) {
        this.name = `Deletar ${entity.nome}`;
        this.entity = entity;
        this.entityId = entity.id;
        this.index = -1; // preenchido no execute (posição p/ restaurar no undo)
        // Importante: Serializar se quisermos persistência robusta, 
        // mas manter a referência em memória funciona se não recarregarmos a página.
        // Para garantir, vamos manter a referência do objeto, pois o JS não deleta se tiver ref.
    }

    undo(editor) {
        // Restaurar (Desfazer a deleção) — na MESMA posição (antes ia p/ o fim)
        if (!editor.entidades.some(e => e.id === this.entityId)) {
            if (this.index >= 0 && this.index <= editor.entidades.length) {
                editor.entidades.splice(this.index, 0, this.entity);
            } else {
                editor.entidades.push(this.entity);
            }
            editor.engine.adicionarEntidade(this.entity);
            editor.selecionarEntidade(this.entity);
        }
    }

    execute(editor) {
        // Deletar novamente
        const idx = editor.entidades.findIndex(e => e.id === this.entityId);
        this.index = idx;
        if (idx !== -1) {
            editor.entidades.splice(idx, 1);
            editor.engine.removerEntidade(this.entity); // Engine espera o objeto, não o id
            editor.selecionarEntidade(null);
        }
    }
}

export class CmdChangeProperty {
    /**
     * @param alvo: id (string, forma antiga) OU objeto-alvo direto
     *   (Entidade, componente ou instância de script). Todos os call
     *   sites do EditorPrincipal passam o OBJETO — só com a forma por
     *   id, find(e.id === objeto) nunca casava e o undo/redo de
     *   propriedades era morto (consumindo o passo da pilha).
     */
    constructor(alvo, propName, oldValue, newValue, isComponent = false, componentType = null) {
        this.name = `Alterar ${propName}`;
        this.propName = propName;
        this.oldValue = oldValue;
        this.newValue = newValue;
        this.isComponent = isComponent;
        this.componentType = componentType;
        this._alvoDireto = null;
        if (typeof alvo === 'string') {
            this.entityId = alvo;
        } else if (alvo && alvo.componentes instanceof Map) {
            this.entityId = alvo.id;
            this._alvoDireto = alvo;
        } else if (alvo && typeof alvo === 'object') {
            this.entityId = (alvo.entidade && alvo.entidade.id) || null;
            this._alvoDireto = alvo;
        }
    }

    _resolver(editor) {
        if (this._alvoDireto) return this._alvoDireto;
        const ent = editor.entidades.find(e => e.id === this.entityId);
        if (!ent) return null;
        return this.isComponent ? ent.obterComponente(this.componentType) : ent;
    }

    _aplicar(editor, valor) {
        const target = this._resolver(editor);
        if (!target) return;
        target[this.propName] = valor;
        const sel = editor.entidadeSelecionada;
        if (sel && (target === sel || target.entidade === sel ||
            (target.tipo && sel.obterComponente && sel.obterComponente(target.tipo) === target))) {
            editor.atualizarPainelPropriedades();
        }
    }

    undo(editor) {
        this._aplicar(editor, this.oldValue);
    }

    execute(editor) {
        this._aplicar(editor, this.newValue);
    }
}
