/**
 * @fileoverview Serviço otimizado para operações com Google Sheets
 * @description Funções para gerenciar planilhas com cache, validação e tratamento de erros
 * @author Danilo Guloni
 * @version 2.0.0
 */

const { 
  getSheetData, 
  appendToSheet, 
  updateSheet, 
  createSheet, 
  listSheets, 
  sheetExists,
  SPREADSHEET_IDS, 
  SHEET_NAMES 
} = require('../config/sheets');
const { getCurrentDateTime, formatDateForSheetName } = require('../utils/dateTime');
const { logger, logSheetsOperation, logError } = require('../utils/logger');
const { ExternalAPIError } = require('../utils/errorHandler');
const { validateData, idSchema } = require('../utils/validators');
const { caches } = require('../utils/cache');

/**
 * Configuração do serviço de planilhas
 */
const sheetsServiceConfig = {
  osDataStartRow: parseInt(process.env.OS_DATA_START_ROW) || 3,
  servicosDataStartRow: parseInt(process.env.SERVICOS_DATA_START_ROW) || 3,
  maxColumns: parseInt(process.env.SHEETS_MAX_COLUMNS) || 26,
  cacheTimeout: parseInt(process.env.SHEETS_CACHE_TIMEOUT) || 300000, // 5 minutos
};

/**
 * Classe para gerenciamento de operações com planilhas
 */
class SheetsService {
  constructor() {
    this.osSpreadsheetId = SPREADSHEET_IDS.OS;
    this.servicosSpreadsheetId = SPREADSHEET_IDS.SERVICOS;
  }

  /**
   * Garante que uma aba existe na planilha
   * @param {string} spreadsheetId ID da planilha
   * @param {string} sheetName Nome da aba
   * @param {string} templateSheetName Nome da aba template
   * @returns {Promise<boolean>}
   */
  async ensureSheet(spreadsheetId, sheetName, templateSheetName = null) {
    try {
      // Verifica se a aba já existe
      const exists = await sheetExists(spreadsheetId, sheetName);
      
      if (exists) {
        logger.debug(`Sheet '${sheetName}' already exists`);
        return true;
      }

      // Cria a aba
      logger.info(`Creating sheet '${sheetName}' from template '${templateSheetName}'`);
      
      await createSheet(spreadsheetId, sheetName, templateSheetName);
      
      logSheetsOperation('ensureSheet', 'success', {
        spreadsheetId,
        sheetName,
        templateSheetName,
      });

      return true;

    } catch (error) {
      logError(error, { 
        context: 'Ensure sheet',
        spreadsheetId,
        sheetName,
        templateSheetName,
      });
      
      throw new ExternalAPIError(
        `Erro ao garantir existência da aba '${sheetName}'`,
        'Google Sheets'
      );
    }
  }

  /**
   * Adiciona uma nova linha à aba especificada
   * @param {string} spreadsheetId ID da planilha
   * @param {string} sheetName Nome da aba
   * @param {Array} rowData Dados da linha
   * @returns {Promise<object>}
   */
  async appendRow(spreadsheetId, sheetName, rowData) {
    console.log(`📊 [SHEETS_SERVICE] → Iniciando appendRow para aba "${sheetName}"`);
    console.log(`📊 [SHEETS_SERVICE] Dados: ${rowData.length} colunas, spreadsheetId: ${spreadsheetId?.substring(0, 10)}...`);
    
    try {
      // Valida dados básicos
      if (!Array.isArray(rowData) || rowData.length === 0) {
        console.error('📊 [SHEETS_SERVICE] ❌ Dados inválidos: não é array ou está vazio');
        throw new Error('Row data must be a non-empty array');
      }
      console.log('📊 [SHEETS_SERVICE] ✅ Validação de dados básicos passou');

      // Garante que a aba existe
      console.log(`📊 [SHEETS_SERVICE] → Verificando se aba "${sheetName}" existe...`);
      await this.ensureSheet(spreadsheetId, sheetName);
      console.log(`📊 [SHEETS_SERVICE] ✅ Aba "${sheetName}" confirmada`);

      const range = `${sheetName}!A:Z`;
      console.log(`📊 [SHEETS_SERVICE] → Inserindo dados no range: ${range}`);
      const result = await appendToSheet(spreadsheetId, range, [rowData]);
      console.log(`📊 [SHEETS_SERVICE] ✅ Dados inseridos com sucesso na planilha`);

      logSheetsOperation('appendRow', 'success', {
        spreadsheetId,
        sheetName,
        rowCount: 1,
        dataLength: rowData.length,
      });
      console.log(`📊 [SHEETS_SERVICE] ✅ appendRow concluído com sucesso para aba "${sheetName}"`);

      return result;

    } catch (error) {
      console.error(`📊 [SHEETS_SERVICE] ❌ ERRO em appendRow para aba "${sheetName}":`, error.message);
      console.error(`📊 [SHEETS_SERVICE] Stack trace:`, error.stack);
      
      logError(error, { 
        context: 'Append row',
        spreadsheetId,
        sheetName,
        rowDataLength: rowData?.length,
      });
      
      throw new ExternalAPIError(
        `Erro ao adicionar linha à aba '${sheetName}'`,
        'Google Sheets'
      );
    }
  }

