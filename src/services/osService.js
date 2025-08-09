/**
 * @fileoverview Serviço otimizado para gerenciamento de Ordens de Serviço
 * @description Operações CRUD para OS com integração banco/planilha, cache e validação
 * @author Danilo Guloni
 * @version 2.0.0
 */

const dbManager = require('../config/db');
const { 
  registerNewOs, 
  updateOsRecordInSheet, 
  getAllOsIdsFromSheet,
  getOsSheetNameByDate 
} = require('./sheetsService');
const { getCurrentDateTime, formatDateForDB, formatDateTimeForDisplay } = require('../utils/dateTime');
const { gerarResumo, classificarUrgencia } = require('../config/gemini');
const { sendMessage } = require('../config/whatsapp');
const { logger, logDatabaseOperation, logWhatsAppMessage, logError } = require('../utils/logger');
const { 
  ValidationError, 
  DatabaseError, 
  NotFoundError, 
  asyncHandler,
  retryWithBackoff 
} = require('../utils/errorHandler');
const { validateData, osSchema, osExecutionSchema } = require('../utils/validators');
const { caches } = require('../utils/cache');
const { v4: uuidv4 } = require('uuid');
const usuarioService = require('./usuarioService');
const clienteService = require('./clienteService');

/**
 * Configuração do serviço de OS
 */
const osServiceConfig = {
  maxRetries: parseInt(process.env.OS_MAX_RETRIES) || 3,
  cacheTimeout: parseInt(process.env.OS_CACHE_TIMEOUT) || 600000, // 10 minutos
  notificationTimeout: parseInt(process.env.NOTIFICATION_TIMEOUT) || 5000,
  priorityLevels: ['Baixa', 'Normal', 'Alta', 'Crítica'],
  statusOptions: ['Aberta', 'Em Andamento', 'Aguardando Peças', 'Finalizada', 'Cancelada'],
};

/**
 * Constantes da planilha de OS
 */
const OS_SHEET_NAME = 'Ordens_De_Servicos';
const OS_NUM_COLUMNS = 12;

/**
 * Executa uma operação de banco de dados com retentativas em caso de ECONNRESET.
 * @param {Function} operation Função assíncrona que retorna uma promessa da operação SQL.
 * @param {number} retries Número de tentativas restantes.
 * @returns {Promise<any>} O resultado da operação bem-sucedida.
 */
async function executeWithRetry(operation, retries = 3) {
  try {
    return await operation();
  } catch (error) {
    if (error.code === 'ECONNRESET' && retries > 0) {
      console.warn(`[Retry] ECONNRESET. Tentando novamente... Tentativas restantes: ${retries}`);
      await new Promise(resolve => setTimeout(resolve, 1000)); // Espera 1 segundo
      return executeWithRetry(operation, retries - 1);
    }
    throw error; // Relança outros erros ou se as tentativas acabarem
  }
}

/**
 * Classe para gerenciamento de Ordens de Serviço
 */
class OsService {
  constructor() {
    this.tableName = 'os';
  }

  /**
   * Gera um novo ID único para uma OS
   * @returns {Promise<string>}
   */
  async generateNewOsId() {
    try {
      // Gera UUID para garantir unicidade
      const uuid = uuidv4();
      const timestamp = Date.now().toString(36);
      const osId = `OS-${timestamp}-${uuid.substring(0, 8).toUpperCase()}`;

      // Verifica se já existe (muito improvável com UUID)
      const existing = await this.getOsById(osId);
      if (existing) {
        // Recursão em caso de colisão (extremamente raro)
        return await this.generateNewOsId();
      }

      logger.debug('New OS ID generated', { osId });
      return osId;

    } catch (error) {
      logError(error, { context: 'Generate OS ID' });
      throw new DatabaseError('Erro ao gerar ID da OS');
    }
  }

