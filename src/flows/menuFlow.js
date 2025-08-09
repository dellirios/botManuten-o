// src/flows/menuFlow.js
const { STEPS } = require('../utils/constants');
const chatService = require('../services/chatService');
const abrirOsFlow = require('./abrirOsFlow');
const executarOsFlow = require('./executarOsFlow');
const servicoSemOsFlow = require('./servicoSemOsFlow');

/**
 * Lida com o estado inicial e o menu de opções.
 * @param {Message} msg O objeto da mensagem do WhatsApp.
 * @param {object} state O estado atual da conversa do usuário.
 * @param {object} whatsappClient A instância do cliente WhatsApp.
 * @returns {object} O novo estado da conversa.
 */
async function handleMenuFlow(msg, state, whatsappClient) {
    console.log('📋 [MENU_FLOW] Iniciando processamento do menu...');
    console.log(`📋 [MENU_FLOW] Step atual: ${state.step}`);
    
    const lowerText = msg.body.trim().toLowerCase();
    console.log(`📋 [MENU_FLOW] Texto recebido: "${lowerText}"`);

    if (state.step === STEPS.INITIAL) {
        console.log('🏠 [MENU_FLOW] Processando step INITIAL');
        
        if (['ola', 'olá', 'oi', 'iniciar', 'menu'].includes(lowerText)) {
            console.log('✅ [MENU_FLOW] Comando de inicialização reconhecido - enviando menu');
            await chatService.sendReply(msg,
                'Olá! Sou seu assistente de manutenção. 👋\n' +
                'Por favor, escolha uma opção para começarmos:\n\n' +
                '1. *Abrir O.S.* (Abrir uma nova Ordem de Serviço) 📝\n\n' +
                '2. *Executar O.S.* (Registrar execução em O.S. existente) ✅\n\n' +
                '3. *Serviço Sem O.S.* (Registrar serviço avulso sem O.S. prévia) 🛠️\n\n' +
                'Digite o *número* da opção desejada ou "cancelar" a qualquer momento.'
            );
            state.step = STEPS.MENU;
            console.log('📋 [MENU_FLOW] Estado alterado para MENU');
        } else {
            console.log('❌ [MENU_FLOW] Comando não reconhecido no step INITIAL');
            await chatService.sendReply(msg, 'Para iniciar, por favor digite "Olá" ou "Menu".');
        }
    } else if (state.step === STEPS.MENU) {
        console.log('📋 [MENU_FLOW] Processando step MENU');
        
        if (lowerText === '1') {
            console.log('🆕 [MENU_FLOW] Opção 1 selecionada - Abrir O.S.');
            state.step = STEPS.ABRIR_OS_ASK_CLIENTE_ID;
            console.log(`📋 [MENU_FLOW] Estado alterado para: ${state.step}`);
            console.log('📋 [MENU_FLOW] → Chamando abrirOsFlow...');
            state = await abrirOsFlow.handleAbrirOsFlow(msg, state, whatsappClient);
            console.log('📋 [MENU_FLOW] ← abrirOsFlow retornou');
        } else if (lowerText === '2') {
            console.log('⚙️ [MENU_FLOW] Opção 2 selecionada - Executar O.S.');
            state.step = STEPS.EXECUTAR_OS_ASK_OS_ID;
            console.log(`📋 [MENU_FLOW] Estado alterado para: ${state.step}`);
            console.log('📋 [MENU_FLOW] → Chamando executarOsFlow...');
            state = await executarOsFlow.handleExecutarOsFlow(msg, state, whatsappClient);
            console.log('📋 [MENU_FLOW] ← executarOsFlow retornou');
        } else if (lowerText === '3') {
            console.log('🔧 [MENU_FLOW] Opção 3 selecionada - Serviço Sem O.S.');
            state.step = STEPS.SERVICO_SEM_OS_ASK_CLIENTE_ID;
            console.log(`📋 [MENU_FLOW] Estado alterado para: ${state.step}`);
            console.log('📋 [MENU_FLOW] → Chamando servicoSemOsFlow...');
            state = await servicoSemOsFlow.handleServicoSemOsFlow(msg, state, whatsappClient);
            console.log('📋 [MENU_FLOW] ← servicoSemOsFlow retornou');
        } else {
            console.log('❌ [MENU_FLOW] Opção inválida no step MENU');
            await chatService.sendReply(msg, 'Opção inválida. Por favor, digite 1, 2 ou 3.');
        }
    }
    
    console.log(`📋 [MENU_FLOW] Estado final: ${state.step}`);
    console.log('📋 [MENU_FLOW] Processamento do menu CONCLUÍDO');
    return state;
}

module.exports = {
    handleMenuFlow
};