// src/flows/servicoSemOsFlow.js
const { STEPS } = require('../utils/constants');
const { callGemini } = require('../config/gemini');
const { getCurrentDateTime, formatDateTimeForDisplay } = require('../utils/dateTime');
const chatService = require('../services/chatService');
const osService = require('../services/osService');
const clienteService = require('../services/clienteService');
const usuarioService = require('../services/usuarioService');

/**
 * Lida com o fluxo de "Serviço Sem O.S.".
 * @param {Message} msg O objeto da mensagem do WhatsApp.
 * @param {object} state O estado atual da conversa do usuário.
 * @param {object} whatsappClient A instância do cliente WhatsApp.
 * @returns {object} O novo estado da conversa.
 */
async function handleServicoSemOsFlow(msg, state, whatsappClient) {
    console.log('🔧 [SERVICO_SEM_OS] Iniciando fluxo de serviço sem O.S...');
    console.log(`🔧 [SERVICO_SEM_OS] Step atual: ${state.step}`);
    
    const texto = msg.body.trim();
    const lowerText = texto.toLowerCase();
    console.log(`🔧 [SERVICO_SEM_OS] Texto recebido: "${texto}"`);

    // PONTO DE ENTRADA: Validação de permissão do manutencionista
    if (state.step === STEPS.SERVICO_SEM_OS_ASK_CLIENTE_ID) {
        console.log('🔐 [SERVICO_SEM_OS] Verificando permissões do usuário...');
        const usuarioManutencao = await usuarioService.getUsuarioByPhoneNumberAndPermission(msg.from, 1);

        if (!usuarioManutencao) {
            console.log('❌ [SERVICO_SEM_OS] Usuário sem permissão para registrar serviços avulsos');
            await chatService.sendReply(msg, 'Acesso negado. Apenas membros da equipe de manutenção podem registrar serviços avulsos. Seu número não está cadastrado ou não possui a permissão necessária.');
            state.step = STEPS.COMPLETE;
            console.log('🔧 [SERVICO_SEM_OS] Fluxo finalizado - sem permissão');
            return state;
        }

        console.log(`✅ [SERVICO_SEM_OS] Usuário autorizado: ${usuarioManutencao.nome} (ID: ${usuarioManutencao.idUsuarios})`);
        state.data.usuarioId = usuarioManutencao.idUsuarios;
        state.data.profissionalResponsavel = usuarioManutencao.nome;
        console.log('🔧 [SERVICO_SEM_OS] Dados do usuário configurados no state');

        // Lógica ATUALIZADA: Sempre listar os clientes para seleção
        console.log('📋 [SERVICO_SEM_OS] → Buscando lista de clientes...');
        const clientsResult = await clienteService.listClientes({ limit: 100 });
        const allClients = clientsResult.data.map(client => ({
            idClientes: client.id,
            nomeCliente: client.nome
        }));
        console.log(`📋 [SERVICO_SEM_OS] ← ${allClients.length} clientes encontrados`);
        
        state.data.clientListForSelection = allClients; // Armazena a lista no estado
        console.log('🔧 [SERVICO_SEM_OS] Lista de clientes salva no state');

        let clientListMessage = `Olá, *${state.data.profissionalResponsavel}*! 👋\nPara quem foi este serviço? Por favor, digite o *número* do cliente/setor na lista abaixo:\n\n`;
        allClients.forEach((client, index) => {
            clientListMessage += `${index + 1}. ${client.nomeCliente}\n`;
        });
        await chatService.sendReply(msg, clientListMessage);
        state.step = STEPS.SERVICO_SEM_OS_SELECT_CLIENT_FROM_LIST; // Avança para a seleção do cliente
        console.log('🔧 [SERVICO_SEM_OS] Estado alterado para SERVICO_SEM_OS_SELECT_CLIENT_FROM_LIST');
        return state;
    }
    // FIM PONTO DE ENTRADA

    switch (state.step) {
        case STEPS.SERVICO_SEM_OS_SELECT_CLIENT_FROM_LIST: {
            const clientNumber = parseInt(texto, 10);
            if (isNaN(clientNumber) || clientNumber <= 0 || clientNumber > state.data.clientListForSelection.length) {
                let clientListMessage = `Opção inválida. Por favor, digite o *número* correspondente a um cliente/setor na lista:\n\n`;
                state.data.clientListForSelection.forEach((client, index) => {
                    clientListMessage += `${index + 1}. ${client.nomeCliente}\n`;
                });
                await chatService.sendReply(msg, clientListMessage);
                break;
            }

            const selectedClient = state.data.clientListForSelection[clientNumber - 1];
            state.data.clienteId = selectedClient.idClientes;
            state.data.nomeCliente = selectedClient.nomeCliente;

            await chatService.sendReply(msg, `OK, serviço avulso para *${state.data.nomeCliente}*. Qual foi o serviço realizado? Descreva detalhadamente.`);
            state.step = STEPS.SERVICO_SEM_OS_ASK_SERVICO;
            delete state.data.clientListForSelection; // Limpa a lista temporária do estado
            break;
        }

        case STEPS.SERVICO_SEM_OS_ASK_SERVICO: {
            state.data.serviceDescription = await callGemini(`Corrija e profissionalize a seguinte descrição de serviço avulso. Retorne APENAS o texto corrigido e profissional. Texto: "${texto}"`, texto);
            await chatService.sendReply(msg, 'Houve uso de material? Se sim, descreva o material utilizado (ex: "lampada", "disjuntor"). Se não, digite "Não".');
            state.step = STEPS.SERVICO_SEM_OS_ASK_MATERIAL;
            break;
        }

        case STEPS.SERVICO_SEM_OS_ASK_MATERIAL: {
            const materialUsed = texto.trim();
            state.data.material = (materialUsed.toLowerCase() === 'não' || materialUsed.toLowerCase() === 'nao') ? 'Nenhum material usado' : await callGemini(`Corrija e profissionalize o texto do material utilizado. Retorne APENAS o texto corrigido e profissional. Texto: "${materialUsed}"`, materialUsed);

            if (state.data.material === 'Nenhum material usado') {
                state.data.origemMaterial = 'Nenhum material usado ou comprado';
                await chatService.sendReply(msg, 'Perfeito! Vamos Registrar os dados do serviço? (Sim/Não)');
                state.step = STEPS.SERVICO_SEM_OS_SUMMARY_CONFIRM;
            } else {
                await chatService.sendReply(msg, 'O material utilizado veio do "Estoque" ou foi "Comprado" especialmente para este serviço?');
                state.step = STEPS.SERVICO_SEM_OS_ASK_RESPONSIBLE;
            }
            break;
        }

        case STEPS.SERVICO_SEM_OS_ASK_RESPONSIBLE: {
            const materialOriginRaw = texto.toLowerCase();
            let origemMaterialClassificada = 'Nenhum material usado ou comprado';

            if (['comprado', 'estoque'].includes(materialOriginRaw)) {
                origemMaterialClassificada = materialOriginRaw.charAt(0).toUpperCase() + materialOriginRaw.slice(1);
            } else {
                await chatService.sendReply(msg, 'Hmm, não entendi a origem do material. Poderia me dizer novamente se foi "Comprado" ou "Estoque"?');
                break;
            }
            state.data.origemMaterial = origemMaterialClassificada;
            await chatService.sendReply(msg, 'Perfeito! Vamos Registrar os dados do serviço? (Sim/Não)');
            state.step = STEPS.SERVICO_SEM_OS_SUMMARY_CONFIRM;
            break;
        }

        case STEPS.SERVICO_SEM_OS_SUMMARY_CONFIRM: {
            const agora = getCurrentDateTime();
            const dataHoraDisplay = formatDateTimeForDisplay(agora);

            const panorama = [
                '*Serviço Realizado sem O.S.*',
                `• *Data e Hora:* ${dataHoraDisplay}`,
                `• *Cliente/Solicitante:* ${state.data.nomeCliente} (ID: ${state.data.clienteId})`,
                `• *Realizado por:* ${state.data.profissionalResponsavel}`,
                '• *Descrição do Serviço:*\n```',
                state.data.serviceDescription,
                '```',
                `• *Material Utilizado:* ${state.data.material}`,
                `• *Origem do Material:* ${state.data.origemMaterial}`,
                '',
                'Posso registrar este serviço? (Sim/Não)'
            ];
            await chatService.sendSummary(msg, panorama);

            if (['sim', 's', 'ok', 'claro'].includes(lowerText)) {
                await chatService.sendReply(msg, 'Certo! Registrando o serviço avulso agora...');
                try {
                    const newOsId = await osService.createServiceWithoutOs(state.data, whatsappClient);
                    await chatService.sendReply(msg, `✅ Serviço Avulso (O.S. *#${newOsId}*) registrado com sucesso no sistema e na planilha! 😉`);
                    state.step = STEPS.COMPLETE;
                } catch (error) {
                    await chatService.sendReply(msg, '❌ Vish! Deu um problema para registrar o serviço avulso. Avisa o chefe que vou tentar resolver! 😅');
                    console.error('Erro no fluxo Serviço Sem O.S. ao registrar:', error);
                    state.step = STEPS.COMPLETE;
                }
            } else if (['não', 'nao', 'n'].includes(lowerText)) {
                await chatService.sendReply(msg, 'Registro do serviço avulso cancelado. Se precisar, digite "Olá" para um novo papo. 👋');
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
    handleServicoSemOsFlow
};