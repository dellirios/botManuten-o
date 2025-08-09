/**
 * @fileoverview Sistema de validação centralizado usando Joi
 * @description Schemas de validação para todas as entradas do sistema
 * @author Danilo Guloni
 * @version 2.0.0
 */

const Joi = require('joi');

/**
 * Schema para validação de dados de O.S.
 */
const osSchema = Joi.object({
  equipamento: Joi.string().min(3).max(255).required().messages({
    'string.min': 'Equipamento deve ter pelo menos 3 caracteres',
    'string.max': 'Equipamento não pode ter mais de 255 caracteres',
    'any.required': 'Equipamento é obrigatório',
  }),
  defeito: Joi.string().min(10).max(1000).required().messages({
    'string.min': 'Descrição do defeito deve ter pelo menos 10 caracteres',
    'string.max': 'Descrição do defeito não pode ter mais de 1000 caracteres',
    'any.required': 'Descrição do defeito é obrigatória',
  }),
  clienteId: Joi.number().integer().positive().required().messages({
    'number.base': 'ID do cliente deve ser um número',
    'number.integer': 'ID do cliente deve ser um número inteiro',
    'number.positive': 'ID do cliente deve ser positivo',
    'any.required': 'ID do cliente é obrigatório',
  }),
  usuarioId: Joi.number().integer().positive().required().messages({
    'number.base': 'ID do usuário deve ser um número',
    'number.integer': 'ID do usuário deve ser um número inteiro',
    'number.positive': 'ID do usuário deve ser positivo',
    'any.required': 'ID do usuário é obrigatório',
  }),
});

/**
 * Schema para validação de execução de O.S.
 */
const osExecutionSchema = Joi.object({
  osId: Joi.number().integer().positive().required().messages({
    'number.base': 'ID da O.S. deve ser um número',
    'number.integer': 'ID da O.S. deve ser um número inteiro',
    'number.positive': 'ID da O.S. deve ser positivo',
    'any.required': 'ID da O.S. é obrigatório',
  }),
  laudoTecnico: Joi.string().min(10).max(2000).required().messages({
    'string.min': 'Laudo técnico deve ter pelo menos 10 caracteres',
    'string.max': 'Laudo técnico não pode ter mais de 2000 caracteres',
    'any.required': 'Laudo técnico é obrigatório',
  }),
  material: Joi.string().max(500).default('Nenhum material usado').messages({
    'string.max': 'Descrição do material não pode ter mais de 500 caracteres',
  }),
  origemMaterial: Joi.string().valid('Estoque', 'Comprado', 'Nenhum material usado ou comprado')
    .default('Nenhum material usado ou comprado').messages({
      'any.only': 'Origem do material deve ser: Estoque, Comprado ou Nenhum material usado ou comprado',
    }),
  status: Joi.string().valid('Aberto', 'Em Andamento', 'Finalizado', 'Cancelado', 'Aguardando Peças', 'Aprovado', 'Orçamento')
    .required().messages({
      'any.only': 'Status deve ser um dos valores válidos',
      'any.required': 'Status é obrigatório',
    }),
  usuarioId: Joi.number().integer().positive().required(),
});

/**
 * Schema para validação de serviço sem O.S.
 */
const serviceWithoutOsSchema = Joi.object({
  clienteId: Joi.number().integer().positive().required(),
  serviceDescription: Joi.string().min(10).max(1000).required().messages({
    'string.min': 'Descrição do serviço deve ter pelo menos 10 caracteres',
    'string.max': 'Descrição do serviço não pode ter mais de 1000 caracteres',
    'any.required': 'Descrição do serviço é obrigatória',
  }),
  material: Joi.string().max(500).default('Nenhum material usado'),
  origemMaterial: Joi.string().valid('Estoque', 'Comprado', 'Nenhum material usado ou comprado')
    .default('Nenhum material usado ou comprado'),
  usuarioId: Joi.number().integer().positive().required(),
});

/**
 * Schema para validação de número de telefone
 */
const phoneSchema = Joi.string().pattern(/^[\d\s\-\(\)\+]+$/).min(8).max(20).messages({
  'string.pattern.base': 'Número de telefone contém caracteres inválidos',
  'string.min': 'Número de telefone deve ter pelo menos 8 dígitos',
  'string.max': 'Número de telefone não pode ter mais de 20 caracteres',
});

/**
 * Schema para validação de ID
 */
const idSchema = Joi.number().integer().positive().messages({
  'number.base': 'ID deve ser um número',
  'number.integer': 'ID deve ser um número inteiro',
  'number.positive': 'ID deve ser positivo',
});

/**
 * Schema para validação de email
 */
const emailSchema = Joi.string().email().max(255).messages({
  'string.email': 'Email deve ter um formato válido',
  'string.max': 'Email não pode ter mais de 255 caracteres',
});

/**
 * Função para validar dados com schema específico
 * @param {Object} data - Dados a serem validados
 * @param {Object} schema - Schema Joi para validação
 * @returns {Object} - Resultado da validação
 */
const validateData = (data, schema) => {
  const { error, value } = schema.validate(data, { 
    abortEarly: false,
    stripUnknown: true,
  });
  
  if (error) {
    const errorMessages = error.details.map(detail => detail.message);
    return {
      isValid: false,
      errors: errorMessages,
      data: null,
    };
  }
  
  return {
    isValid: true,
    errors: [],
    data: value,
  };
};

/**
 * Validadores específicos
 */
const validators = {
  /**
   * Valida dados de criação de O.S.
   */
  validateOsData: (data) => validateData(data, osSchema),

  /**
   * Valida dados de execução de O.S.
   */
  validateOsExecution: (data) => validateData(data, osExecutionSchema),

  /**
   * Valida dados de serviço sem O.S.
   */
  validateServiceWithoutOs: (data) => validateData(data, serviceWithoutOsSchema),

  /**
   * Valida número de telefone
   */
  validatePhone: (phone) => validateData(phone, phoneSchema),

  /**
   * Valida ID
   */
  validateId: (id) => validateData(id, idSchema),

  /**
   * Sanitiza texto removendo caracteres perigosos
   */
  sanitizeText: (text) => {
    if (typeof text !== 'string') return '';
    return text
      .trim()
      .replace(/[<>\"']/g, '') // Remove caracteres HTML perigosos
      .substring(0, 2000); // Limita tamanho
  },

  /**
   * Limpa número de telefone mantendo apenas dígitos
   */
  cleanPhoneNumber: (phone) => {
    if (typeof phone !== 'string') return '';
    return phone.replace(/[^\d]/g, '');
  },

  /**
   * Valida se o status é válido
   */
  isValidStatus: (status) => {
    const validStatuses = ['Aberto', 'Em Andamento', 'Finalizado', 'Cancelado', 'Aguardando Peças', 'Aprovado', 'Orçamento'];
    return validStatuses.includes(status);
  },
};

module.exports = {
  osSchema,
  osExecutionSchema,
  serviceWithoutOsSchema,
  phoneSchema,
  idSchema,
  emailSchema,
  validateData,
  ...validators,
};