  /**
   * Obtém estatísticas de OS
   * @param {object} filters Filtros opcionais
   * @returns {Promise<object>}
   */
  async getOsStats(filters = {}) {
    try {
      const { clienteId, startDate, endDate } = filters;
      
      let whereClause = 'WHERE 1=1';
      const params = [];

      if (clienteId) {
        whereClause += ' AND clientes_id = ?';
        params.push(clienteId);
      }

      if (startDate) {
        whereClause += ' AND dataInicial >= ?';
        params.push(startDate);
      }

      if (endDate) {
        whereClause += ' AND dataInicial <= ?';
        params.push(endDate);
      }

      const statsQuery = `
        SELECT 
          COUNT(*) as total,
          SUM(CASE WHEN status = 'Aberto' THEN 1 ELSE 0 END) as abertas,
          SUM(CASE WHEN status = 'Em Andamento' THEN 1 ELSE 0 END) as em_andamento,
          SUM(CASE WHEN status = 'Finalizado' THEN 1 ELSE 0 END) as finalizadas,
          SUM(CASE WHEN status = 'Cancelado' THEN 1 ELSE 0 END) as canceladas,
          AVG(CASE 
            WHEN status = 'Finalizado' AND dataFinal IS NOT NULL 
            THEN TIMESTAMPDIFF(HOUR, dataInicial, dataFinal) 
            ELSE NULL 
          END) as tempo_medio_resolucao_horas
        FROM ${this.tableName} 
        ${whereClause}
      `;

      const [rows] = await dbManager.query(statsQuery, params);
      const stats = rows[0];

      return {
        total: parseInt(stats.total),
        status: {
          abertas: parseInt(stats.abertas),
          em_andamento: parseInt(stats.em_andamento),
          finalizadas: parseInt(stats.finalizadas),
          canceladas: parseInt(stats.canceladas),
        },
        performance: {
          tempo_medio_resolucao_horas: parseFloat(stats.tempo_medio_resolucao_horas) || 0,
        },
      };

    } catch (error) {
      logError(error, { context: 'Get OS stats', filters });
      throw new DatabaseError('Erro ao obter estatísticas de OS');
    }
  }

  /**
   * Invalida cache relacionado a OS
   * @param {number} clienteId ID do cliente
   * @param {string} osId ID da OS (opcional)
   */
  async invalidateOsCache(clienteId, osId = null) {
    const patterns = [
      `os_client:${clienteId}`,
      'os_stats',
    ];
    
    if (osId) {
      patterns.push(`os:${osId}`);
    }
    
    for (const pattern of patterns) {
      await caches.orders.delete(pattern);
    }
  }
}

// Instância singleton do serviço
const osService = new OsService();

// --- Funções declaradas ANTES da exportação ---

/**
 * Cria uma nova Ordem de Serviço no banco de dados e registra na planilha.
 * @param {object} osData Dados da O.S. (equipamento, defeito, clienteId, nomeCliente, usuarioId)
 * @param {object} whatsappClient A instância do cliente WhatsApp para enviar mensagens.
 * @returns {Promise<number>} O ID da O.S. recém-criada.
 */