  /**
   * Obtém todos os IDs de OS existentes na planilha
   * @param {string} sheetName Nome da aba (opcional)
   * @returns {Promise<Array>}
   */
  async getAllOsIdsFromSheet(sheetName = null) {
    try {
      const targetSheet = sheetName || this.getDefaultOsSheetName();
      const range = `${targetSheet}!A${sheetsServiceConfig.osDataStartRow}:A`;
      
      // Tenta obter do cache primeiro
      const cacheKey = `os_ids:${this.osSpreadsheetId}:${targetSheet}`;
      const cachedIds = await caches.orders.get(cacheKey);
      
      if (cachedIds) {
        logger.debug('OS IDs cache hit', { cacheKey });
        return cachedIds;
      }

      const data = await getSheetData(this.osSpreadsheetId, range);
      const values = data.values || [];
      
      const osIds = values
        .map(row => row[0])
        .filter(id => id && typeof id === 'string' && id.trim() !== '');

      // Cache por 5 minutos
      await caches.orders.set(cacheKey, osIds, sheetsServiceConfig.cacheTimeout);

      logSheetsOperation('getAllOsIds', 'success', {
        spreadsheetId: this.osSpreadsheetId,
        sheetName: targetSheet,
        idsFound: osIds.length,
      });

      return osIds;

    } catch (error) {
      logError(error, { 
        context: 'Get all OS IDs',
        sheetName,
      });
      
      throw new ExternalAPIError(
        'Erro ao obter IDs de OS da planilha',
        'Google Sheets'
      );
    }
  }

  /**
   * Atualiza um registro de OS na planilha
   * @param {string} osId ID da OS
   * @param {Array} newData Novos dados
   * @param {string} sheetName Nome da aba (opcional)
   * @returns {Promise<boolean>}
   */
  async updateOsRecordInSheet(osId, newData, sheetName = null) {
    try {
      // Valida ID da OS
      const validation = validateData(osId, idSchema);
      if (!validation.isValid) {
        throw new Error('ID da OS inválido');
      }

      if (!Array.isArray(newData) || newData.length === 0) {
        throw new Error('New data must be a non-empty array');
      }

      const targetSheet = sheetName || this.getDefaultOsSheetName();
      
      // Encontra a linha que contém o ID da OS
      const searchRange = `${targetSheet}!A${sheetsServiceConfig.osDataStartRow}:A`;
      const data = await getSheetData(this.osSpreadsheetId, searchRange);
      const values = data.values || [];

      let targetRow = -1;
      for (let i = 0; i < values.length; i++) {
        if (values[i][0] === osId) {
          targetRow = sheetsServiceConfig.osDataStartRow + i;
          break;
        }
      }

      if (targetRow === -1) {
        logger.warn(`OS ID '${osId}' not found in sheet`, { targetSheet });
        return false;
      }

      // Atualiza a linha
      const endColumn = String.fromCharCode(64 + Math.min(newData.length, sheetsServiceConfig.maxColumns));
      const updateRange = `${targetSheet}!A${targetRow}:${endColumn}${targetRow}`;

      await updateSheet(this.osSpreadsheetId, updateRange, [newData]);

      // Invalida cache relacionado
      await this.invalidateOsCache(targetSheet);

      logSheetsOperation('updateOsRecord', 'success', {
        spreadsheetId: this.osSpreadsheetId,
        sheetName: targetSheet,
        osId,
        targetRow,
        dataLength: newData.length,
      });

      return true;

    } catch (error) {
      logError(error, { 
        context: 'Update OS record',
        osId,
        sheetName,
        newDataLength: newData?.length,
      });
      
      throw new ExternalAPIError(
        `Erro ao atualizar OS '${osId}' na planilha`,
        'Google Sheets'
      );
    }
  }

