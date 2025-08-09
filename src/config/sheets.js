/**
 * @fileoverview Configuração otimizada da API Google Sheets
 * @description Cliente Google Sheets com cache, retry, rate limiting e gestão de quotas
 * @author Danilo Guloni
 * @version 2.0.0
 */

const { google } = require('googleapis');
const path = require('path');
const { logger, logSheetsOperation, logError } = require('../utils/logger');
const { ExternalAPIError, retryWithBackoff } = require('../utils/errorHandler');
const { caches } = require('../utils/cache');

/**
 * Configuração da API Google Sheets
 */
const sheetsConfig = {
  credentialsPath: path.join(__dirname, '../../credentials.json'),
  scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  maxRetries: parseInt(process.env.SHEETS_MAX_RETRIES) || 3,
  timeout: parseInt(process.env.SHEETS_TIMEOUT) || 30000,
  rateLimitDelay: parseInt(process.env.SHEETS_RATE_LIMIT) || 1000, // 1 segundo entre requests
};

/**
 * IDs das planilhas
 */
const SPREADSHEET_IDS = {
  OS: process.env.SPREADSHEET_ID_OS,
  SERVICOS: process.env.SPREADSHEET_ID_SERVICOS,
};

/**
 * Nomes das abas e templates
 */
const SHEET_NAMES = {
  OS_TEMPLATE: process.env.OS_TEMPLATE_SHEET || 'Modelo OS',
  SERVICOS_TEMPLATE: process.env.SERVICOS_TEMPLATE_SHEET || 'Modelo Serviços',
  OS_PREFIX: process.env.OS_SHEET_PREFIX || 'OS_',
  SERVICOS_PREFIX: process.env.SERVICOS_SHEET_PREFIX || 'Servicos_',
};

/**
 * Classe para gerenciamento da API Google Sheets
 */
class SheetsManager {
  constructor() {
    this.client = null;
    this.auth = null;
    this.requestCount = 0;
    this.lastRequestTime = 0;
    this.quotaExceeded = false;
    this.quotaResetTime = null;
    
    // Não inicializa automaticamente - será inicializado quando necessário
    logger.info('SheetsManager instance created - will initialize on demand');
  }

  /**
   * Inicializa o cliente Google Sheets
   */
  async init() {
    try {
      // Verifica se o arquivo de credenciais existe
      const fs = require('fs').promises;
      await fs.access(sheetsConfig.credentialsPath);

      this.auth = new google.auth.GoogleAuth({
        keyFile: sheetsConfig.credentialsPath,
        scopes: sheetsConfig.scopes,
      });

      const authClient = await this.auth.getClient();
      this.client = google.sheets({ 
        version: 'v4', 
        auth: authClient,
        timeout: sheetsConfig.timeout,
      });

      logger.info('Google Sheets client initialized successfully');
    } catch (error) {
      logError(error, { context: 'Google Sheets initialization' });
      throw new ExternalAPIError('Falha ao inicializar cliente Google Sheets', 'Google Sheets');
    }
  }