async function createOs(osData, whatsappClient) {
  console.log('💾 [OS_SERVICE] Iniciando criação de nova O.S...');
  console.log(`💾 [OS_SERVICE] Dados recebidos:`, {
    equipamento: osData.equipamento,
    defeito: osData.defeito?.substring(0, 50) + '...',
    clienteId: osData.clienteId,
    nomeCliente: osData.nomeCliente,
    usuarioId: osData.usuarioId
  });
  
  // Modo de desenvolvimento - retorna dados fictícios
  if (process.env.SKIP_DATABASE === 'true') {
    console.log('💾 [OS_SERVICE] Modo desenvolvimento - criando OS fictícia...');
    const fakeOsId = `OS-DEV-${Date.now()}`;
    return { id: fakeOsId, ...osData };
  }
  const agora = getCurrentDateTime();
  const dataInicialDB = formatDateForDB(agora);
  const dataInicialDisplay = formatDateTimeForDisplay(agora);
  console.log(`💾 [OS_SERVICE] Data/hora gerada: ${dataInicialDisplay}`);

  try {
    console.log('👤 [OS_SERVICE] → Buscando usuário de manutenção (ID: 1)...');
    const usuarioManutencao = await executeWithRetry(() => usuarioService.getUsuarioById(1));
    const nomeUsuarioManutencao = usuarioManutencao ? usuarioManutencao.nome : 'Manutenção (Padrão)';
    console.log(`👤 [OS_SERVICE] ← Usuário encontrado: ${nomeUsuarioManutencao}`);

    console.log('🗄️ [OS_SERVICE] → Inserindo O.S. no banco de dados...');
    const insertOperation = async () => {
      const [result] = await dbManager.execute(
        'INSERT INTO os (dataInicial, descricaoProduto, defeito, status, clientes_id, usuarios_id, faturado, dataFinal, laudoTecnico) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [dataInicialDB, osData.equipamento, osData.defeito, 'Aberto', osData.clienteId, osData.usuarioId, 0, null, '']
      );
      return result;
    };
    const result = await executeWithRetry(insertOperation);
    const newOsId = result.insertId;
    console.log(`🗄️ [OS_SERVICE] ← O.S. inserida no banco com ID: ${newOsId}`);

    // Registrar na planilha "Ordens_De_Servicos"
    console.log('📊 [OS_SERVICE] → Preparando dados para planilha...');
    const linhaPlanilha = [
      newOsId,
      dataInicialDisplay,
      '', // dataFinal
      osData.equipamento,
      osData.defeito,
      'Aberto', // status
      '', // laudoTecnico
      osData.nomeCliente, // clientes_id (nome do solicitante)
      nomeUsuarioManutencao, // usuarios_id (nome do usuário fixo ID 1)
      '', // Material (coluna J)
      '', // Origem Material (coluna K)
      '' // Responsável (coluna L) - será preenchido na execução
    ];
    console.log(`📊 [OS_SERVICE] Linha da planilha preparada:`, linhaPlanilha.slice(0, 3));

    console.log(`📊 [OS_SERVICE] → Inserindo na planilha "${OS_SHEET_NAME}"...`);
    await sheetsService.appendRow(OS_SHEET_NAME, linhaPlanilha, OS_NUM_COLUMNS);
    console.log(`📊 [OS_SERVICE] ← O.S. ${newOsId} registrada na planilha com sucesso!`);

    console.log('📱 [OS_SERVICE] → Buscando usuários de manutenção para notificação...');
    const maintenanceUsers = await executeWithRetry(() => usuarioService.getMaintenanceUsers());
    console.log(`📱 [OS_SERVICE] ← Encontrados ${maintenanceUsers.length} usuários de manutenção`);
    
    if (maintenanceUsers.length > 0) {
      console.log('📱 [OS_SERVICE] → Preparando mensagem de notificação...');
      const notificationMessage = `🚨 *ORDEM DE SERVIÇO ABERTA!* 🚨\n\n` +
        `*O.S. ID:* ${newOsId}\n` +
        `*Solicitante:* ${osData.nomeCliente}\n` +
        `*Equipamento:* ${osData.equipamento}\n` +
        `*Defeito Reportado:*\n\`\`\`${osData.defeito}\`\`\`\n\n` +
        `Por favor, verifique a planilha de Ordens de Serviço.`;
      console.log(`📱 [OS_SERVICE] Mensagem preparada (${notificationMessage.length} caracteres)`);

      console.log(`📱 [OS_SERVICE] → Enviando notificações para ${maintenanceUsers.length} usuários...`);
      for (const user of maintenanceUsers) {
        if (user.celular) {
          const cleanedCelular = user.celular.replace(/[^0-9]/g, '');
          const whatsappId = `55${cleanedCelular}@c.us`;
          console.log(`📱 [OS_SERVICE] → Enviando para ${user.nome} (${whatsappId})...`);
          try {
            await whatsappClient.sendMessage(whatsappId, notificationMessage);
            console.log(`📱 [OS_SERVICE] ✅ Notificação enviada para ${user.nome}`);
          } catch (msgError) {
            console.error(`📱 [OS_SERVICE] ❌ Erro ao enviar para ${user.nome}:`, msgError.message);
          }
        } else {
          console.warn(`📱 [OS_SERVICE] ⚠️ Usuário ${user.nome} sem celular cadastrado`);
        }
      }
      console.log('📱 [OS_SERVICE] ← Processo de notificações concluído');
    } else {
      console.warn('📱 [OS_SERVICE] ⚠️ Nenhum usuário da manutenção encontrado para notificação');
    }

    console.log(`💾 [OS_SERVICE] ✅ O.S. ${newOsId} criada com sucesso! Processo completo.`);
    return newOsId;
  } catch (error) {
    console.error(`💾 [OS_SERVICE] ❌ ERRO CRÍTICO ao criar O.S.:`, error.message);
    console.error(`💾 [OS_SERVICE] Stack trace:`, error.stack);
    throw error;
  }
}