  /**
   * Registra uma nova OS na planilha
   * @param {object} osData Dados da OS
   * @returns {Promise<object>}
   */
  async registerNewOs(osData) {
    try {
      const sheetName = this.getOsSheetNameByDate(osData.dataAbertura);
      
      // Garante que a aba existe
      await this.ensureSheet(
        this.osSpreadsheetId, 
        sheetName, 
        SHEET_NAMES.OS_TEMPLATE
      );

      const rowData = this.formatOsDataForSheet(osData);
      const result = await this.appendRow(this.osSpreadsheetId, sheetName, rowData);

      // Invalida cache relacionado
      await this.invalidateOsCache(sheetName);

      logSheetsOperation('registerNewOs', 'success', {
        osId: osData.id,
        sheetName,
        spreadsheetId: this.osSpreadsheetId,
      });

      return {
        success: true,
        sheetName,
        rowData,
        result,
      };

    } catch (error) {
      logError(error, { 
        context: 'Register new OS',
        osId: osData?.id,
      });
      
      throw new ExternalAPIError(
        'Erro ao registrar nova OS na planilha',
        'Google Sheets'
      );
    }
  }

  /**
   * Registra um serviço sem OS na planilha
   * @param {object} serviceData Dados do serviço
   * @returns {Promise<object>}
   */
  async registerServiceWithoutOs(serviceData) {
    try {
      const sheetName = this.getServicesSheetNameByDate(serviceData.dataServico);
      
      // Garante que a aba existe
      await this.ensureSheet(
        this.servicosSpreadsheetId, 
        sheetName, 
        SHEET_NAMES.SERVICOS_TEMPLATE
      );

      const rowData = this.formatServiceDataForSheet(serviceData);
      const result = await this.appendRow(this.servicosSpreadsheetId, sheetName, rowData);

      logSheetsOperation('registerServiceWithoutOs', 'success', {
        serviceId: serviceData.id,
        sheetName,
        spreadsheetId: this.servicosSpreadsheetId,
      });

      return {
        success: true,
        sheetName,
        rowData,
        result,
      };

    } catch (error) {
      logError(error, { 
        context: 'Register service without OS',
        serviceId: serviceData?.id,
      });
      
      throw new ExternalAPIError(
        'Erro ao registrar serviço na planilha',
        'Google Sheets'
      );
    }
  }

  /**
   * Obtém estatísticas das planilhas
   * @returns {Promise<object>}
   */
  async getStats() {
    try {
      const osSheets = await listSheets(this.osSpreadsheetId);
      const servicosSheets = await listSheets(this.servicosSpreadsheetId);

      return {
        osSpreadsheet: {
          id: this.osSpreadsheetId,
          sheetsCount: osSheets.length,
          sheets: osSheets.map(s => s.title),
        },
        servicosSpreadsheet: {
          id: this.servicosSpreadsheetId,
          sheetsCount: servicosSheets.length,
          sheets: servicosSheets.map(s => s.title),
        },
      };

    } catch (error) {
      logError(error, { context: 'Get sheets stats' });
      throw new ExternalAPIError('Erro ao obter estatísticas das planilhas', 'Google Sheets');
    }
  }

