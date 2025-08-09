/**
 * @fileoverview Serviço otimizado para gerenciamento de Clientes
 * @description Operações CRUD para clientes com cache, validação e formatação
 * @author Danilo Guloni
 * @version 2.0.0
 */

const dbManager = require('../config/db');
const { getCurrentDateTime } = require('../utils/dateTime');
const { logger, logDatabaseOperation, logError } = require('../utils/logger');
const { 
  ValidationError, 
  DatabaseError, 
  NotFoundError, 
  asyncHandler 
} = require('../utils/errorHandler');
const { validateData, phoneSchema, idSchema } = require('../utils/validators');
const { cleanPhoneNumber, sanitizeText } = require('../utils/validators');
const { caches } = require('../utils/cache');

/**
 * Configuração do serviço de clientes
 */
const clienteServiceConfig = {
  cacheTimeout: parseInt(process.env.CLIENTE_CACHE_TIMEOUT) || 900000, // 15 minutos
  maxSearchResults: parseInt(process.env.MAX_SEARCH_RESULTS) || 100,
  phoneCountryCode: process.env.PHONE_COUNTRY_CODE || '55',
  phoneAreaCode: process.env.PHONE_AREA_CODE || '11',
};

/**
 * Classe para gerenciamento de Clientes
 */
class ClienteService {
  constructor() {
    this.tableName = 'clientes';
  }

  /**
   * Busca um cliente pelo ID
   * @param {number} clienteId ID do cliente
   * @returns {Promise<object|null>}
   */
  async getClienteById(clienteId) {
    console.log(`👤 [CLIENTE_SERVICE] → Buscando cliente por ID: ${clienteId}`);
    
    try {
      // Valida ID
      console.log(`👤 [CLIENTE_SERVICE] → Validando ID do cliente...`);
      const validation = validateData(clienteId, idSchema);
      if (!validation.isValid) {
        console.error(`👤 [CLIENTE_SERVICE] ❌ ID inválido:`, validation.errors);
        throw new ValidationError('ID do cliente inválido', validation.errors);
      }
      console.log(`👤 [CLIENTE_SERVICE] ✅ ID válido`);

      // Tenta obter do cache primeiro
      const cacheKey = `cliente:${clienteId}`;
      console.log(`👤 [CLIENTE_SERVICE] → Verificando cache: ${cacheKey}`);
      const cachedCliente = await caches.clients.get(cacheKey);
      
      if (cachedCliente) {
        console.log(`👤 [CLIENTE_SERVICE] ✅ Cliente encontrado no cache: ${cachedCliente.nome}`);
        logger.debug('Cliente cache hit', { clienteId, cacheKey });
        return cachedCliente;
      }
      console.log(`👤 [CLIENTE_SERVICE] ⚠️ Cliente não encontrado no cache, consultando BD...`);

      const [rows] = await dbManager.query(
        `SELECT * FROM ${this.tableName} WHERE id = ?`, 
        [clienteId]
      );
      
      const cliente = rows.length > 0 ? rows[0] : null;
      console.log(`👤 [CLIENTE_SERVICE] ← BD retornou: ${cliente ? `Cliente ${cliente.nome}` : 'Nenhum cliente encontrado'}`);

      // Cache por 15 minutos se encontrado
      if (cliente) {
        console.log(`👤 [CLIENTE_SERVICE] → Salvando cliente no cache...`);
        await caches.clients.set(cacheKey, cliente, clienteServiceConfig.cacheTimeout);
        console.log(`👤 [CLIENTE_SERVICE] ✅ Cliente salvo no cache`);
      }

      console.log(`👤 [CLIENTE_SERVICE] ✅ getClienteById concluído para ID ${clienteId}`);
      return cliente;

    } catch (error) {
      console.error(`👤 [CLIENTE_SERVICE] ❌ ERRO em getClienteById para ID ${clienteId}:`, error.message);
      
      if (error instanceof ValidationError) {
        throw error;
      }
      
      logError(error, { context: 'Get cliente by ID', clienteId });
      throw new DatabaseError(`Erro ao buscar cliente ${clienteId}`);
    }
  }