/**
 * Cria um registro de serviço sem O.S. (como uma O.S. finalizada) no banco de dados e na planilha.
 * @param {object} serviceData Dados do serviço (clienteId, nomeCliente, usuarioId, profissionalResponsavel, serviceDescription, material, origemMaterial)
 * @param {object} whatsappClient A instância do cliente WhatsApp para enviar mensagens.
 * @returns {Promise<number>} O ID da O.S. criada.
 */
async function createServiceWithoutOs(serviceData, whatsappClient) {
  console.log('🛠️ [OS_SERVICE] Iniciando criação de serviço sem O.S...');
  console.log(`🛠️ [OS_SERVICE] Dados recebidos:`, {
    clienteId: serviceData.clienteId,
    nomeCliente: serviceData.nomeCliente,
    usuarioId: serviceData.usuarioId,
    profissionalResponsavel: serviceData.profissionalResponsavel,
    serviceDescription: serviceData.serviceDescription?.substring(0, 50) + '...',
    material: serviceData.material,
    origemMaterial: serviceData.origemMaterial
  });
  
  // Modo de desenvolvimento - simula criação de serviço
  if (process.env.SKIP_DATABASE === 'true') {
    console.log('🛠️ [OS_SERVICE] Modo desenvolvimento - criando serviço fictício...');
    const fakeOsId = `OS-SERVICE-DEV-${Date.now()}`;
    return fakeOsId;
  }
  const agora = getCurrentDateTime();
  const dataInicialDB = formatDateForDB(agora);
  const dataFinalDB = formatDateForDB(agora);
  const dataInicialDisplay = formatDateTimeForDisplay(agora);
  const dataFinalDisplay = formatDateTimeForDisplay(agora);
  console.log(`🛠️ [OS_SERVICE] Data/hora gerada: ${dataInicialDisplay}`);
  let newOsId = null; // Inicializa a variável para ser usada no catch

  try {
    let laudoTecnicoDB = serviceData.serviceDescription;
    if (serviceData.material && serviceData.material !== 'Nenhum material usado') {
      laudoTecnicoDB += `\nMaterial Utilizado: ${serviceData.material}`;
    }
    if (serviceData.origemMaterial && serviceData.origemMaterial !== 'Nenhum material usado ou comprado') {
      laudoTecnicoDB += `\nOrigem do Material: ${serviceData.origemMaterial}`;
    }

    const insertOperation = async () => {
      const [result] = await dbManager.execute(
        'INSERT INTO os (dataInicial, dataFinal, descricaoProduto, defeito, status, laudoTecnico, clientes_id, usuarios_id, faturado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [dataInicialDB, dataFinalDB, serviceData.serviceDescription, serviceData.serviceDescription, 'Finalizado', laudoTecnicoDB, serviceData.clienteId, serviceData.usuarioId, 0]
      );
      return result;
    };
    const result = await executeWithRetry(insertOperation);
    newOsId = result.insertId;

    // Registrar na planilha "Ordens_De_Servicos"
    const linhaPlanilha = [
      newOsId,
      dataInicialDisplay,
      dataFinalDisplay, // Data da Conclusão
      serviceData.serviceDescription, // Descrição Produto (coluna D)
      serviceData.serviceDescription, // Defeito (coluna E)
      'Finalizado', // Status
      laudoTecnicoDB, // Laudo Técnico (detalhes do serviço)
      serviceData.nomeCliente, // Aberto Por (Nome do Cliente/Solicitante)
      serviceData.profissionalResponsavel, // Responsável (Nome do Manutencionista)
      serviceData.material, // Material (coluna J)
      serviceData.origemMaterial, // Origem Material (coluna K)
      serviceData.profissionalResponsavel // Responsável (coluna L) - nome do manutencionista
    ];

    await sheetsService.appendRow(OS_SHEET_NAME, linhaPlanilha, OS_NUM_COLUMNS);
    console.log(`Novo Serviço Avulso (O.S. ${newOsId}) criado e registrado na aba ${OS_SHEET_NAME}.`);

    const clienteSolicitante = await executeWithRetry(() => clienteService.getClienteById(serviceData.clienteId));
    if (clienteSolicitante && clienteSolicitante.telefone) {
      const clientPhoneNumber = clienteSolicitante.telefone;
      const cleanedClientPhoneNumber = clientPhoneNumber.replace(/[^0-9]/g, '');
      const whatsappId = `55${cleanedClientPhoneNumber}@c.us`;

      const notificationMessageToClient = `✅ *SERVIÇO AVULSO CONCLUÍDO!* ✅\n\n` +
        `Olá, *${clienteSolicitante.nome}*!\n\n` +
        `O serviço *"${serviceData.serviceDescription.substring(0, 50)}..."* foi finalizado.\n\n` +
        `*Realizado por:* ${serviceData.profissionalResponsavel}\n` +
        `*Detalhes:* ${laudoTecnicoDB.substring(0, 150)}${laudoTecnicoDB.length > 150 ? '...' : ''}\n\n` +
        `Acompanhe os registros na planilha de Ordens de Serviço.`;

      try {
        await whatsappClient.sendMessage(whatsappId, notificationMessageToClient);
        console.log(`Notificação de serviço avulso enviada para o cliente ${clienteSolicitante.nome} (${whatsappId})`);
      } catch (msgError) {
        console.error(`Erro ao enviar notificação para o cliente ${clienteSolicitante.nome} (${whatsappId}):`, msgError.message);
      }
    } else {
      console.warn(`Cliente solicitante do serviço avulso (${clienteSolicitante ? clienteSolicitante.nome : 'ID não encontrado'}) não possui número de contato válido para notificação.`);
    }

    const maintenanceUsers = await executeWithRetry(() => usuarioService.getMaintenanceUsers());
    if (maintenanceUsers.length > 0) {
      const notificationMessageToTeam = `🛠️ *NOVO SERVIÇO AVULSO REGISTRADO!* 🛠️\n\n` +
        `*O.S. ID:* ${newOsId}\n` +
        `*Solicitante:* ${serviceData.nomeCliente}\n` +
        `*Serviço:* ${serviceData.serviceDescription}\n` +
        `*Executado por:* ${serviceData.profissionalResponsavel}\n\n` +
        `Verifique a planilha de Ordens de Serviço.`;

      for (const user of maintenanceUsers) {
        if (user.celular) {
          const cleanedCelular = user.celular.replace(/[^0-9]/g, '');
          const whatsappId = `55${cleanedCelular}@c.us`;
          try {
            await whatsappClient.sendMessage(whatsappId, notificationMessageToTeam);
            console.log(`Notificação de serviço avulso enviada para ${user.nome} (${whatsappId})`);
          } catch (msgError) {
            console.error(`Erro ao enviar notificação de serviço avulso para ${user.nome} (${whatsappId}):`, msgError.message);
          }
        }
      }
    } else {
      console.warn('Nenhum usuário da manutenção encontrado para notificação de serviço avulso.');
    }

    return newOsId;
  } catch (error) {
    console.error('Erro ao criar Serviço Avulso:', error.message);
    throw error;
  }
}

