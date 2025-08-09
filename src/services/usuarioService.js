/**
 * @fileoverview Serviço otimizado para gerenciamento de Usuários
 * @description Operações CRUD para usuários com cache, validação e controle de permissões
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
  UnauthorizedError,
  asyncHandler 
} = require('../utils/errorHandler');
const { validateData, phoneSchema, idSchema, emailSchema } = require('../utils/validators');
const { cleanPhoneNumber, sanitizeText } = require('../utils/validators');
const { caches } = require('../utils/cache');
const bcrypt = require('bcrypt');

/**
 * Configuração do serviço de usuários
 */
const usuarioServiceConfig = {
  cacheTimeout: parseInt(process.env.USUARIO_CACHE_TIMEOUT) || 900000, // 15 minutos
  maintenanceCacheTimeout: parseInt(process.env.MAINTENANCE_CACHE_TIMEOUT) || 1800000, // 30 minutos
  maxSearchResults: parseInt(process.env.MAX_SEARCH_RESULTS) || 100,
  phoneCountryCode: process.env.PHONE_COUNTRY_CODE || '55',
  phoneAreaCode: process.env.PHONE_AREA_CODE || '11',
  saltRounds: parseInt(process.env.BCRYPT_SALT_ROUNDS) || 12,
  maintenancePermissionId: parseInt(process.env.MAINTENANCE_PERMISSION_ID) || 1,
};

/**
 * Tipos de permissão de usuário
 */
const USER_PERMISSIONS = {
  MAINTENANCE: 1,
  ADMIN: 2,
  OPERATOR: 3,
  VIEWER: 4,
};

/**
 * Classe para gerenciamento de Usuários
 */
class UsuarioService {
  constructor() {
    this.tableName = 'usuarios';
  }

  /**
   * Busca um usuário pelo ID
   * @param {number} usuarioId ID do usuário
   * @returns {Promise<object|null>}
   */
  async getUsuarioById(usuarioId) {
    console.log(`👨‍💼 [USUARIO_SERVICE] → Buscando usuário por ID: ${usuarioId}`);
    
    try {
      // Valida ID
      console.log(`👨‍💼 [USUARIO_SERVICE] → Validando ID do usuário...`);
      const validation = validateData(usuarioId, idSchema);
      if (!validation.isValid) {
        console.error(`👨‍💼 [USUARIO_SERVICE] ❌ ID inválido:`, validation.errors);
        throw new ValidationError('ID do usuário inválido', validation.errors);
      }
      console.log(`👨‍💼 [USUARIO_SERVICE] ✅ ID válido`);

      // Tenta obter do cache primeiro
      const cacheKey = `usuario:${usuarioId}`;
      console.log(`👨‍💼 [USUARIO_SERVICE] → Verificando cache: ${cacheKey}`);
      const cachedUsuario = await caches.users.get(cacheKey);
      
      if (cachedUsuario) {
        console.log(`👨‍💼 [USUARIO_SERVICE] ✅ Usuário encontrado no cache: ${cachedUsuario.nome}`);
        logger.debug('Usuario cache hit', { usuarioId, cacheKey });
        return cachedUsuario;
      }
      console.log(`👨‍💼 [USUARIO_SERVICE] ⚠️ Usuário não encontrado no cache, consultando BD...`);

      const [rows] = await dbManager.query(
            `SELECT idUsuarios, nome, email, telefone, celular, permissoes_id, situacao, dataCadastro
            FROM ${this.tableName} WHERE idUsuarios = ?`,
            [usuarioId]
        );
      
      const usuario = rows.length > 0 ? rows[0] : null;
      console.log(`👨‍💼 [USUARIO_SERVICE] ← BD retornou: ${usuario ? `Usuário ${usuario.nome}` : 'Nenhum usuário encontrado'}`);

      // Cache por 15 minutos se encontrado
      if (usuario) {
        // Remove dados sensíveis do cache
        const userForCache = { ...usuario };
        delete userForCache.senha;
        await caches.users.set(cacheKey, userForCache, usuarioServiceConfig.cacheTimeout);
      }

      return usuario;

    } catch (error) {
      if (error instanceof ValidationError) {
        throw error;
      }
      
      logError(error, { context: 'Get usuario by ID', usuarioId });
      throw new DatabaseError(`Erro ao buscar usuário ${usuarioId}`);
    }
  }