  /**
   * Formata dados de OS para a planilha
   * @param {object} osData Dados da OS
   * @returns {Array}
   */
  formatOsDataForSheet(osData) {
    const currentDateTime = getCurrentDateTime();
    
    return [
      osData.id || '',
      osData.clienteId || '',
      osData.nomeCliente || '',
      osData.telefoneCliente || '',
      osData.emailCliente || '',
      osData.descricaoProblema || '',
      osData.prioridade || 'Normal',
      osData.status || 'Aberta',
      osData.dataAbertura || currentDateTime,
      osData.dataFechamento || '',
      osData.tecnicoResponsavel || '',
      osData.laudoTecnico || '',
      osData.materialUtilizado || '',
      osData.observacoes || '',
    ];
  }

  /**
   * Formata dados de serviço para a planilha
   * @param {object} serviceData Dados do serviço
   * @returns {Array}
   */
  formatServiceDataForSheet(serviceData) {
    const currentDateTime = getCurrentDateTime();
    
    return [
      serviceData.id || '',
      serviceData.clienteId || '',
      serviceData.nomeCliente || '',
      serviceData.telefoneCliente || '',
      serviceData.emailCliente || '',
      serviceData.descricaoServico || '',
      serviceData.dataServico || currentDateTime,
      serviceData.tecnicoResponsavel || '',
      serviceData.materialUtilizado || '',
      serviceData.valorServico || '',
      serviceData.observacoes || '',
    ];
  }

  /**
   * Obtém nome da aba de OS baseado na data
   * @param {string} date Data no formato ISO
   * @returns {string}
   */
  getOsSheetNameByDate(date = null) {
    const sheetDate = date ? new Date(date) : new Date();
    return `${SHEET_NAMES.OS_PREFIX}${formatDateForSheetName(sheetDate)}`;
  }

  /**
   * Obtém nome da aba de serviços baseado na data
   * @param {string} date Data no formato ISO
   * @returns {string}
   */
  getServicesSheetNameByDate(date = null) {
    const sheetDate = date ? new Date(date) : new Date();
    return `${SHEET_NAMES.SERVICOS_PREFIX}${formatDateForSheetName(sheetDate)}`;
  }

  /**
   * Obtém nome padrão da aba de OS (mês atual)
   * @returns {string}
   */
  getDefaultOsSheetName() {
    return this.getOsSheetNameByDate();
  }

  /**
   * Invalida cache relacionado a OS
   * @param {string} sheetName Nome da aba
   */
  async invalidateOsCache(sheetName) {
    const patterns = [
      `os_ids:${this.osSpreadsheetId}:${sheetName}`,
      `sheet_data:${this.osSpreadsheetId}`,
    ];
    
    for (const pattern of patterns) {
      await caches.orders.delete(pattern);
    }
  }
}

// Instância singleton do serviço
const sheetsService = new SheetsService();

module.exports = {
  // Métodos principais
  ensureSheet: (spreadsheetId, sheetName, templateSheetName) => 
    sheetsService.ensureSheet(spreadsheetId, sheetName, templateSheetName),
  appendRow: (spreadsheetId, sheetName, rowData) => 
    sheetsService.appendRow(spreadsheetId, sheetName, rowData),
  getAllOsIdsFromSheet: (sheetName) => 
    sheetsService.getAllOsIdsFromSheet(sheetName),
  updateOsRecordInSheet: (osId, newData, sheetName) => 
    sheetsService.updateOsRecordInSheet(osId, newData, sheetName),
  
  // Métodos específicos
  registerNewOs: (osData) => sheetsService.registerNewOs(osData),
  registerServiceWithoutOs: (serviceData) => sheetsService.registerServiceWithoutOs(serviceData),
  
  // Utilitários
  getStats: () => sheetsService.getStats(),
  getOsSheetNameByDate: (date) => sheetsService.getOsSheetNameByDate(date),
  getServicesSheetNameByDate: (date) => sheetsService.getServicesSheetNameByDate(date),
  
  // Constantes
  SPREADSHEET_IDS,
  SHEET_NAMES,
};