  /**
   * Busca um cliente pelo número de telefone
   * @param {string} telefone Número de telefone
   * @returns {Promise<object|null>}
   */
  async getClienteByTelefone(telefone) {
    console.log(`📞 [CLIENTE_SERVICE] → Buscando cliente por telefone: ${telefone}`);
    
    try {
      // Valida e limpa telefone
      console.log(`📞 [CLIENTE_SERVICE] → Validando e limpando telefone...`);
      const validation = validateData(telefone, phoneSchema);
      if (!validation.isValid) {
        console.error(`📞 [CLIENTE_SERVICE] ❌ Telefone inválido:`, validation.errors);
        throw new ValidationError('Número de telefone inválido', validation.errors);
      }

      const telefoneClean = cleanPhoneNumber(telefone);
      console.log(`📞 [CLIENTE_SERVICE] ✅ Telefone limpo: ${telefoneClean}`);
      
      // Tenta obter do cache primeiro
      const cacheKey = `cliente_phone:${telefoneClean}`;
      console.log(`📞 [CLIENTE_SERVICE] → Verificando cache: ${cacheKey}`);
      const cachedCliente = await caches.clients.get(cacheKey);
      
      if (cachedCliente) {
        console.log(`📞 [CLIENTE_SERVICE] ✅ Cliente encontrado no cache: ${cachedCliente.nome}`);
        logger.debug('Cliente phone cache hit', { telefone: telefoneClean, cacheKey });
        return cachedCliente;
      }
      console.log(`📞 [CLIENTE_SERVICE] ⚠️ Cliente não encontrado no cache, consultando BD...`);

      const [rows] = await dbManager.query(
        `SELECT * FROM ${this.tableName} WHERE telefone = ?`, 
        [telefoneClean]
      );
      
      const cliente = rows.length > 0 ? rows[0] : null;
      console.log(`📞 [CLIENTE_SERVICE] ← BD retornou: ${cliente ? `Cliente ${cliente.nome}` : 'Nenhum cliente encontrado'}`);

      // Cache por 15 minutos se encontrado
      if (cliente) {
        console.log(`📞 [CLIENTE_SERVICE] → Salvando cliente no cache...`);
        await caches.clients.set(cacheKey, cliente, clienteServiceConfig.cacheTimeout);
        // Cache também por ID
        await caches.clients.set(`cliente:${cliente.id}`, cliente, clienteServiceConfig.cacheTimeout);
        console.log(`📞 [CLIENTE_SERVICE] ✅ Cliente salvo no cache (por telefone e ID)`);
      }

      console.log(`📞 [CLIENTE_SERVICE] ✅ getClienteByTelefone concluído para ${telefoneClean}`);
      return cliente;

    } catch (error) {
      console.error(`📞 [CLIENTE_SERVICE] ❌ ERRO em getClienteByTelefone para ${telefone}:`, error.message);
      
      if (error instanceof ValidationError) {
        throw error;
      }
      
      logError(error, { context: 'Get cliente by phone', telefone });
      throw new DatabaseError(`Erro ao buscar cliente por telefone ${telefone}`);
    }
  }

