/**
 * @fileoverview Sistema de tratamento de erros centralizado
 * @description Classes e funções para tratamento padronizado de erros
 * @author Danilo Guloni
 * @version 2.0.0
 */

const { logger } = require('./logger');

/**
 * Classe base para erros customizados
 */
class AppError extends Error {
  constructor(message, statusCode = 500, isOperational = true) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    this.timestamp = new Date().toISOString();
    
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * Erro de validação
 */
class ValidationError extends AppError {
  constructor(message, errors = []) {
    super(message, 400);
    this.name = 'ValidationError';
    this.errors = errors;
  }
}

/**
 * Erro de banco de dados
 */
class DatabaseError extends AppError {
  constructor(message, originalError = null) {
    super(message, 500);
    this.name = 'DatabaseError';
    this.originalError = originalError;
  }
}

/**
 * Erro de API externa
 */
class ExternalAPIError extends AppError {
  constructor(message, service, statusCode = 502) {
    super(message, statusCode);
    this.name = 'ExternalAPIError';
    this.service = service;
  }
}

/**
 * Erro de autorização
 */
class AuthorizationError extends AppError {
  constructor(message = 'Acesso negado') {
    super(message, 403);
    this.name = 'AuthorizationError';
  }
}

/**
 * Erro de recurso não encontrado
 */
class NotFoundError extends AppError {
  constructor(resource = 'Recurso') {
    super(`${resource} não encontrado`, 404);
    this.name = 'NotFoundError';
  }
}

/**
 * Erro de rate limiting
 */
class RateLimitError extends AppError {
  constructor(message = 'Muitas tentativas. Tente novamente mais tarde.') {
    super(message, 429);
    this.name = 'RateLimitError';
  }
}

/**
 * Mapeamento de códigos de erro do MySQL
 */
const mysqlErrorCodes = {
  'ER_DUP_ENTRY': 'Registro duplicado',
  'ER_NO_REFERENCED_ROW_2': 'Referência inválida',
  'ER_ROW_IS_REFERENCED_2': 'Não é possível excluir - registro em uso',
  'ER_PARSE_ERROR': 'Erro de sintaxe SQL',
  'ER_ACCESS_DENIED_ERROR': 'Acesso negado ao banco de dados',
  'ER_BAD_DB_ERROR': 'Banco de dados não encontrado',
  'ER_TABLE_EXISTS_ERROR': 'Tabela já existe',
  'ER_BAD_TABLE_ERROR': 'Tabela não encontrada',
  'ER_NON_UNIQ_ERROR': 'Coluna ambígua',
  'ER_BAD_FIELD_ERROR': 'Campo desconhecido',
  'ER_WRONG_VALUE_COUNT_ON_ROW': 'Número incorreto de valores',
  'ER_DATA_TOO_LONG': 'Dados muito longos para o campo',
  'ER_TRUNCATED_WRONG_VALUE': 'Valor truncado incorretamente',
  'ECONNREFUSED': 'Conexão com banco de dados recusada',
  'ETIMEDOUT': 'Timeout na conexão com banco de dados',
  'ENOTFOUND': 'Servidor de banco de dados não encontrado',
};

/**
 * Função para tratar erros do MySQL
 */
const handleMySQLError = (error) => {
  const errorCode = error.code || error.errno;
  const message = mysqlErrorCodes[errorCode] || 'Erro interno do banco de dados';
  
  logger.error('MySQL Error:', {
    code: errorCode,
    message: error.message,
    sql: error.sql,
    stack: error.stack,
  });
  
  return new DatabaseError(message, error);
};

/**
 * Função para tratar erros da API Gemini
 */
const handleGeminiError = (error) => {
  let message = 'Erro na API de IA';
  let statusCode = 502;
  
  if (error.message?.includes('quota')) {
    message = 'Cota da API de IA excedida. Tente novamente mais tarde.';
    statusCode = 429;
  } else if (error.message?.includes('safety')) {
    message = 'Conteúdo bloqueado por políticas de segurança';
    statusCode = 400;
  } else if (error.message?.includes('timeout')) {
    message = 'Timeout na API de IA';
    statusCode = 504;
  }
  
  logger.error('Gemini API Error:', {
    message: error.message,
    stack: error.stack,
  });
  
  return new ExternalAPIError(message, 'Gemini', statusCode);
};

/**
 * Função para tratar erros do Google Sheets
 */
const handleSheetsError = (error) => {
  let message = 'Erro na API do Google Sheets';
  
  if (error.message?.includes('quota')) {
    message = 'Cota da API do Google Sheets excedida';
  } else if (error.message?.includes('permission')) {
    message = 'Permissão negada para acessar a planilha';
  } else if (error.message?.includes('not found')) {
    message = 'Planilha não encontrada';
  }
  
  logger.error('Google Sheets Error:', {
    message: error.message,
    stack: error.stack,
  });
  
  return new ExternalAPIError(message, 'Google Sheets');
};

/**
 * Função para tratar erros do WhatsApp
 */
const handleWhatsAppError = (error) => {
  let message = 'Erro no WhatsApp';
  
  if (error.message?.includes('rate limit')) {
    message = 'Limite de mensagens do WhatsApp excedido';
  } else if (error.message?.includes('disconnected')) {
    message = 'WhatsApp desconectado';
  } else if (error.message?.includes('invalid number')) {
    message = 'Número de WhatsApp inválido';
  }
  
  logger.error('WhatsApp Error:', {
    message: error.message,
    stack: error.stack,
  });
  
  return new ExternalAPIError(message, 'WhatsApp');
};

/**
 * Função principal para tratamento de erros
 */
const handleError = (error, context = {}) => {
  // Log do erro original
  logger.error('Error occurred:', {
    message: error.message,
    stack: error.stack,
    context,
  });
  
  // Se já é um erro customizado, retorna como está
  if (error instanceof AppError) {
    return error;
  }
  
  // Trata erros específicos por tipo
  if (error.code && (error.code.startsWith('ER_') || ['ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND'].includes(error.code))) {
    return handleMySQLError(error);
  }
  
  if (error.message?.includes('Gemini') || error.message?.includes('generative')) {
    return handleGeminiError(error);
  }
  
  if (error.message?.includes('sheets') || error.message?.includes('googleapis')) {
    return handleSheetsError(error);
  }
  
  if (error.message?.includes('whatsapp') || error.message?.includes('WAWebJS')) {
    return handleWhatsAppError(error);
  }
  
  // Erro genérico
  return new AppError('Erro interno do servidor', 500, false);
};

/**
 * Wrapper para funções assíncronas com tratamento de erro
 */
const asyncHandler = (fn) => {
  return async (...args) => {
    try {
      return await fn(...args);
    } catch (error) {
      throw handleError(error);
    }
  };
};

/**
 * Função para retry com backoff exponencial
 */
const retryWithBackoff = async (fn, maxRetries = 3, baseDelay = 1000) => {
  let lastError;
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      
      // Se é um erro operacional que não deve ser retentado
      if (error instanceof AppError && !error.isOperational) {
        throw error;
      }
      
      // Se é a última tentativa
      if (attempt === maxRetries) {
        throw handleError(lastError);
      }
      
      // Calcula delay com backoff exponencial
      const delay = baseDelay * Math.pow(2, attempt - 1);
      logger.warn(`Attempt ${attempt} failed, retrying in ${delay}ms:`, {
        error: error.message,
        attempt,
        maxRetries,
      });
      
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  
  throw handleError(lastError);
};

/**
 * Função para criar mensagem de erro amigável para o usuário
 */
const createUserFriendlyMessage = (error) => {
  if (error instanceof ValidationError) {
    return `❌ *Dados inválidos:*\n${error.errors.join('\n')}`;
  }
  
  if (error instanceof AuthorizationError) {
    return '❌ *Acesso negado.* Você não tem permissão para esta operação.';
  }
  
  if (error instanceof NotFoundError) {
    return `❌ *${error.message}*`;
  }
  
  if (error instanceof RateLimitError) {
    return '❌ *Muitas tentativas.* Aguarde um momento antes de tentar novamente.';
  }
  
  if (error instanceof ExternalAPIError) {
    if (error.service === 'Gemini') {
      return '❌ *Serviço de IA temporariamente indisponível.* Tente novamente em alguns minutos.';
    }
    if (error.service === 'Google Sheets') {
      return '❌ *Erro ao acessar planilha.* Verifique as permissões.';
    }
    if (error.service === 'WhatsApp') {
      return '❌ *Erro no WhatsApp.* Verifique sua conexão.';
    }
  }
  
  if (error instanceof DatabaseError) {
    return '❌ *Erro interno.* Nossa equipe foi notificada.';
  }
  
  // Erro genérico
  return '❌ *Ops! Algo deu errado.* Tente novamente ou entre em contato com o suporte.';
};

module.exports = {
  AppError,
  ValidationError,
  DatabaseError,
  ExternalAPIError,
  AuthorizationError,
  NotFoundError,
  RateLimitError,
  handleError,
  asyncHandler,
  retryWithBackoff,
  createUserFriendlyMessage,
};