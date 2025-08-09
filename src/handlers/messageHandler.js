// src/handlers/messageHandler.js
const { STEPS } = require('../utils/constants');
const menuFlow = require('../flows/menuFlow');
const abrirOsFlow = require('../flows/abrirOsFlow');
const executarOsFlow = require('../flows/executarOsFlow');
const servicoSemOsFlow = require('../flows/servicoSemOsFlow');
const chatService = require('../services/chatService');
const { logger } = require('../utils/logger');

// Armazena o estado da conversa para cada usuário
const userStates = new Map();

/**
 * Lida com todas as mensagens recebidas do WhatsApp, roteando para o fluxo correto.
 * @param {Message} msg O objeto da mensagem do WhatsApp.
 * @param {Client} whatsappClient A instância do cliente WhatsApp.
 */
async function handleMessage(msg, whatsappClient) {
    const startTime = Date.now();
    console.log('🔄 [MESSAGE_HANDLER] ========== NOVA MENSAGEM ==========');
    console.log(`🔄 [MESSAGE_HANDLER] Timestamp: ${new Date().toISOString()}`);
    console.log(`🔄 [MESSAGE_HANDLER] Iniciando processamento de mensagem...`);
    logger.info('MESSAGE_HANDLER: Starting message processing');
    
    try {
        console.log('📋 [MESSAGE_HANDLER] Verificando tipo de mensagem...');
        console.log(`📋 [MESSAGE_HANDLER] From: ${msg.from}`);
        console.log(`📋 [MESSAGE_HANDLER] FromMe: ${msg.fromMe}`);
        console.log(`📋 [MESSAGE_HANDLER] Type: ${msg.type}`);
        
        // Ignora mensagens de grupos e mensagens próprias
        if (msg.from.includes('@g.us')) {
            console.log('🚫 [MESSAGE_HANDLER] Mensagem de grupo ignorada');
            logger.debug('MESSAGE_HANDLER: Group message ignored');
            return;
        }
        
        if (msg.fromMe) {
            console.log('🚫 [MESSAGE_HANDLER] Mensagem própria ignorada');
            logger.debug('MESSAGE_HANDLER: Own message ignored');
            return;
        }

        console.log('📱 [MESSAGE_HANDLER] Obtendo informações do chat...');
        const chat = await msg.getChat();
        const chatId = chat.id._serialized;
        const texto = msg.body.trim();
        const lowerText = texto.toLowerCase();
        const chatName = chat.name || chat.id.user;

        console.log(`👤 [MESSAGE_HANDLER] Chat: ${chatName}`);
        console.log(`🆔 [MESSAGE_HANDLER] Chat ID: ${chatId}`);
        console.log(`💬 [MESSAGE_HANDLER] Mensagem: "${texto}"`);
        console.log(`📏 [MESSAGE_HANDLER] Tamanho da mensagem: ${texto.length} caracteres`);
        console.log(`🔤 [MESSAGE_HANDLER] Mensagem lowercase: "${lowerText}"`);
        logger.info(`MESSAGE_HANDLER: Chat=${chatName}, Message="${texto}"`);

        // Ignora mensagens vazias ou apenas com espaços
        if (!texto || texto.length === 0) {
            console.log('🚫 [MESSAGE_HANDLER] Mensagem vazia ignorada');
            logger.debug('MESSAGE_HANDLER: Empty message ignored');
            return;
        }

        console.log('🗂️ [MESSAGE_HANDLER] Recuperando estado do usuário...');
        let state = userStates.get(chatId) || { step: STEPS.INITIAL, data: {} };
        
        console.log(`📊 [MESSAGE_HANDLER] Estado atual: ${state.step}`);
        console.log(`📦 [MESSAGE_HANDLER] Dados do estado:`, JSON.stringify(state.data, null, 2));
        logger.info(`MESSAGE_HANDLER: User=${chatName}, Message="${texto}", CurrentStep=${state.step}`);

        // Comandos de controle globais
        console.log('🔍 [MESSAGE_HANDLER] Verificando comandos de controle...');
        if (lowerText === 'cancelar') {
            console.log('❌ [MESSAGE_HANDLER] Comando CANCELAR detectado');
            await chatService.sendReply(msg, '❌ Operação cancelada. Digite "Olá" para recomeçar.');
            userStates.delete(chatId);
            logger.info(`MESSAGE_HANDLER: User ${chatName} cancelled operation`);
            return;
        }

        if (lowerText === 'menu' && state.step !== STEPS.INITIAL) {
            console.log('🏠 [MESSAGE_HANDLER] Comando MENU detectado');
            await chatService.sendReply(msg, 'Voltando ao menu principal.');
            state = { step: STEPS.INITIAL, data: {} };
            logger.info(`MESSAGE_HANDLER: User ${chatName} returned to main menu`);
        }

        // Lógica de roteamento para os fluxos
        console.log('🚦 [MESSAGE_HANDLER] Iniciando roteamento de fluxos...');
        console.log(`🎯 [MESSAGE_HANDLER] Roteando para step: ${state.step}`);
        
        try {
            if ([STEPS.INITIAL, STEPS.MENU].includes(state.step)) {
                console.log('📋 [MESSAGE_HANDLER] → Roteando para MENU FLOW');
                logger.info(`MESSAGE_HANDLER: Routing to menuFlow for step ${state.step}`);
                state = await menuFlow.handleMenuFlow(msg, state, whatsappClient);
                console.log('✅ [MESSAGE_HANDLER] ← Menu Flow concluído');
            } else if (state.step.startsWith('abrir_os')) {
                console.log('🆕 [MESSAGE_HANDLER] → Roteando para ABRIR OS FLOW');
                logger.info(`MESSAGE_HANDLER: Routing to abrirOsFlow for step ${state.step}`);
                state = await abrirOsFlow.handleAbrirOsFlow(msg, state, whatsappClient);
                console.log('✅ [MESSAGE_HANDLER] ← Abrir OS Flow concluído');
            } else if (state.step.startsWith('executar_os')) {
                console.log('⚙️ [MESSAGE_HANDLER] → Roteando para EXECUTAR OS FLOW');
                logger.info(`MESSAGE_HANDLER: Routing to executarOsFlow for step ${state.step}`);
                state = await executarOsFlow.handleExecutarOsFlow(msg, state, whatsappClient);
                console.log('✅ [MESSAGE_HANDLER] ← Executar OS Flow concluído');
            } else if (state.step.startsWith('servico_sem_os')) {
                console.log('🔧 [MESSAGE_HANDLER] → Roteando para SERVICO SEM OS FLOW');
                logger.info(`MESSAGE_HANDLER: Routing to servicoSemOsFlow for step ${state.step}`);
                state = await servicoSemOsFlow.handleServicoSemOsFlow(msg, state, whatsappClient);
                console.log('✅ [MESSAGE_HANDLER] ← Serviço Sem OS Flow concluído');
            } else if (state.step === STEPS.COMPLETE) {
                console.log('🏁 [MESSAGE_HANDLER] Conversa COMPLETA - removendo estado');
                userStates.delete(chatId);
                logger.info(`MESSAGE_HANDLER: Conversation completed for user ${chatName}`);
                return;
            } else {
                console.log(`❓ [MESSAGE_HANDLER] Step DESCONHECIDO: "${state.step}" - resetando conversa`);
                logger.warn(`MESSAGE_HANDLER: Unknown step "${state.step}" for user ${chatName}, resetting conversation`);
                await chatService.sendReply(msg, 'Ops! A conversa foi resetada. Digite "Olá" para começar um novo registro.');
                userStates.delete(chatId);
                return;
            }
            
            console.log(`📊 [MESSAGE_HANDLER] Novo estado após roteamento: ${state.step}`);
            logger.info(`MESSAGE_HANDLER: New state after routing: ${state.step}`);
            
        } catch (flowError) {
            console.log(`💥 [MESSAGE_HANDLER] ERRO no fluxo: ${flowError.message}`);
            logger.error(`MESSAGE_HANDLER: Flow error for user ${chatName} at step ${state.step}:`, flowError.message);
            console.error('Stack trace:', flowError.stack);
            
            try {
                await chatService.sendReply(msg, '❌ Ocorreu um erro inesperado. Por favor, tente novamente ou digite "Olá" para recomeçar.');
            } catch (replyError) {
                console.log(`💥 [MESSAGE_HANDLER] ERRO ao enviar resposta de erro de fluxo: ${replyError.message}`);
                logger.error('MESSAGE_HANDLER: Failed to send flow error reply:', replyError.message);
            }
            
            userStates.delete(chatId);
            return;
        }

        // Salva o estado atualizado
        console.log('💾 [MESSAGE_HANDLER] Salvando estado atualizado...');
        if (state && state.step !== STEPS.COMPLETE) {
            userStates.set(chatId, state);
            console.log(`✅ [MESSAGE_HANDLER] Estado salvo: ${state.step}`);
            logger.debug(`MESSAGE_HANDLER: State updated for user ${chatName}: step=${state.step}`);
        } else {
            console.log('🏁 [MESSAGE_HANDLER] Estado não salvo (conversa completa ou estado inválido)');
        }
        
        const processingTime = Date.now() - startTime;
        console.log('🎉 [MESSAGE_HANDLER] Processamento de mensagem CONCLUÍDO com sucesso!');
        console.log(`⏱️ [MESSAGE_HANDLER] Tempo de processamento: ${processingTime}ms`);
        console.log('🔄 [MESSAGE_HANDLER] ========== FIM PROCESSAMENTO ==========');
        logger.info('MESSAGE_HANDLER: Message processing completed successfully', { processingTime });

    } catch (error) {
        const processingTime = Date.now() - startTime;
        console.log(`💥 [MESSAGE_HANDLER] ERRO CRÍTICO: ${error.message}`);
        console.log(`⏱️ [MESSAGE_HANDLER] Tempo até erro: ${processingTime}ms`);
        console.log('🔄 [MESSAGE_HANDLER] ========== FIM COM ERRO ==========');
        logger.error('MESSAGE_HANDLER: Critical error in message handler:', error.message);
        console.error('Stack trace completo:', error.stack);
        
        try {
            await chatService.sendReply(msg, '❌ Ocorreu um erro crítico. Por favor, tente novamente mais tarde.');
        } catch (replyError) {
            console.log(`💥 [MESSAGE_HANDLER] ERRO ao enviar resposta de erro: ${replyError.message}`);
            logger.error('MESSAGE_HANDLER: Failed to send error reply:', replyError.message);
        }
    }
}

/**
 * Obtém estatísticas dos usuários ativos
 */
function getUserStats() {
    const stats = {
        totalUsers: userStates.size,
        usersByStep: {},
    };

    for (const [chatId, state] of userStates.entries()) {
        const step = state.step;
        stats.usersByStep[step] = (stats.usersByStep[step] || 0) + 1;
    }

    return stats;
}

/**
 * Limpa estados antigos (usuários inativos por mais de 1 hora)
 */
function cleanupOldStates() {
    const oneHourAgo = Date.now() - (60 * 60 * 1000);
    let cleanedCount = 0;

    for (const [chatId, state] of userStates.entries()) {
        if (state.lastActivity && state.lastActivity < oneHourAgo) {
            userStates.delete(chatId);
            cleanedCount++;
        }
    }

    if (cleanedCount > 0) {
        logger.info(`Cleaned up ${cleanedCount} inactive user states`);
    }

    return cleanedCount;
}

// Executa limpeza de estados antigos a cada 30 minutos
setInterval(cleanupOldStates, 30 * 60 * 1000);

module.exports = {
    handleMessage,
    getUserStats,
    cleanupOldStates
};