/**
 * Busca uma O.S. pelo ID (apenas no DB).
 * @param {number} osId O ID da O.S.
 * @returns {Promise<object|null>} O objeto O.S. ou null se não encontrada no DB.
 */
async function getOsById(osId) {
  // Modo de desenvolvimento - retorna dados fictícios
  if (process.env.SKIP_DATABASE === 'true') {
    console.log(`💾 [OS_SERVICE] Modo desenvolvimento - buscando OS fictícia ${osId}...`);
    return {
      idOs: osId,
      descricaoProduto: 'Equipamento Fictício',
      defeito: 'Defeito de teste para desenvolvimento',
      status: 'Aberta',
      clientes_id: 1
    };
  }

  const operation = async () => {
    const [rows] = await dbManager.execute('SELECT idOs, descricaoProduto, defeito, status, clientes_id FROM os WHERE idOs = ?', [osId]);
    return rows.length > 0 ? rows[0] : null;
  };
  try {
    return await executeWithRetry(operation);
  } catch (error) {
    console.error('Erro ao buscar O.S. por ID:', error.message);
    throw error;
  }
}

/**
 * Busca Ordens de Serviço por status (apenas no DB).
 * @param {string} status O status da OS (ex: 'Aberto', 'Em Andamento').
 * @returns {Promise<Array<object>>} Um array de objetos OS.
 */