  /**
   * Cria um novo cliente
   * @param {object} clienteData Dados do cliente
   * @returns {Promise<object>}
   */
  async createCliente(clienteData) {
    const transaction = await dbManager.beginTransaction();
    
    try {
      // Valida dados básicos
      if (!clienteData.nome || !clienteData.telefone) {
        throw new ValidationError('Nome e telefone são obrigatórios');
      }

      // Valida telefone
      const phoneValidation = validateData(clienteData.telefone, phoneSchema);
      if (!phoneValidation.isValid) {
        throw new ValidationError('Número de telefone inválido', phoneValidation.errors);
      }

      const currentDateTime = getCurrentDateTime();
      const telefoneClean = cleanPhoneNumber(clienteData.telefone);
      
      // Verifica se já existe cliente com este telefone
      const existingCliente = await this.getClienteByTelefone(telefoneClean);
      if (existingCliente) {
        throw new ValidationError('Já existe um cliente com este número de telefone');
      }

      const clienteRecord = {
        nome: sanitizeText(clienteData.nome),
        telefone: telefoneClean,
        email: clienteData.email ? sanitizeText(clienteData.email) : null,
        endereco: clienteData.endereco ? sanitizeText(clienteData.endereco) : null,
        observacoes: clienteData.observacoes ? sanitizeText(clienteData.observacoes) : null,
        created_at: currentDateTime,
        updated_at: currentDateTime,
      };

      const [result] = await dbManager.execute(`
        INSERT INTO ${this.tableName} 
        (nome, telefone, email, endereco, observacoes, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `, [
        clienteRecord.nome,
        clienteRecord.telefone,
        clienteRecord.email,
        clienteRecord.endereco,
        clienteRecord.observacoes,
        clienteRecord.created_at,
        clienteRecord.updated_at,
      ]);

      const novoCliente = {
        id: result.insertId,
        ...clienteRecord,
      };

      await transaction.commit();

      // Cache o novo cliente
      await caches.clients.set(`cliente:${novoCliente.id}`, novoCliente, clienteServiceConfig.cacheTimeout);
      await caches.clients.set(`cliente_phone:${telefoneClean}`, novoCliente, clienteServiceConfig.cacheTimeout);

      logDatabaseOperation('createCliente', 'success', {
        clienteId: novoCliente.id,
        nome: novoCliente.nome,
        telefone: telefoneClean,
      });

      return novoCliente;

    } catch (error) {
      await transaction.rollback();
      
      if (error instanceof ValidationError) {
        throw error;
      }
      
      logError(error, { 
        context: 'Create cliente',
        nome: clienteData?.nome,
        telefone: clienteData?.telefone,
      });
      
      throw new DatabaseError('Erro ao criar cliente');
    }
  }

  /**
   * Atualiza um cliente existente
   * @param {number} clienteId ID do cliente
   * @param {object} updateData Dados para atualização
   * @returns {Promise<boolean>}
   */
  async updateCliente(clienteId, updateData) {
    const transaction = await dbManager.beginTransaction();
    
    try {
      // Verifica se o cliente existe
      const existingCliente = await this.getClienteById(clienteId);
      if (!existingCliente) {
        throw new NotFoundError(`Cliente ${clienteId} não encontrado`);
      }

      // Valida dados de atualização
      const allowedFields = ['nome', 'telefone', 'email', 'endereco', 'observacoes'];
      const filteredData = {};

      Object.keys(updateData).forEach(key => {
        if (allowedFields.includes(key) && updateData[key] !== undefined) {
          if (key === 'telefone') {
            // Valida telefone
            const phoneValidation = validateData(updateData[key], phoneSchema);
            if (!phoneValidation.isValid) {
              throw new ValidationError('Número de telefone inválido', phoneValidation.errors);
            }
            filteredData[key] = cleanPhoneNumber(updateData[key]);
          } else if (typeof updateData[key] === 'string') {
            filteredData[key] = sanitizeText(updateData[key]);
          } else {
            filteredData[key] = updateData[key];
          }
        }
      });

      if (Object.keys(filteredData).length === 0) {
        logger.warn('No valid fields to update', { clienteId, updateData });
        return false;
      }

      // Verifica se telefone já existe em outro cliente
      if (filteredData.telefone && filteredData.telefone !== existingCliente.telefone) {
        const existingByPhone = await this.getClienteByTelefone(filteredData.telefone);
        if (existingByPhone && existingByPhone.id !== clienteId) {
          throw new ValidationError('Já existe outro cliente com este número de telefone');
        }
      }

      // Adiciona timestamp de atualização
      filteredData.updated_at = getCurrentDateTime();

      // Constrói query dinamicamente
      const fields = Object.keys(filteredData).map(key => `${key} = ?`);
      const values = Object.values(filteredData);
      values.push(clienteId);

      const updateQuery = `UPDATE ${this.tableName} SET ${fields.join(', ')} WHERE id = ?`;
      const [result] = await transaction.execute(updateQuery, values);

      if (result.affectedRows === 0) {
        throw new NotFoundError(`Cliente ${clienteId} não encontrado para atualização`);
      }

      await transaction.commit();

      // Invalida cache relacionado
      await this.invalidateClienteCache(clienteId, existingCliente.telefone, filteredData.telefone);

      logDatabaseOperation('updateCliente', 'success', {
        clienteId,
        fieldsUpdated: Object.keys(filteredData),
        affectedRows: result.affectedRows,
      });

      return true;

    } catch (error) {
      await transaction.rollback();
      
      if (error instanceof ValidationError || error instanceof NotFoundError) {
        throw error;
      }
      
      logError(error, { 
        context: 'Update cliente',
        clienteId,
        updateData,
      });
      
      throw new DatabaseError(`Erro ao atualizar cliente ${clienteId}`);
    }
  }