  /**
   * Busca um usuário pelo email
   * @param {string} email Email do usuário
   * @returns {Promise<object|null>}
   */
  async getUsuarioByEmail(email) {
    try {
      // Valida email
      const validation = validateData(email, emailSchema);
      if (!validation.isValid) {
        throw new ValidationError('Email inválido', validation.errors);
      }

      const emailClean = sanitizeText(email).toLowerCase();
      
      // Tenta obter do cache primeiro
      const cacheKey = `usuario_email:${emailClean}`;
      const cachedUsuario = await caches.users.get(cacheKey);
      
      if (cachedUsuario) {
        logger.debug('Usuario email cache hit', { email: emailClean, cacheKey });
        return cachedUsuario;
      }

      const [rows] = await dbManager.query(
        `SELECT idUsuarios, nome, email, telefone, celular, permissoes_id, situacao, dataCadastro 
         FROM ${this.tableName} WHERE LOWER(email) = ?`, 
        [emailClean]
      );
      
      const usuario = rows.length > 0 ? rows[0] : null;

      // Cache por 15 minutos se encontrado
      if (usuario) {
        await caches.users.set(cacheKey, usuario, usuarioServiceConfig.cacheTimeout);
        // Cache também por ID
        await caches.users.set(`usuario:${usuario.idUsuarios}`, usuario, usuarioServiceConfig.cacheTimeout);
      }

      return usuario;

    } catch (error) {
      if (error instanceof ValidationError) {
        throw error;
      }
      
      logError(error, { context: 'Get usuario by email', email });
      throw new DatabaseError(`Erro ao buscar usuário por email ${email}`);
    }
  }

  /**
   * Busca usuários da manutenção
   * @returns {Promise<Array<object>>}
   */
  async getMaintenanceUsers() {
    console.log(`🔧 [USUARIO_SERVICE] → Buscando usuários de manutenção...`);
    
    try {
      // Modo de desenvolvimento - retorna usuários fictícios
      if (process.env.SKIP_DATABASE === 'true') {
        console.log(`🔧 [USUARIO_SERVICE] ⚠️ Modo desenvolvimento - retornando usuários fictícios`);
        const mockUsers = [
          {
            idUsuarios: 1,
            nome: 'Danilo Guloni (Dev)',
            email: 'danilo@stockflow.com.br',
            telefone: '11999999999',
            celular: '11999999999',
            permissoes_id: 1,
            situacao: 1
          },
          {
            idUsuarios: 2,
            nome: 'Usuário Manutenção',
            email: 'manutencao@teste.com',
            telefone: '11888888888',
            celular: '11888888888',
            permissoes_id: 1,
            situacao: 1
          }
        ];
        
        // Cache os usuários fictícios
        const cacheKey = 'maintenance_users';
        await caches.users.set(cacheKey, mockUsers, usuarioServiceConfig.maintenanceCacheTimeout);
        
        console.log(`🔧 [USUARIO_SERVICE] ✅ Retornando ${mockUsers.length} usuários fictícios`);
        return mockUsers;
      }
      
      // Tenta obter do cache primeiro
      const cacheKey = 'maintenance_users';
      console.log(`🔧 [USUARIO_SERVICE] → Verificando cache: ${cacheKey}`);
      const cachedUsers = await caches.users.get(cacheKey);
      
      if (cachedUsers) {
        console.log(`🔧 [USUARIO_SERVICE] ✅ Usuários encontrados no cache: ${cachedUsers.length} usuários`);
        logger.debug('Maintenance users cache hit', { count: cachedUsers.length });
        return cachedUsers;
      }
      console.log(`🔧 [USUARIO_SERVICE] ⚠️ Cache vazio, consultando BD...`);

      console.log(`🔧 [USUARIO_SERVICE] → Executando query para permissão ID: ${usuarioServiceConfig.maintenancePermissionId}`);
      const [rows] = await dbManager.query(`
        SELECT idUsuarios, nome, email, telefone, celular, permissoes_id, situacao
        FROM ${this.tableName} 
        WHERE permissoes_id = ? AND situacao = 1 
        AND (celular IS NOT NULL AND celular != '')
        ORDER BY nome ASC
      `, [usuarioServiceConfig.maintenancePermissionId]);
      console.log(`🔧 [USUARIO_SERVICE] ← BD retornou: ${rows.length} usuários de manutenção`);

      // Cache por 30 minutos
      console.log(`🔧 [USUARIO_SERVICE] → Salvando ${rows.length} usuários no cache por ${usuarioServiceConfig.maintenanceCacheTimeout}ms`);
      await caches.users.set(cacheKey, rows, usuarioServiceConfig.maintenanceCacheTimeout);

      logDatabaseOperation('getMaintenanceUsers', 'success', {
        count: rows.length,
        permissionId: usuarioServiceConfig.maintenancePermissionId,
      });

      console.log(`🔧 [USUARIO_SERVICE] ✅ Busca concluída com sucesso: ${rows.length} usuários de manutenção`);
      return rows;

    } catch (error) {
      console.error(`🔧 [USUARIO_SERVICE] ❌ Erro ao buscar usuários de manutenção:`, error.message);
      logError(error, { context: 'Get maintenance users' });
      
      // Fallback para cache em caso de erro
      console.log(`🔧 [USUARIO_SERVICE] → Tentando fallback para cache...`);
      const cachedUsers = await caches.users.get('maintenance_users');
      if (cachedUsers) {
        console.log(`🔧 [USUARIO_SERVICE] ⚠️ Usando cache como fallback: ${cachedUsers.length} usuários`);
        logger.warn('Using cached maintenance users due to database error');
        return cachedUsers;
      }
      
      console.error(`🔧 [USUARIO_SERVICE] ❌ Nenhum fallback disponível, lançando erro`);
      throw new DatabaseError('Erro ao buscar usuários da manutenção');
    }
  }