async function getOsByStatus(status) {
  // Modo de desenvolvimento - retorna dados fictícios
  if (process.env.SKIP_DATABASE === 'true') {
    console.log(`💾 [OS_SERVICE] Modo desenvolvimento - buscando OS por status ${status}...`);
    return [
      {
        idOs: 'OS-DEV-001',
        descricaoProduto: 'Equipamento Fictício 1',
        defeito: 'Defeito de teste 1',
        status: status,
        clientes_id: 1
      },
      {
        idOs: 'OS-DEV-002',
        descricaoProduto: 'Equipamento Fictício 2',
        defeito: 'Defeito de teste 2',
        status: status,
        clientes_id: 2
      }
    ];
  }

  const operation = async () => {
    const [rows] = await dbManager.execute('SELECT idOs, descricaoProduto, defeito, status, clientes_id FROM os WHERE status = ?', [status]);
    return rows;
  };
  try {
    return await executeWithRetry(operation);
  } catch (error) {
    console.error(`Erro ao buscar O.S. por status "${status}":`, error.message);
    throw error;
  }
}

/**
 * Lida com a atualização de status de O.S. vinda de fontes externas (ex: painel PHP).
 * Busca os detalhes da O.S. e envia a notificação ao cliente.
 * @param {number} osId O ID da O.S. que foi atualizada.
 * @param {string} newStatus O novo status da O.S.
 * @param {object} whatsappClient A instância do cliente WhatsApp para enviar mensagens.
 */
