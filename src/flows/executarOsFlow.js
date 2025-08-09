// src/flows/executarOsFlow.js
const { STEPS, VALID_OS_STATUSES } = require('../utils/constants');
const { callGemini } = require('../config/gemini');
const { getCurrentDateTime, formatDateTimeForDisplay } = require('../utils/dateTime');
const chatService = require('../services/chatService');
const osService = require('../services/osService');
const usuarioService = require('../services/usuarioService');

/**
 * Lida com o fluxo de "Executar O.S.".
 * @param {Message} msg O objeto da mensagem do WhatsApp.
 * @param {object} state O estado atual da conversa do usuário.
 * @param {object} whatsappClient A instância do cliente WhatsApp.
 * @returns {object} O novo estado da conversa.
 */
async function handleExecutarOsFlow(msg, state, whatsappClient) {
    console.log('⚙️ [EXECUTAR_OS] Iniciando fluxo de execução de O.S...');
    console.log(`⚙️ [EXECUTAR_OS] Step atual: ${state.step}`);
    
    const texto = msg.body.trim();
    const lowerText = texto.toLowerCase();
    console.log(`⚙️ [EXECUTAR_OS] Texto recebido: "${texto}"`);

    // PONTO DE ENTRADA: Validação de permissão e pergunta inicial
    if (state.step === STEPS.EXECUTAR_OS_ASK_OS_ID) {
        console.log('🔐 [EXECUTAR_OS] Verificando permissões do usuário...');
        const usuarioManutencao = await usuarioService.getUsuarioByPhoneNumberAndPermission(msg.from, 1);

        if (!usuarioManutencao) {
            console.log('❌ [EXECUTAR_OS] Usuário sem permissão para executar O.S.');
            await chatService.sendReply(msg, 'Acesso negado. Apenas membros da equipe de manutenção podem executar Ordens de Serviço. Seu número não está cadastrado ou não possui a permissão necessária.');
            state.step = STEPS.COMPLETE;
            console.log('⚙️ [EXECUTAR_OS] Fluxo finalizado - sem permissão');
            return state;
        }

        console.log(`✅ [EXECUTAR_OS] Usuário autorizado: ${usuarioManutencao.nome} (ID: ${usuarioManutencao.idUsuarios})`);
        state.data.usuarioId = usuarioManutencao.idUsuarios;
        state.data.profissionalResponsavel = usuarioManutencao.nome;
        console.log('⚙️ [EXECUTAR_OS] Dados do usuário configurados no state');

        let statusListMessage = `Olá, *${state.data.profissionalResponsavel}*! 👋\nVocê já sabe qual o ID da O.S. que irá trabalhar? Se sim, digite o ID. Se não, digite o *número* do status desejado que listo para você as O.S.s:\n\n`;
        VALID_OS_STATUSES.forEach((status, index) => {
            statusListMessage += `${index + 1}. ${status}\n`;
        });
        statusListMessage += '\nDigite o ID da O.S. ou o número do status.';

        await chatService.sendReply(msg, statusListMessage);
        state.step = STEPS.EXECUTAR_OS_ASK_ACTION;
        console.log('⚙️ [EXECUTAR_OS] Estado alterado para EXECUTAR_OS_ASK_ACTION');
        return state;
    }

    switch (state.step) {
        case STEPS.EXECUTAR_OS_ASK_ACTION: {
            const inputNumber = parseInt(texto, 10);

            // Prioridade 1: Tentar como número de status (se for um número válido dentro do range)
            if (!isNaN(inputNumber) && inputNumber > 0 && inputNumber <= VALID_OS_STATUSES.length) {
                const requestedStatus = VALID_OS_STATUSES[inputNumber - 1];
                await chatService.sendReply(msg, `Certo, buscando O.S.s com status: *${requestedStatus}*...`);
                const osList = await osService.getOsByStatus(requestedStatus);
                if (osList.length === 0) {
                    await chatService.sendReply(msg, `Nenhuma O.S. encontrada com status *${requestedStatus}*.`);
                    state.step = STEPS.COMPLETE;
                } else {
                    let listMessage = `O.S.s com status *${requestedStatus}*:\n\n`;
                    osList.forEach(os => {
                        listMessage += `*ID:* ${os.idOs}\n*Equipamento:* ${os.descricaoProduto}\n*Defeito:* ${os.defeito}\n*Status:* ${os.status}\n\n`;
                    });
                    listMessage += 'Por favor, digite o ID da O.S. que deseja trabalhar ou "cancelar" para voltar ao menu.';
                    await chatService.sendReply(msg, listMessage);
                    state.step = STEPS.EXECUTAR_OS_LIST_BY_STATUS;
                }
            } else if (!isNaN(inputNumber)) {
                // Prioridade 2: Se não é um número de status válido, mas É um número, tentar como OS ID
                const osId = inputNumber;
                const osExistente = await osService.getOsById(osId);
                if (!osExistente) {
                    await chatService.sendReply(msg, `O.S. com ID ${osId} não encontrada. Por favor, verifique o ID ou digite o número do status.`);
                    let statusListMessage = `Opção inválida. Por favor, digite um ID de O.S. ou o *número* do status desejado:\n\n`;
                    VALID_OS_STATUSES.forEach((status, index) => {
                        statusListMessage += `${index + 1}. ${status}\n`;
                    });
                    await chatService.sendReply(msg, statusListMessage);
                } else {
                    state.data.osId = osId;
                    state.data.osExistente = osExistente;
                    await chatService.sendReply(msg, `OK, você está executando a O.S. ${osId} (Equipamento: ${osExistente.descricaoProduto}, Status: ${osExistente.status}).\n\nQual foi o serviço REALIZADO? Descreva detalhadamente o laudo técnico.`);
                    state.step = STEPS.EXECUTAR_OS_ASK_LAUDO;
                }
            } else {
                // Não é um número (nem ID, nem status)
                let statusListMessage = `Opção inválida. Por favor, digite um ID de O.S. ou o *número* do status desejado:\n\n`;
                VALID_OS_STATUSES.forEach((status, index) => {
                    statusListMessage += `${index + 1}. ${status}\n`;
                });
                await chatService.sendReply(msg, statusListMessage);
            }
            break;
        }

        case STEPS.EXECUTAR_OS_LIST_BY_STATUS: {
            const osId = parseInt(texto, 10);
            if (isNaN(osId)) {
                await chatService.sendReply(msg, 'Por favor, digite um ID de O.S. válido da lista ou "cancelar".');
                break;
            }
            const osExistente = await osService.getOsById(osId);
            if (!osExistente) {
                await chatService.sendReply(msg, `O.S. com ID ${osId} não encontrada. Por favor, digite um ID válido da lista ou "cancelar".`);
                break;
            }
            state.data.osId = osId;
            state.data.osExistente = osExistente;
            await chatService.sendReply(msg, `OK, você está executando a O.S. ${osId} (Equipamento: ${osExistente.descricaoProduto}, Status: ${osExistente.status}).\n\nQual foi o serviço REALIZADO? Descreva detalhadamente o laudo técnico.`);
            state.step = STEPS.EXECUTAR_OS_ASK_LAUDO;
            break;
        }

        case STEPS.EXECUTAR_OS_ASK_LAUDO: {
            state.data.laudoTecnico = await callGemini(`Corrija e profissionalize o seguinte laudo técnico. Retorne APENAS o texto corrigido e profissional. Texto: "${texto}"`, texto);
            await chatService.sendReply(msg, 'Houve uso de material? Se sim, descreva o material utilizado (ex: "lampada", "disjuntor"). Se não, digite "Não".');
            state.step = STEPS.EXECUTAR_OS_ASK_MATERIAL_USED;
            break;
        }

        case STEPS.EXECUTAR_OS_ASK_MATERIAL_USED: {
            const materialUsed = texto.trim();
            state.data.material = (materialUsed.toLowerCase() === 'não' || materialUsed.toLowerCase() === 'nao') ? 'Nenhum material usado' : await callGemini(`Corrija e profissionalize o texto do material utilizado. Retorne APENAS o texto corrigido e profissional. Texto: "${materialUsed}"`, materialUsed);

            if (state.data.material === 'Nenhum material usado') {
                state.data.origemMaterial = 'Nenhum material usado ou comprado';
                let statusListMessage = `Entendido, nenhum material utilizado. Qual o novo *status* da O.S.? Digite o *número* correspondente:\n\n`;
                VALID_OS_STATUSES.forEach((status, index) => {
                    statusListMessage += `${index + 1}. ${status}\n`;
                });
                await chatService.sendReply(msg, statusListMessage);
                state.step = STEPS.EXECUTAR_OS_ASK_STATUS;
            } else {
                await chatService.sendReply(msg, 'O material utilizado veio do "Estoque" ou foi "Comprado" especialmente para essa manutenção?');
                state.step = STEPS.EXECUTAR_OS_ASK_MATERIAL_ORIGIN;
            }
            break;
        }

        case STEPS.EXECUTAR_OS_ASK_MATERIAL_ORIGIN: {
            const materialOriginRaw = texto.toLowerCase();
            let origemMaterialClassificada = 'Nenhum material usado ou comprado';

            if (['comprado', 'estoque'].includes(materialOriginRaw)) {
                origemMaterialClassificada = materialOriginRaw.charAt(0).toUpperCase() + materialOriginRaw.slice(1);
            } else {
                await chatService.sendReply(msg, 'Hmm, não entendi a origem do material. Poderia me dizer novamente se foi "Comprado" ou "Estoque"?');
                break;
            }
            state.data.origemMaterial = origemMaterialClassificada;
            let statusListMessage = `Qual o novo *status* da O.S.? Digite o *número* correspondente:\n\n`;
            VALID_OS_STATUSES.forEach((status, index) => {
                statusListMessage += `${index + 1}. ${status}\n`;
            });
            await chatService.sendReply(msg, statusListMessage);
            state.step = STEPS.EXECUTAR_OS_ASK_STATUS;
            break;
        }

        case STEPS.EXECUTAR_OS_ASK_STATUS: {
            const statusNumber = parseInt(texto, 10);
            if (!isNaN(statusNumber) && statusNumber > 0 && statusNumber <= VALID_OS_STATUSES.length) {
                state.data.status = VALID_OS_STATUSES[statusNumber - 1];
                await chatService.sendReply(msg, 'Perfeito! Vamos Registrar a Manutenção? (Sim/Não).');
                state.step = STEPS.EXECUTAR_OS_SUMMARY_CONFIRM;
            } else {
                let statusListMessage = `Opção de status "${texto}" inválida. Por favor, digite o *número* correspondente a um dos status válidos:\n\n`;
                VALID_OS_STATUSES.forEach((status, index) => {
                    statusListMessage += `${index + 1}. ${status}\n`;
                });
                await chatService.sendReply(msg, statusListMessage);
            }
            break;
        }

        case STEPS.EXECUTAR_OS_SUMMARY_CONFIRM: {
            const agora = getCurrentDateTime();
            const dataHoraDisplay = formatDateTimeForDisplay(agora);

            const panorama = [
                '*Confirmação da Execução de O.S.:*',
                `• *O.S. ID:* ${state.data.osId}`,
                `• *Equipamento:* ${state.data.osExistente.descricaoProduto}`,
                `• *Status Atual:* ${state.data.osExistente.status}`,
                `• *Novo Status:* ${state.data.status}`,
                `• *Executado por:* ${state.data.profissionalResponsavel}`,
                '• *Laudo Técnico:*\n```',
                state.data.laudoTecnico,
                '```',
                `• *Material Utilizado:* ${state.data.material}`,
                `• *Origem do Material:* ${state.data.origemMaterial}`,
                '',
                'Posso registrar esta execução na O.S. e atualizar a planilha? (Sim/Não)'
            ];
            await chatService.sendSummary(msg, panorama);

            if (['sim', 's', 'ok', 'claro'].includes(lowerText)) {
                await chatService.sendReply(msg, 'Certo! Atualizando a O.S. e a planilha agora...');
                try {
                    await osService.updateOsAndRegisterExecution(state.data, whatsappClient);
                    await chatService.sendReply(msg, `✅ O.S. *#${state.data.osId}* atualizada com sucesso no sistema e na planilha! 😉`);
                    state.step = STEPS.COMPLETE;
                } catch (error) {
                    await chatService.sendReply(msg, '❌ Vish! Deu um problema para atualizar a O.S. e registrar a execução. Avisa o chefe que vou tentar resolver! 😅');
                    console.error('Erro no fluxo Executar O.S. ao registrar:', error);
                    state.step = STEPS.COMPLETE;
                }
            } else if (['não', 'nao', 'n'].includes(lowerText)) {
                await chatService.sendReply(msg, 'Atualização da O.S. cancelada. Se precisar, digite "Olá" para um novo papo. 👋');
                state.step = STEPS.COMPLETE;
            } else {
                await chatService.sendReply(msg, 'Hmm, não entendi. Por favor, responda "Sim" para registrar ou "Não" para cancelar.');
            }
            break;
        }
    }
    return state;
}

module.exports = {
    handleExecutarOsFlow
};