  /**
   * Busca usuário por telefone e permissão
   * @param {string} phoneNumber Número de telefone
   * @param {number|null} permissionId ID da permissão (opcional)
   * @returns {Promise<object|null>}
   */
  async getUsuarioByPhoneNumberAndPermission(phoneNumber, permissionId = null) {
    try {
      // Em modo desenvolvimento, retorna usuário fictício se for permissão de manutenção
      if (process.env.SKIP_DATABASE === 'true') {
        console.log('🔧 [USUARIO_SERVICE] ⚠️ Modo desenvolvimento - verificando usuário fictício');
        
        if (permissionId === 1) { // Permissão de manutenção
          const maintenanceUsers = await this.getMaintenanceUsers();
          console.log(`🔧 [USUARIO_SERVICE] ✅ Retornando usuário fictício de manutenção`);
          return maintenanceUsers[0]; // Retorna o primeiro usuário fictício
        }
        
        console.log('🔧 [USUARIO_SERVICE] ❌ Usuário não encontrado (modo desenvolvimento)');
        return null;
      }

      // Extrai apenas a parte numérica do telefone (remove @c.us se presente)
      const phoneOnly = phoneNumber.includes('@') ? phoneNumber.split('@')[0] : phoneNumber;
      
      // Valida telefone
      const validation = validateData(phoneOnly, phoneSchema);
      if (!validation.isValid) {
        throw new ValidationError('Número de telefone inválido', validation.errors);
      }

      const cleanPhone = cleanPhoneNumber(phoneOnly);
      
      // Se busca por usuários de manutenção, verifica cache específico primeiro
      if (permissionId === usuarioServiceConfig.maintenancePermissionId) {
        const maintenanceUsers = await this.getMaintenanceUsers();
        const foundUser = maintenanceUsers.find(user => {
          const userCleanPhone = cleanPhoneNumber(user.celular || user.telefone || '');
          return this.phoneNumbersMatch(userCleanPhone, cleanPhone);
        });

        if (foundUser) {
          logger.debug('Usuario found in maintenance cache', { 
            userId: foundUser.idUsuarios, 
            phone: cleanPhone 
          });
          return foundUser;
        }
      }

      // Busca no banco de dados
      let whereClause = `
        (REPLACE(REPLACE(REPLACE(REPLACE(celular, '(', ''), ')', ''), '-', ''), ' ', '') LIKE ? 
         OR REPLACE(REPLACE(REPLACE(REPLACE(telefone, '(', ''), ')', ''), '-', ''), ' ', '') LIKE ?)
      `;
      const params = [`%${cleanPhone}%`, `%${cleanPhone}%`];

      if (permissionId !== null) {
        whereClause += ' AND permissoes_id = ?';
        params.push(permissionId);
      }

      whereClause += ' AND situacao = 1';

      const [rows] = await dbManager.query(`
        SELECT idUsuarios, nome, email, telefone, celular, permissoes_id, situacao
        FROM ${this.tableName} 
        WHERE ${whereClause}
        ORDER BY permissoes_id ASC
        LIMIT 1
      `, params);

      if (rows.length > 0) {
        return rows[0];
      }

      // Busca parcial se não encontrou match exato
      if (cleanPhone.length >= 8) {
        const last9Digits = cleanPhone.slice(-9);
        const last8Digits = cleanPhone.slice(-8);

        let partialWhereClause = `
          (REPLACE(REPLACE(REPLACE(REPLACE(celular, '(', ''), ')', ''), '-', ''), ' ', '') LIKE ? 
           OR REPLACE(REPLACE(REPLACE(REPLACE(telefone, '(', ''), ')', ''), '-', ''), ' ', '') LIKE ?
           OR REPLACE(REPLACE(REPLACE(REPLACE(celular, '(', ''), ')', ''), '-', ''), ' ', '') LIKE ?
           OR REPLACE(REPLACE(REPLACE(REPLACE(telefone, '(', ''), ')', ''), '-', ''), ' ', '') LIKE ?)
        `;
        const partialParams = [`%${last9Digits}`, `%${last9Digits}`, `%${last8Digits}`, `%${last8Digits}`];

        if (permissionId !== null) {
          partialWhereClause += ' AND permissoes_id = ?';
          partialParams.push(permissionId);
        }

        partialWhereClause += ' AND situacao = 1';

        const [partialRows] = await dbManager.query(`
          SELECT idUsuarios, nome, email, telefone, celular, permissoes_id, situacao
          FROM ${this.tableName} 
          WHERE ${partialWhereClause}
          ORDER BY permissoes_id ASC
          LIMIT 1
        `, partialParams);

        return partialRows.length > 0 ? partialRows[0] : null;
      }

      return null;

    } catch (error) {
      if (error instanceof ValidationError) {
        throw error;
      }
      
      logError(error, { 
        context: 'Get usuario by phone and permission', 
        phoneNumber, 
        permissionId 
      });
      
      throw new DatabaseError('Erro ao buscar usuário por telefone');
    }
  }