  /**
   * Lista clientes com paginação e filtros
   * @param {object} options Opções de paginação e filtro
   * @returns {Promise<object>}
   */
  async listClientes(options = {}) {
    try {
      const {
        limit = 50,
        offset = 0,
        search = null,
        orderBy = 'nome',
        orderDirection = 'ASC',
      } = options;

      // Valida parâmetros
      if (limit > clienteServiceConfig.maxSearchResults) {
        throw new ValidationError(`Limite máximo de ${clienteServiceConfig.maxSearchResults} registros`);
      }

      let whereClause = '';
      const params = [];

      if (search) {
        const searchTerm = `%${sanitizeText(search)}%`;
        whereClause = 'WHERE nome LIKE ? OR telefone LIKE ? OR email LIKE ?';
        params.push(searchTerm, searchTerm, searchTerm);
      }

      // Query para contar total
      const countQuery = `SELECT COUNT(*) as total FROM ${this.tableName} ${whereClause}`;
      const [countResult] = await dbManager.query(countQuery, params);
      const total = countResult[0].total;

      // Query principal com paginação
      const mainQuery = `
        SELECT * FROM ${this.tableName} 
        ${whereClause} 
        ORDER BY ${orderBy} ${orderDirection} 
        LIMIT ? OFFSET ?
      `;
      
      params.push(limit, offset);
      const [rows] = await dbManager.query(mainQuery, params);

      logDatabaseOperation('listClientes', 'success', {
        total,
        returned: rows.length,
        search,
        limit,
        offset,
      });

      return {
        data: rows,
        pagination: {
          total,
          limit,
          offset,
          hasMore: (offset + limit) < total,
        },
      };

    } catch (error) {
      if (error instanceof ValidationError) {
        throw error;
      }
      
      logError(error, { context: 'List clientes', options });
      throw new DatabaseError('Erro ao listar clientes');
    }
  }

  /**
   * Remove um cliente
   * @param {number} clienteId ID do cliente
   * @returns {Promise<boolean>}
   */
  async deleteCliente(clienteId) {
    const transaction = await dbManager.beginTransaction();
    
    try {
      // Verifica se o cliente existe
      const existingCliente = await this.getClienteById(clienteId);
      if (!existingCliente) {
        throw new NotFoundError(`Cliente ${clienteId} não encontrado`);
      }

      // Verifica se o cliente tem OS associadas
      const [osRows] = await transaction.execute(
        'SELECT COUNT(*) as count FROM ordens_servico WHERE cliente_id = ?', 
        [clienteId]
      );
      
      if (osRows[0].count > 0) {
        throw new ValidationError('Não é possível remover cliente com ordens de serviço associadas');
      }

      const [result] = await transaction.execute(
        `DELETE FROM ${this.tableName} WHERE id = ?`, 
        [clienteId]
      );

      if (result.affectedRows === 0) {
        throw new NotFoundError(`Cliente ${clienteId} não encontrado para remoção`);
      }

      await transaction.commit();

      // Invalida cache relacionado
      await this.invalidateClienteCache(clienteId, existingCliente.telefone);

      logDatabaseOperation('deleteCliente', 'success', {
        clienteId,
        nome: existingCliente.nome,
        affectedRows: result.affectedRows,
      });

      return true;

    } catch (error) {
      await transaction.rollback();
      
      if (error instanceof ValidationError || error instanceof NotFoundError) {
        throw error;
      }
      
      logError(error, { context: 'Delete cliente', clienteId });
      throw new DatabaseError(`Erro ao remover cliente ${clienteId}`);
    }
  }

