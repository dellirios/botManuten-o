// src/flows/abrirOsFlow.js
const { STEPS } = require('../utils/constants');
const { callGemini } = require('../config/gemini');
const { getCurrentDateTime, formatDateTimeForDisplay } = require('../utils/dateTime');
const chatService = require('../services/chatService');
const osService = require('./../services/osService');
const clienteService = require('./../services/clienteService');
const usuarioService = require('./../services/usuarioService');

/**
 * Lida com o fluxo de "Abrir O.S.".
 * @param {Message} msg O objeto da mensagem do WhatsApp.
 * @param {object} state O estado atual da conversa do usuário.
 * @param {object} whatsappClient A instância do cliente WhatsApp.
 * @returns {object} O novo estado da conversa.
 */
async function handleAbrirOsFlow(msg, state, whatsappClient) {
    console.log('🆕 [ABRIR_OS] Iniciando fluxo de abertura de O.S...');
    console.log(`🆕 [ABRIR_OS] Step atual: ${state.step}`);
    
    const texto = msg.body.trim();
    const lowerText = texto.toLowerCase();
    console.log(`🆕 [ABRIR_OS] Texto recebido: "${texto}"`);

    // Este step (ABRIR_OS_ASK_CLIENTE_ID) agora é o ponto de entrada para identificação automática
    if (state.step === STEPS.ABRIR_OS_ASK_CLIENTE_ID) {
        console.log('🔍 [ABRIR_OS] Verificando cliente por telefone...');
        const cliente = await clienteService.getClienteByTelefone(msg.from);
        
        if (!cliente) {
            console.log('❌ [ABRIR_OS] Cliente não encontrado no sistema');
            await chatService.sendReply(msg, 'Seu número de WhatsApp não está cadastrado como cliente/funcionário em nosso sistema. Por favor, entre em contato com o administrador para solicitar o cadastro antes de abrir uma O.S.');
            state.step = STEPS.COMPLETE;
            console.log('🆕 [ABRIR_OS] Fluxo finalizado - cliente não cadastrado');
            return state;
        }

        console.log(`✅ [ABRIR_OS] Cliente encontrado: ${cliente.nomeCliente} (ID: ${cliente.idClientes})`);
        state.data.clienteId = cliente.idClientes;
        state.data.nomeCliente = cliente.nomeCliente;

        // Lógica CORRIGIDA: usuarios_id fixo em 1
        state.data.usuarioId = 1; // O ID do usuário responsável pela OS é sempre 1
        state.data.profissionalResponsavel = cliente.nomeCliente; // Nome para o panorama do bot
        console.log('🆕 [ABRIR_OS] Dados do cliente configurados no state');

        await chatService.sendReply(msg, `Olá, *${state.data.nomeCliente}*! 👋\nVamos abrir uma nova O.S. Local receberá a manutenção?`);
        state.step = STEPS.ABRIR_OS_ASK_EQUIPAMENTO;
        console.log('🆕 [ABRIR_OS] Estado alterado para ABRIR_OS_ASK_EQUIPAMENTO');
        return state;
    }

    console.log('🆕 [ABRIR_OS] Processando switch case...');
    switch (state.step) {
        case STEPS.ABRIR_OS_ASK_EQUIPAMENTO: {
            console.log('🏢 [ABRIR_OS] Processando step ABRIR_OS_ASK_EQUIPAMENTO');
            console.log('🤖 [ABRIR_OS] → Chamando Gemini para correção do texto...');
            const equipamento = await callGemini(`Corrija quaisquer erros de digitação e gramática e retorne APENAS o texto corrigido. Texto: "${texto}"`, texto);
            console.log(`🤖 [ABRIR_OS] ← Gemini retornou: "${equipamento}"`);
            
            state.data.equipamento = equipamento;
            console.log('🆕 [ABRIR_OS] Equipamento salvo no state');
            
            await chatService.sendReply(msg, `Entendido! Qual o defeito ou problema detectado na *${equipamento}*? Descreva o mais detalhado possível.`);
            state.step = STEPS.ABRIR_OS_ASK_DEFEITO;
            console.log('🆕 [ABRIR_OS] Estado alterado para ABRIR_OS_ASK_DEFEITO');
            break;
        }

        case STEPS.ABRIR_OS_ASK_DEFEITO: {
            console.log('🔧 [ABRIR_OS] Processando step ABRIR_OS_ASK_DEFEITO');
            console.log('🤖 [ABRIR_OS] → Chamando Gemini para correção do defeito...');
            const defeito = await callGemini(`Corrija quaisquer erros de digitação e gramática e retorne APENAS o texto corrigido. Texto: "${texto}"`, texto);
            console.log(`🤖 [ABRIR_OS] ← Gemini retornou: "${defeito}"`);
            
            state.data.defeito = defeito;
            console.log('🆕 [ABRIR_OS] Defeito salvo no state');

            const agora = getCurrentDateTime();
            const dataHoraDisplay = formatDateTimeForDisplay(agora);
            console.log(`🆕 [ABRIR_OS] Data/hora gerada: ${dataHoraDisplay}`);

            const panorama = [
                '*Confirmação da O.S:*',
                `• *Data de Abertura:* ${dataHoraDisplay}`,
                `• *Solicitante:* ${state.data.nomeCliente}`,
                `• *Local:* ${state.data.equipamento}`,
                '• *Defeito Reportado:*\n```',
                state.data.defeito,
                '```',
                `• *Aberta por:* ${state.data.nomeCliente} (via sistema automatizado)`,
                '',
                'Posso registrar esta O.S.? (Sim/Não)'
            ];
            console.log('🆕 [ABRIR_OS] Enviando panorama de confirmação...');
            await chatService.sendSummary(msg, panorama);
            state.step = STEPS.ABRIR_OS_SUMMARY_CONFIRM;
            console.log('🆕 [ABRIR_OS] Estado alterado para ABRIR_OS_SUMMARY_CONFIRM');
            break;
        }

        case STEPS.ABRIR_OS_SUMMARY_CONFIRM: {
            console.log('✅ [ABRIR_OS] Processando step ABRIR_OS_SUMMARY_CONFIRM');
            
            if (['sim', 's', 'ok', 'claro'].includes(lowerText)) {
                console.log('✅ [ABRIR_OS] Confirmação positiva recebida');
                await chatService.sendReply(msg, 'Certo! Registrando a nova O.S. agora...');
                
                try {
                    console.log('💾 [ABRIR_OS] → Chamando osService.createOs...');
                    const newOsId = await osService.createOs(state.data, whatsappClient);
                    console.log(`💾 [ABRIR_OS] ← O.S. criada com ID: ${newOsId}`);
                    
                    await chatService.sendReply(msg, `✅ Nova O.S. *#${newOsId}* aberta com sucesso no sistema e registrada na planilha! 😉`);
                    state.step = STEPS.COMPLETE;
                    console.log('🆕 [ABRIR_OS] Fluxo CONCLUÍDO com sucesso');
                } catch (error) {
                    console.error('❌ [ABRIR_OS] ERRO ao criar O.S.:', error);
                    await chatService.sendReply(msg, '❌ Vish! Deu um problema para registrar a O.S. no sistema. Avisa o chefe que vou tentar resolver! 😅');
                    state.step = STEPS.COMPLETE;
                    console.log('🆕 [ABRIR_OS] Fluxo finalizado com ERRO');
                }
            } else if (['não', 'nao', 'n'].includes(lowerText)) {
                console.log('❌ [ABRIR_OS] Confirmação negativa recebida');
                await chatService.sendReply(msg, 'Registro da O.S. cancelado. Se precisar novamente, digite "Olá" para um novo papo. 👋');
                state.step = STEPS.COMPLETE;
                console.log('🆕 [ABRIR_OS] Fluxo CANCELADO pelo usuário');
            } else {
                console.log('❓ [ABRIR_OS] Resposta não reconhecida na confirmação');
                await chatService.sendReply(msg, 'Hmm, não entendi. Por favor, responda "Sim" para registrar ou "Não" para cancelar.');
            }
            break;
        }
    }
    
    console.log(`🆕 [ABRIR_OS] Estado final: ${state.step}`);
    console.log('🆕 [ABRIR_OS] Processamento CONCLUÍDO');
    return state;
}

module.exports = {
    handleAbrirOsFlow
};