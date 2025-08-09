/**
 * @fileoverview Sistema de logging centralizado com Winston
 * @description Configuração de logs estruturados para monitoramento e debugging
 * @author Danilo Guloni
 * @version 2.0.0
 */

const winston = require('winston');
const path = require('path');

/**
 * Configuração dos níveis de log personalizados
 */
const logLevels = {
  error: 0,
  warn: 1,
  info: 2,
  http: 3,
  debug: 4,
};

/**
 * Cores para cada nível de log
 */
const logColors = {
  error: 'red',
  warn: 'yellow',
  info: 'green',
  http: 'magenta',
  debug: 'white',
};

winston.addColors(logColors);

/**
 * Formato personalizado para logs
 */
const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss:ms' }),
  winston.format.colorize({ all: true }),
  winston.format.printf(info => `${info.timestamp} ${info.level}: ${info.message}`),
);

/**
 * Formato para arquivos (sem cores)
 */
const fileFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss:ms' }),
  winston.format.json(),
);

/**
 * Configuração dos transportes
 */
const transports = [
  // Console transport
  new winston.transports.Console({
    format: logFormat,
    level: process.env.LOG_LEVEL || 'info',
  }),
  
  // Arquivo para erros
  new winston.transports.File({
    filename: path.join(__dirname, '../../logs/error.log'),
    level: 'error',
    format: fileFormat,
    maxsize: 5242880, // 5MB
    maxFiles: 5,
  }),
  
  // Arquivo para todos os logs
  new winston.transports.File({
    filename: path.join(__dirname, '../../logs/combined.log'),
    format: fileFormat,
    maxsize: 5242880, // 5MB
    maxFiles: 5,
  }),
];

/**
 * Instância do logger
 */
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  levels: logLevels,
  format: fileFormat,
  transports,
  exitOnError: false,
});

/**
 * Middleware para capturar erros não tratados - configuração mais robusta
 */
try {
  logger.exceptions.handle(
    new winston.transports.File({
      filename: path.join(__dirname, '../../logs/exceptions.log'),
      format: fileFormat,
      handleExceptions: true,
      handleRejections: false, // Evita conflitos
    }),
  );
} catch (error) {
  console.error('Erro ao configurar exception handler:', error.message);
}

/**
 * Captura rejeições de promises não tratadas - versão mais segura
 */
const handleUnhandledRejection = (reason, promise) => {
  try {
    if (logger && typeof logger.error === 'function') {
      logger.error('Unhandled Rejection at:', { promise: promise.toString(), reason: reason.toString() });
    } else {
      console.error('Unhandled Rejection:', reason);
    }
  } catch (logError) {
    console.error('Error logging unhandled rejection:', logError.message);
    console.error('Original rejection:', reason);
  }
};

// Remove listeners existentes para evitar duplicação
process.removeAllListeners('unhandledRejection');
process.on('unhandledRejection', handleUnhandledRejection);

/**
 * Funções auxiliares para logging estruturado
 */
const loggerUtils = {
  /**
   * Log de operação de banco de dados
   */
  logDbOperation: (operation, table, data = {}) => {
    logger.info(`DB Operation: ${operation} on ${table}`, { operation, table, ...data });
  },

  /**
   * Log de mensagem do WhatsApp
   */
  logWhatsAppMessage: (chatId, message, direction = 'received') => {
    logger.info(`WhatsApp ${direction}: ${chatId}`, { chatId, message: message.substring(0, 100), direction });
  },

  /**
   * Log de chamada da API Gemini
   */
  logGeminiCall: (prompt, response, duration) => {
    logger.info('Gemini API call', { 
      promptLength: prompt.length, 
      responseLength: response.length, 
      duration,
    });
  },

  /**
   * Log de operação do Google Sheets
   */
  logSheetsOperation: (operation, sheetName, data = {}) => {
    logger.info(`Sheets Operation: ${operation} on ${sheetName}`, { operation, sheetName, ...data });
  },

  /**
   * Log de erro com contexto
   */
  logError: (error, context = {}) => {
    logger.error(error.message, {
      error: error.stack,
      ...context,
    });
  },

  /**
   * Log de performance
   */
  logPerformance: (operation, duration, metadata = {}) => {
    logger.info(`Performance: ${operation} took ${duration}ms`, { operation, duration, ...metadata });
  },
};

module.exports = {
  logger,
  ...loggerUtils,
};