  /**
   * Obtém estatísticas de clientes
   * @returns {Promise<object>}
   */
  async getClienteStats() {
    try {
      const statsQuery = `
        SELECT 
          COUNT(*) as total,
          COUNT(CASE WHEN email IS NOT NULL AND email != '' THEN 1 END) as com_email,
          COUNT(CASE WHEN endereco IS NOT NULL AND endereco != '' THEN 1 END) as com_endereco,
          COUNT(CASE WHEN DATE(created_at) = CURDATE() THEN 1 END) as criados_hoje,
          COUNT(CASE WHEN DATE(created_at) >= DATE_SUB(CURDATE(), INTERVAL 7 DAY) THEN 1 END) as criados_semana,
          COUNT(CASE WHEN DATE(created_at) >= DATE_SUB(CURDATE(), INTERVAL 30 DAY) THEN 1 END) as criados_mes
        FROM ${this.tableName}
      `;

      const [rows] = await dbManager.query(statsQuery);
      const stats = rows[0];

      return {
        total: parseInt(stats.total),
        com_email: parseInt(stats.com_email),
        com_endereco: parseInt(stats.com_endereco),
        criados: {
          hoje: parseInt(stats.criados_hoje),
          semana: parseInt(stats.criados_semana),
          mes: parseInt(stats.criados_mes),
        },
      };

    } catch (error) {
      logError(error, { context: 'Get cliente stats' });
      throw new DatabaseError('Erro ao obter estatísticas de clientes');
    }
  }

  /**
   * Formata número de telefone para WhatsApp
   * @param {string} telefone Número de telefone
   * @returns {string}
   */
  formatPhoneForWhatsApp(telefone) {
    try {
      const cleanPhone = cleanPhoneNumber(telefone);
      
      // Adiciona código do país se não tiver
      if (cleanPhone.length === 11 && cleanPhone.startsWith(clienteServiceConfig.phoneAreaCode)) {
        return `${clienteServiceConfig.phoneCountryCode}${cleanPhone}@c.us`;
      } else if (cleanPhone.length === 10) {
        return `${clienteServiceConfig.phoneCountryCode}${clienteServiceConfig.phoneAreaCode}${cleanPhone}@c.us`;
      } else if (cleanPhone.length === 13 && cleanPhone.startsWith(clienteServiceConfig.phoneCountryCode)) {
        return `${cleanPhone}@c.us`;
      }
      
      return `${clienteServiceConfig.phoneCountryCode}${cleanPhone}@c.us`;

    } catch (error) {
      logError(error, { context: 'Format phone for WhatsApp', telefone });
      return `${clienteServiceConfig.phoneCountryCode}${cleanPhoneNumber(telefone)}@c.us`;
    }
  }

  /**
   * Invalida cache relacionado a cliente
   * @param {number} clienteId ID do cliente
   * @param {string} oldPhone Telefone antigo (opcional)
   * @param {string} newPhone Telefone novo (opcional)
   */
  async invalidateClienteCache(clienteId, oldPhone = null, newPhone = null) {
    const patterns = [
      `cliente:${clienteId}`,
      'cliente_stats',
    ];
    
    if (oldPhone) {
      patterns.push(`cliente_phone:${oldPhone}`);
    }
    
    if (newPhone && newPhone !== oldPhone) {
      patterns.push(`cliente_phone:${newPhone}`);
    }
    
    for (const pattern of patterns) {
      await caches.clients.delete(pattern);
    }
  }
}

// Instância singleton do serviço
const clienteService = new ClienteService();

module.exports = {
  // Métodos principais
  getClienteById: (clienteId) => clienteService.getClienteById(clienteId),
  getClienteByTelefone: (telefone) => clienteService.getClienteByTelefone(telefone),
  createCliente: (clienteData) => clienteService.createCliente(clienteData),
  updateCliente: (clienteId, updateData) => clienteService.updateCliente(clienteId, updateData),
  listClientes: (options) => clienteService.listClientes(options),
  deleteCliente: (clienteId) => clienteService.deleteCliente(clienteId),
  
  // Funcionalidades específicas
  getClienteStats: () => clienteService.getClienteStats(),
  formatPhoneForWhatsApp: (telefone) => clienteService.formatPhoneForWhatsApp(telefone),
};