  /**
   * Aplica rate limiting
   */
  async applyRateLimit() {
    const now = Date.now();
    
    // Verifica se a quota foi excedida
    if (this.quotaExceeded && this.quotaResetTime && now < this.quotaResetTime) {
      const waitTime = this.quotaResetTime - now;
      logger.warn(`Quota exceeded, waiting ${waitTime}ms`);
      await new Promise(resolve => setTimeout(resolve, waitTime));
      this.quotaExceeded = false;
      this.quotaResetTime = null;
    }

    // Rate limiting normal
    const timeSinceLastRequest = now - this.lastRequestTime;
    if (timeSinceLastRequest < sheetsConfig.rateLimitDelay) {
      const delay = sheetsConfig.rateLimitDelay - timeSinceLastRequest;
      logger.debug(`Sheets rate limiting: waiting ${delay}ms`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }

    this.lastRequestTime = Date.now();
    this.requestCount++;
  }

  /**
   * Executa operação com retry e tratamento de erros
   */
  async executeOperation(operation, operationName, ...args) {
    if (!this.client) {
      await this.init();
    }

    await this.applyRateLimit();

    return retryWithBackoff(async () => {
      const startTime = Date.now();
      
      try {
        const result = await operation(...args);
        const duration = Date.now() - startTime;
        
        logSheetsOperation(operationName, 'success', { 
          duration,
          requestCount: this.requestCount,
        });
        
        return result;
      } catch (error) {
        const duration = Date.now() - startTime;
        
        // Trata erros específicos da API
        if (error.code === 429 || error.message?.includes('quota')) {
          this.quotaExceeded = true;
          this.quotaResetTime = Date.now() + (60 * 1000); // 1 minuto
          throw new ExternalAPIError('Quota da API Google Sheets excedida', 'Google Sheets', 429);
        }

        if (error.code === 403) {
          throw new ExternalAPIError('Permissão negada para acessar a planilha', 'Google Sheets', 403);
        }

        if (error.code === 404) {
          throw new ExternalAPIError('Planilha ou aba não encontrada', 'Google Sheets', 404);
        }

        if (error.code === 400) {
          throw new ExternalAPIError('Dados inválidos para a planilha', 'Google Sheets', 400);
        }

        logError(error, { 
          context: `Google Sheets ${operationName}`,
          duration,
          requestCount: this.requestCount,
        });

        throw new ExternalAPIError(
          `Erro na operação ${operationName} do Google Sheets`,
          'Google Sheets',
          error.code || 502
        );
      }
    }, sheetsConfig.maxRetries, 2000);
  }

  /**
   * Obtém dados de uma planilha
   */
  async getSheetData(spreadsheetId, range) {
    const cacheKey = `sheet_data:${spreadsheetId}:${range}`;
    
    // Tenta obter do cache primeiro
    const cachedData = await caches.clients.get(cacheKey);
    if (cachedData) {
      logger.debug('Sheets cache hit', { cacheKey });
      return cachedData;
    }

    const result = await this.executeOperation(
      async () => {
        const response = await this.client.spreadsheets.values.get({
          spreadsheetId,
          range,
        });
        return response.data;
      },
      'getSheetData',
      spreadsheetId,
      range
    );

    // Cache por 5 minutos
    await caches.clients.set(cacheKey, result, 5 * 60 * 1000);
    
    return result;
  }

  /**
   * Adiciona dados a uma planilha
   */
  async appendToSheet(spreadsheetId, range, values) {
    const result = await this.executeOperation(
      async () => {
        const response = await this.client.spreadsheets.values.append({
          spreadsheetId,
          range,
          valueInputOption: 'USER_ENTERED',
          insertDataOption: 'INSERT_ROWS',
          resource: {
            values,
          },
        });
        return response.data;
      },
      'appendToSheet',
      spreadsheetId,
      range,
      values
    );

    // Invalida cache relacionado
    await this.invalidateSheetCache(spreadsheetId);
    
    return result;
  }

  /**
   * Atualiza dados em uma planilha
   */
  async updateSheet(spreadsheetId, range, values) {
    const result = await this.executeOperation(
      async () => {
        const response = await this.client.spreadsheets.values.update({
          spreadsheetId,
          range,
          valueInputOption: 'USER_ENTERED',
          resource: {
            values,
          },
        });
        return response.data;
      },
      'updateSheet',
      spreadsheetId,
      range,
      values
    );

    // Invalida cache relacionado
    await this.invalidateSheetCache(spreadsheetId);
    
    return result;
  }

  /**
   * Cria uma nova aba na planilha
   */
  async createSheet(spreadsheetId, sheetName, templateSheetName = null) {
    return await this.executeOperation(
      async () => {
        const requests = [];

        if (templateSheetName) {
          // Duplica aba template
          const sheetsInfo = await this.client.spreadsheets.get({
            spreadsheetId,
            fields: 'sheets.properties',
          });

          const templateSheet = sheetsInfo.data.sheets.find(
            sheet => sheet.properties.title === templateSheetName
          );

          if (!templateSheet) {
            throw new Error(`Template sheet '${templateSheetName}' not found`);
          }

          requests.push({
            duplicateSheet: {
              sourceSheetId: templateSheet.properties.sheetId,
              newSheetName: sheetName,
            },
          });
        } else {
          // Cria aba vazia
          requests.push({
            addSheet: {
              properties: {
                title: sheetName,
              },
            },
          });
        }

        const response = await this.client.spreadsheets.batchUpdate({
          spreadsheetId,
          resource: {
            requests,
          },
        });

        return response.data;
      },
      'createSheet',
      spreadsheetId,
      sheetName,
      templateSheetName
    );
  }

  /**
   * Lista todas as abas de uma planilha
   */
  async listSheets(spreadsheetId) {
    const cacheKey = `sheet_list:${spreadsheetId}`;
    
    // Tenta obter do cache primeiro
    const cachedData = await caches.clients.get(cacheKey);
    if (cachedData) {
      return cachedData;
    }

    const result = await this.executeOperation(
      async () => {
        const response = await this.client.spreadsheets.get({
          spreadsheetId,
          fields: 'sheets.properties',
        });
        
        return response.data.sheets.map(sheet => ({
          id: sheet.properties.sheetId,
          title: sheet.properties.title,
          index: sheet.properties.index,
        }));
      },
      'listSheets',
      spreadsheetId
    );

    // Cache por 10 minutos
    await caches.clients.set(cacheKey, result, 10 * 60 * 1000);
    
    return result;
  }

  /**
   * Verifica se uma aba existe
   */
  async sheetExists(spreadsheetId, sheetName) {
    try {
      const sheets = await this.listSheets(spreadsheetId);
      return sheets.some(sheet => sheet.title === sheetName);
    } catch (error) {
      logger.warn('Error checking sheet existence:', { error: error.message });
      return false;
    }
  }

  /**
   * Invalida cache relacionado a uma planilha
   */
  async invalidateSheetCache(spreadsheetId) {
    const patterns = [`sheet_data:${spreadsheetId}`, `sheet_list:${spreadsheetId}`];
    
    for (const pattern of patterns) {
      // Implementação simplificada - em produção usar padrão mais sofisticado
      await caches.clients.delete(pattern);
    }
  }

  /**
   * Obtém estatísticas de uso
   */
  getStats() {
    return {
      requestCount: this.requestCount,
      lastRequestTime: this.lastRequestTime,
      quotaExceeded: this.quotaExceeded,
      quotaResetTime: this.quotaResetTime,
      isInitialized: !!this.client,
    };
  }

  /**
   * Reinicializa o cliente
   */
  async reinitialize() {
    this.client = null;
    this.auth = null;
    await this.init();
    logger.info('Google Sheets client reinitialized');
  }
}

// Instância singleton do gerenciador Sheets
const sheetsManager = new SheetsManager();

module.exports = {
  // Métodos principais
  getSheetData: (spreadsheetId, range) => sheetsManager.getSheetData(spreadsheetId, range),
  appendToSheet: (spreadsheetId, range, values) => sheetsManager.appendToSheet(spreadsheetId, range, values),
  updateSheet: (spreadsheetId, range, values) => sheetsManager.updateSheet(spreadsheetId, range, values),
  createSheet: (spreadsheetId, sheetName, templateSheetName) => sheetsManager.createSheet(spreadsheetId, sheetName, templateSheetName),
  listSheets: (spreadsheetId) => sheetsManager.listSheets(spreadsheetId),
  sheetExists: (spreadsheetId, sheetName) => sheetsManager.sheetExists(spreadsheetId, sheetName),
  
  // Utilitários
  invalidateCache: (spreadsheetId) => sheetsManager.invalidateSheetCache(spreadsheetId),
  getStats: () => sheetsManager.getStats(),
  reinitialize: () => sheetsManager.reinitialize(),
  
  // Constantes
  SPREADSHEET_IDS,
  SHEET_NAMES,
};