async function handleExternalOsUpdate(osId, newStatus, whatsappClient) {
  try {
    const osDetails = await executeWithRetry(() => getOsById(osId));
    if (!osDetails) {
      console.warn(`O.S. ID ${osId} não encontrada no DB para notificação externa.`);
      return;
    }

    const clienteSolicitante = await executeWithRetry(() => clienteService.getClienteById(osDetails.clientes_id));

    if (clienteSolicitante && clienteSolicitante.telefone) {
      const clientPhoneNumber = clienteSolicitante.telefone;
      const cleanedClientPhoneNumber = clientPhoneNumber.replace(/[^0-9]/g, '');
      const whatsappId = `55${cleanedClientPhoneNumber}@c.us`;

      const notificationMessageToClient = `🔔 *ATUALIZAÇÃO DA SUA ORDEM DE SERVIÇO!* 🔔\n\n` +
          `Olá, *${clienteSolicitante.nome}*!\n\n` +
        `Sua O.S. *#${osId}* (Equipamento: ${osDetails.descricaoProduto}) recebeu uma atualização via painel.\n\n` +
        `*Novo Status:* ${newStatus}\n` +
        `*Defeito Original:* ${osDetails.defeito}\n` +
        `*Responsável (no painel):* ${osDetails.usuarios_id ? (await usuarioService.getUsuarioById(osDetails.usuarios_id))?.nome || 'Não informado' : 'Não informado'}\n\n` +
        `Acompanhe o status completo na planilha de Ordens de Serviço.`;

      try {
        await whatsappClient.sendMessage(whatsappId, notificationMessageToClient);
        console.log(`Notificação de atualização externa enviada para o cliente ${clienteSolicitante.nome} (${whatsappId})`);
      } catch (msgError) {
        console.error(`Erro ao enviar notificação de atualização externa para o cliente ${clienteSolicitante.nome} (${whatsappId}):`, msgError.message);
      }
    } else {
      console.warn(`Cliente solicitante da O.S. ${osId} (${clienteSolicitante ? clienteSolicitante.nome : 'ID não encontrado'}) não possui número de contato válido para notificação externa.`);
    }

  } catch (error) {
    console.error(`Erro em handleExternalOsUpdate para O.S. ${osId}:`, error.message);
    throw error;
  }
}

/**
 * Atualiza uma O.S. no banco de dados e, se presente, no registro principal da planilha.
 * Notifica o cliente que abriu a O.S. sobre a atualização.
 * @param {object} osData Dados da O.S. para atualização (osId, servicoRealizado, origemMaterial, usuarioId, profissionalResponsavel, osExistente, status, laudoTecnico, material, origemMaterial)
 * @param {object} whatsappClient A instância do cliente WhatsApp para enviar mensagens.
 */