  /**
   * Cria um novo usuário
   * @param {object} usuarioData Dados do usuário
   * @returns {Promise<object>}
   */
  async createUsuario(usuarioData) {
    const transaction = await dbManager.beginTransaction();
    
    try {
      // Valida dados básicos
      if (!usuarioData.nome || !usuarioData.email) {
        throw new ValidationError('Nome e email são obrigatórios');
      }

      // Valida email
      const emailValidation = validateData(usuarioData.email, emailSchema);
      if (!emailValidation.isValid) {
        throw new ValidationError('Email inválido', emailValidation.errors);
      }

      const currentDateTime = getCurrentDateTime();
      const emailClean = sanitizeText(usuarioData.email).toLowerCase();
      
      // Verifica se já existe usuário com este email
      const existingUsuario = await this.getUsuarioByEmail(emailClean);
      if (existingUsuario) {
        throw new ValidationError('Já existe um usuário com este email');
      }

      // Hash da senha se fornecida
      let hashedPassword = null;
      if (usuarioData.senha) {
        hashedPassword = await bcrypt.hash(usuarioData.senha, usuarioServiceConfig.saltRounds);
      }

      const usuarioRecord = {
        nome: sanitizeText(usuarioData.nome),
        email: emailClean,
        senha: hashedPassword,
        telefone: usuarioData.telefone ? cleanPhoneNumber(usuarioData.telefone) : null,
        celular: usuarioData.celular ? cleanPhoneNumber(usuarioData.celular) : null,
        permissoes_id: usuarioData.permissoes_id || USER_PERMISSIONS.VIEWER,
        situacao: usuarioData.situacao !== undefined ? usuarioData.situacao : 1,
        dataCadastro: currentDateTime.split(' ')[0], // Apenas a data
        cep: usuarioData.cep || '00000-000',
        cpf: usuarioData.cpf || '000.000.000-00',
      };

      const [result] = await transaction.execute(`
        INSERT INTO ${this.tableName} 
        (nome, email, senha, telefone, celular, permissoes_id, situacao, dataCadastro, cep, cpf)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        usuarioRecord.nome,
        usuarioRecord.email,
        usuarioRecord.senha,
        usuarioRecord.telefone,
        usuarioRecord.celular,
        usuarioRecord.permissoes_id,
        usuarioRecord.situacao,
        usuarioRecord.dataCadastro,
        usuarioRecord.cep,
        usuarioRecord.cpf,
      ]);

      const novoUsuario = {
        idUsuarios: result.insertId,
        ...usuarioRecord,
      };

      // Remove senha do retorno
      delete novoUsuario.senha;

      await transaction.commit();

      // Invalida caches relacionados
      await this.invalidateUsuarioCache(null, emailClean, usuarioRecord.permissoes_id);

      logDatabaseOperation('createUsuario', 'success', {
        usuarioId: novoUsuario.idUsuarios,
        nome: novoUsuario.nome,
        email: emailClean,
        permissoes_id: usuarioRecord.permissoes_id,
      });

      return novoUsuario;

    } catch (error) {
      await transaction.rollback();
      
      if (error instanceof ValidationError) {
        throw error;
      }
      
      logError(error, { 
        context: 'Create usuario',
        nome: usuarioData?.nome,
        email: usuarioData?.email,
      });
      
      throw new DatabaseError('Erro ao criar usuário');
    }
  }

  /**
   * Atualiza um usuário existente
   * @param {number} usuarioId ID do usuário
   * @param {object} updateData Dados para atualização
   * @returns {Promise<boolean>}
   */
  async updateUsuario(usuarioId, updateData) {
    const transaction = await dbManager.beginTransaction();
    
    try {
      // Verifica se o usuário existe
      const existingUsuario = await this.getUsuarioById(usuarioId);
      if (!existingUsuario) {
        throw new NotFoundError(`Usuário ${usuarioId} não encontrado`);
      }

      // Valida dados de atualização
      const allowedFields = ['nome', 'email', 'senha', 'telefone', 'celular', 'permissoes_id', 'situacao'];
      const filteredData = {};

      for (const key of Object.keys(updateData)) {
        if (allowedFields.includes(key) && updateData[key] !== undefined) {
          if (key === 'email') {
            // Valida email
            const emailValidation = validateData(updateData[key], emailSchema);
            if (!emailValidation.isValid) {
              throw new ValidationError('Email inválido', emailValidation.errors);
            }
            filteredData[key] = sanitizeText(updateData[key]).toLowerCase();
          } else if (key === 'senha') {
            // Hash da nova senha
            filteredData[key] = await bcrypt.hash(updateData[key], usuarioServiceConfig.saltRounds);
          } else if (key === 'telefone' || key === 'celular') {
            filteredData[key] = updateData[key] ? cleanPhoneNumber(updateData[key]) : null;
          } else if (typeof updateData[key] === 'string') {
            filteredData[key] = sanitizeText(updateData[key]);
          } else {
            filteredData[key] = updateData[key];
          }
        }
      }

      if (Object.keys(filteredData).length === 0) {
        logger.warn('No valid fields to update', { usuarioId, updateData });
        return false;
      }

      // Verifica se email já existe em outro usuário
      if (filteredData.email && filteredData.email !== existingUsuario.email) {
        const existingByEmail = await this.getUsuarioByEmail(filteredData.email);
        if (existingByEmail && existingByEmail.idUsuarios !== usuarioId) {
          throw new ValidationError('Já existe outro usuário com este email');
        }
      }

      // Não há campo de timestamp de atualização na tabela usuarios

      // Constrói query dinamicamente
      const fields = Object.keys(filteredData).map(key => `${key} = ?`);
      const values = Object.values(filteredData);
      values.push(usuarioId);

      const updateQuery = `UPDATE ${this.tableName} SET ${fields.join(', ')} WHERE idUsuarios = ?`;
      const [result] = await transaction.execute(updateQuery, values);

      if (result.affectedRows === 0) {
        throw new NotFoundError(`Usuário ${usuarioId} não encontrado para atualização`);
      }

      await transaction.commit();

      // Invalida cache relacionado
      await this.invalidateUsuarioCache(
        usuarioId, 
        existingUsuario.email, 
        existingUsuario.permissoes_id,
        filteredData.email,
        filteredData.permissoes_id
      );

      logDatabaseOperation('updateUsuario', 'success', {
        usuarioId,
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
        context: 'Update usuario',
        usuarioId,
        updateData,
      });
      
      throw new DatabaseError(`Erro ao atualizar usuário ${usuarioId}`);
    }
  }

  /**
   * Lista usuários com paginação e filtros
   * @param {object} options Opções de paginação e filtro
   * @returns {Promise<object>}
   */
  async listUsuarios(options = {}) {
    try {
      const {
        limit = 50,
        offset = 0,
        search = null,
        permissoes_id = null,
        situacao = null,
        orderBy = 'nome',
        orderDirection = 'ASC',
      } = options;

      // Valida parâmetros
      if (limit > usuarioServiceConfig.maxSearchResults) {
        throw new ValidationError(`Limite máximo de ${usuarioServiceConfig.maxSearchResults} registros`);
      }

      let whereClause = '';
      const params = [];
      const conditions = [];

      if (search) {
        const searchTerm = `%${sanitizeText(search)}%`;
        conditions.push('(nome LIKE ? OR email LIKE ?)');
        params.push(searchTerm, searchTerm);
      }

      if (permissoes_id !== null) {
        conditions.push('permissoes_id = ?');
        params.push(permissoes_id);
      }

      if (situacao !== null) {
        conditions.push('situacao = ?');
        params.push(situacao);
      }

      if (conditions.length > 0) {
        whereClause = `WHERE ${conditions.join(' AND ')}`;
      }

      // Query para contar total
      const countQuery = `SELECT COUNT(*) as total FROM ${this.tableName} ${whereClause}`;
      const [countResult] = await dbManager.query(countQuery, params);
      const total = countResult[0].total;

      // Query principal com paginação
      const mainQuery = `
        SELECT idUsuarios, nome, email, telefone, celular, permissoes_id, situacao, dataCadastro
        FROM ${this.tableName} 
        ${whereClause} 
        ORDER BY ${orderBy} ${orderDirection} 
        LIMIT ? OFFSET ?
      `;
      
      params.push(limit, offset);
      const [rows] = await dbManager.query(mainQuery, params);

      logDatabaseOperation('listUsuarios', 'success', {
        total,
        returned: rows.length,
        search,
        permissoes_id,
        situacao,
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
      
      logError(error, { context: 'List usuarios', options });
      throw new DatabaseError('Erro ao listar usuários');
    }
  }

  /**
   * Obtém estatísticas de usuários
   * @returns {Promise<object>}
   */
  async getUsuarioStats() {
    try {
      const statsQuery = `
        SELECT 
          COUNT(*) as total,
          COUNT(CASE WHEN situacao = 1 THEN 1 END) as ativos,
          COUNT(CASE WHEN situacao = 0 THEN 1 END) as inativos,
          COUNT(CASE WHEN permissoes_id = 1 THEN 1 END) as manutencao,
          COUNT(CASE WHEN permissoes_id = 2 THEN 1 END) as admin,
          COUNT(CASE WHEN DATE(dataCadastro) = CURDATE() THEN 1 END) as criados_hoje,
          COUNT(CASE WHEN DATE(dataCadastro) >= DATE_SUB(CURDATE(), INTERVAL 7 DAY) THEN 1 END) as criados_semana,
          COUNT(CASE WHEN DATE(dataCadastro) >= DATE_SUB(CURDATE(), INTERVAL 30 DAY) THEN 1 END) as criados_mes
        FROM ${this.tableName}
      `;

      const [rows] = await dbManager.query(statsQuery);
      const stats = rows[0];

      return {
        total: parseInt(stats.total),
        ativos: parseInt(stats.ativos),
        inativos: parseInt(stats.inativos),
        por_permissao: {
          manutencao: parseInt(stats.manutencao),
          admin: parseInt(stats.admin),
          outros: parseInt(stats.total) - parseInt(stats.manutencao) - parseInt(stats.admin),
        },
        criados: {
          hoje: parseInt(stats.criados_hoje),
          semana: parseInt(stats.criados_semana),
          mes: parseInt(stats.criados_mes),
        },
      };

    } catch (error) {
      logError(error, { context: 'Get usuario stats' });
      throw new DatabaseError('Erro ao obter estatísticas de usuários');
    }
  }

  /**
   * Verifica se dois números de telefone são equivalentes
   * @param {string} phone1 Primeiro telefone
   * @param {string} phone2 Segundo telefone
   * @returns {boolean}
   */
  phoneNumbersMatch(phone1, phone2) {
    const clean1 = cleanPhoneNumber(phone1);
    const clean2 = cleanPhoneNumber(phone2);
    
    // Verifica match exato
    if (clean1 === clean2) return true;
    
    // Verifica se um termina com o outro (para casos de código de país/área)
    if (clean1.length >= 8 && clean2.length >= 8) {
      const last8_1 = clean1.slice(-8);
      const last8_2 = clean2.slice(-8);
      return last8_1 === last8_2;
    }
    
    return false;
  }

  /**
   * Invalida cache relacionado a usuário
   * @param {number|null} usuarioId ID do usuário
   * @param {string|null} oldEmail Email antigo
   * @param {number|null} oldPermission Permissão antiga
   * @param {string|null} newEmail Email novo
   * @param {number|null} newPermission Permissão nova
   */
  async invalidateUsuarioCache(usuarioId = null, oldEmail = null, oldPermission = null, newEmail = null, newPermission = null) {
    const patterns = ['usuario_stats'];
    
    if (usuarioId) {
      patterns.push(`usuario:${usuarioId}`);
    }
    
    if (oldEmail) {
      patterns.push(`usuario_email:${oldEmail}`);
    }
    
    if (newEmail && newEmail !== oldEmail) {
      patterns.push(`usuario_email:${newEmail}`);
    }
    
    // Invalida cache de manutenção se necessário
    if (oldPermission === usuarioServiceConfig.maintenancePermissionId || 
        newPermission === usuarioServiceConfig.maintenancePermissionId) {
      patterns.push('maintenance_users');
    }
    
    for (const pattern of patterns) {
      await caches.users.delete(pattern);
    }
  }
}

// Instância singleton do serviço
const usuarioService = new UsuarioService();

module.exports = {
  // Métodos principais
  getUsuarioById: (usuarioId) => usuarioService.getUsuarioById(usuarioId),
  getUsuarioByEmail: (email) => usuarioService.getUsuarioByEmail(email),
  getUsuarioByPhoneNumberAndPermission: (phoneNumber, permissionId) => 
    usuarioService.getUsuarioByPhoneNumberAndPermission(phoneNumber, permissionId),
  createUsuario: (usuarioData) => usuarioService.createUsuario(usuarioData),
  updateUsuario: (usuarioId, updateData) => usuarioService.updateUsuario(usuarioId, updateData),
  listUsuarios: (options) => usuarioService.listUsuarios(options),
  
  // Funcionalidades específicas
  getMaintenanceUsers: () => usuarioService.getMaintenanceUsers(),
  getUsuarioStats: () => usuarioService.getUsuarioStats(),
  
  // Constantes
  USER_PERMISSIONS,
};