async function updateOsAndRegisterExecution(osData, whatsappClient) {
  // Modo de desenvolvimento - simula atualização
  if (process.env.SKIP_DATABASE === 'true') {
    console.log(`💾 [OS_SERVICE] Modo desenvolvimento - simulando atualização da OS ${osData.osId}...`);
    console.log(`💾 [OS_SERVICE] Status: ${osData.status}, Laudo: ${osData.laudoTecnico?.substring(0, 50)}...`);
    return { success: true, message: 'OS atualizada (modo desenvolvimento)' };
  }

  const agora = getCurrentDateTime();
  const dataFinalDB = formatDateForDB(agora);
  const dataHoraAnotacao = agora.format('YYYY-MM-DD HH:mm:ss');
  const dataFinalDisplay = formatDateTimeForDisplay(agora);

  try {
    const nomeResponsavelExecucao = osData.profissionalResponsavel;

    let laudoTecnicoDB = osData.laudoTecnico;
    if (osData.material && osData.material !== 'Nenhum material usado') {
      laudoTecnicoDB += `\nMaterial Utilizado: ${osData.material}`;
    }
    if (osData.origemMaterial && osData.origemMaterial !== 'Nenhum material usado ou comprado') {
      laudoTecnicoDB += `\nOrigem do Material: ${osData.origemMaterial}`;
    }

    // 1. Atualizar a O.S. no banco de dados (SEMPRE ACONTECE)
    const updateOperation = async () => {
      await dbManager.execute(
        'UPDATE os SET dataFinal = ?, status = ?, laudoTecnico = ?, usuarios_id = ? WHERE idOs = ?',
        [dataFinalDB, osData.status, laudoTecnicoDB, osData.usuarioId, osData.osId]
      );
    };
    await executeWithRetry(updateOperation);
    console.log(`O.S. ${osData.osId} atualizada no banco de dados.`);


    // 2. Adicionar uma anotação na OS sobre a execução e material
    const anotacao = `Serviço Executado: ${osData.laudoTecnico}. Materiais: ${osData.material} (${osData.origemMaterial}). Executado por: ${nomeResponsavelExecucao}. Status: ${osData.status}.`;
    const anotacaoOperation = async () => {
      await dbManager.execute(
        'INSERT INTO anotacoes_os (anotacao, data_hora, os_id) VALUES (?, ?, ?)',
        [anotacao, dataHoraAnotacao, osData.osId]
      );
    };
    await executeWithRetry(anotacaoOperation);


    // 3. Tentar atualizar o registro principal na planilha "Ordens_De_Servicos" (APENAS SE EXISTIR LÁ)
    const osIdsInSheet = await sheetsService.getAllOsIdsFromSheet();
    if (osIdsInSheet.has(osData.osId)) {
      const updateDataForSheet = {
        dataFinal: (osData.status === 'Finalizado' || osData.status === 'Cancelado') ? dataFinalDisplay : '',
        status: osData.status,
        laudoTecnico: laudoTecnicoDB,
        material: osData.material,
        origemMaterial: osData.origemMaterial,
        responsavel: nomeResponsavelExecucao
      };
      await sheetsService.updateOsRecordInSheet(osData.osId, updateDataForSheet);
      console.log(`O.S. ${osData.osId} atualizada na planilha ${OS_SHEET_NAME}.`);
    } else {
      console.warn(`O.S. ID ${osData.osId} não encontrada na planilha "${OS_SHEET_NAME}". Atualização da planilha ignorada.`);
    }

    // Notificar o cliente que abriu a O.S.
    const clienteSolicitante = await executeWithRetry(() => clienteService.getClienteById(osData.osExistente.clientes_id));

    if (clienteSolicitante && clienteSolicitante.telefone) {
      const clientPhoneNumber = clienteSolicitante.telefone;
      const cleanedClientPhoneNumber = clientPhoneNumber.replace(/[^0-9]/g, '');
      const whatsappId = `55${cleanedClientPhoneNumber}@c.us`;

      const notificationMessageToClient = `🔔 *ATUALIZAÇÃO DA SUA ORDEM DE SERVIÇO!* 🔔\n\n` +
        `Olá, *${clienteSolicitante.nome}*!\n\n` +
        `Sua O.S. *#${osData.osId}* (Equipamento: ${osData.osExistente.descricaoProduto}) recebeu uma atualização.\n\n` +
        `*Novo Status:* ${osData.status}\n` +
        `*Laudo Técnico:* ${osData.laudoTecnico.substring(0, 150)}${osData.laudoTecnico.length > 150 ? '...' : ''}\n` +
        `*Material:* ${osData.material} (${osData.origemMaterial})\n` +
        `*Responsável:* ${nomeResponsavelExecucao}\n\n` +
        `Acompanhe o status completo na planilha de Ordens de Serviço.`;

      try {
        await whatsappClient.sendMessage(whatsappId, notificationMessageToClient);
        console.log(`Notificação de atualização enviada para o cliente ${clienteSolicitante.nome} (${whatsappId})`);
      } catch (msgError) {
        console.error(`Erro ao enviar notificação para o cliente ${clienteSolicitante.nome} (${whatsappId}):`, msgError.message);
      }
    } else {
      console.warn(`Cliente solicitante da O.S. ${osData.osId} (${clienteSolicitante ? clienteSolicitante.nome : 'ID não encontrado'}) não possui número de contato válido para notificação.`);
    }

  } catch (error) {
    console.error('Erro ao atualizar O.S. e registrar execução:', error.message);
    throw error;
  }
}

// --- Exportações ---
module.exports = {
  // Métodos originais mantidos para compatibilidade
  createOs,
  createServiceWithoutOs,
  getOsById,
  getOsByStatus,
  updateOsAndRegisterExecution,
  handleExternalOsUpdate,
  
  // Novos métodos otimizados
  generateNewOsId: () => osService.generateNewOsId(),
  getOsStats: (filters) => osService.getOsStats(filters),
  invalidateOsCache: (clienteId, osId) => osService.invalidateOsCache(clienteId, osId),
  
  // Constantes
  OS_STATUS: osServiceConfig.statusOptions,
  OS_PRIORITIES: osServiceConfig.priorityLevels,
};