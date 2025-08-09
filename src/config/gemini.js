/**
 * @fileoverview Configuração otimizada da API Gemini
 * @description Cliente Gemini com cache, retry, rate limiting e fallback
 * @author Danilo Guloni
 * @version 2.0.0
 */

const { GoogleGenerativeAI } = require('@google/generative-ai');
const { logger, logGeminiCall, logError } = require('../utils/logger');
const { ExternalAPIError, retryWithBackoff } = require('../utils/errorHandler');
const { caches, generateKey } = require('../utils/cache');

/**
 * Configuração da API Gemini
 */
const geminiConfig = {
  apiKey: process.env.GEMINI_API_KEY,
  model: process.env.GEMINI_MODEL || 'gemini-pro',
  maxRetries: parseInt(process.env.GEMINI_MAX_RETRIES) || 3,
  timeout: parseInt(process.env.GEMINI_TIMEOUT) || 30000,
  cacheTtl: parseInt(process.env.GEMINI_CACHE_TTL) || 24 * 60 * 60 * 1000, // 24 horas
};

/**
 * Classe para gerenciamento da API Gemini
 */
class GeminiManager {
  constructor() {
    this.genAI = new GoogleGenerativeAI(geminiConfig.apiKey);
    this.model = this.genAI.getGenerativeModel({ 
      model: geminiConfig.model,
      generationConfig: {
        temperature: 0.7,
        topK: 40,
        topP: 0.95,
        maxOutputTokens: 1024,
      },
      safetySettings: [
        {
          category: 'HARM_CATEGORY_HARASSMENT',
          threshold: 'BLOCK_MEDIUM_AND_ABOVE',
        },
        {
          category: 'HARM_CATEGORY_HATE_SPEECH',
          threshold: 'BLOCK_MEDIUM_AND_ABOVE',
        },
        {
          category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT',
          threshold: 'BLOCK_MEDIUM_AND_ABOVE',
        },
        {
          category: 'HARM_CATEGORY_DANGEROUS_CONTENT',
          threshold: 'BLOCK_MEDIUM_AND_ABOVE',
        },
      ],
    });
    
    this.requestCount = 0;
    this.lastRequestTime = 0;
    this.rateLimitDelay = 1000; // 1 segundo entre requests
  }

  /**
   * Aplica rate limiting
   */
  async applyRateLimit() {
    const now = Date.now();
    const timeSinceLastRequest = now - this.lastRequestTime;
    
    if (timeSinceLastRequest < this.rateLimitDelay) {
      const delay = this.rateLimitDelay - timeSinceLastRequest;
      logger.debug(`Rate limiting: waiting ${delay}ms`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
    
    this.lastRequestTime = Date.now();
    this.requestCount++;
  }

  /**
   * Gera chave de cache para o prompt
   */
  generateCacheKey(prompt, context = '') {
    const hash = require('crypto')
      .createHash('md5')
      .update(prompt + context)
      .digest('hex');
    return generateKey('gemini', hash);
  }

  /**
   * Chama a API Gemini com cache e retry
   */
  async callGemini(prompt, options = {}) {
    const {
      useCache = true,
      context = '',
      maxRetries = geminiConfig.maxRetries,
      timeout = geminiConfig.timeout,
    } = options;

    // Validação do prompt
    if (!prompt || typeof prompt !== 'string' || prompt.trim().length === 0) {
      throw new ExternalAPIError('Prompt inválido ou vazio', 'Gemini', 400);
    }

    if (prompt.length > 30000) {
      throw new ExternalAPIError('Prompt muito longo (máximo 30.000 caracteres)', 'Gemini', 400);
    }

    const cacheKey = this.generateCacheKey(prompt, context);
    
    // Tenta obter do cache primeiro
    if (useCache) {
      try {
        const cachedResult = await caches.gemini.get(cacheKey);
        if (cachedResult) {
          logger.debug('Gemini cache hit', { cacheKey });
          return cachedResult;
        }
      } catch (error) {
        logger.warn('Cache read error:', { error: error.message });
      }
    }

    // Aplica rate limiting
    await this.applyRateLimit();

    // Chama a API com retry
    const startTime = Date.now();
    
    try {
      const result = await retryWithBackoff(async () => {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeout);

        try {
          const response = await this.model.generateContent(prompt);
          clearTimeout(timeoutId);
          
          const text = response.response.text();
          
          if (!text || text.trim().length === 0) {
            throw new ExternalAPIError('Resposta vazia da API Gemini', 'Gemini', 502);
          }
          
          return text;
        } catch (error) {
          clearTimeout(timeoutId);
          
          if (error.name === 'AbortError') {
            throw new ExternalAPIError('Timeout na API Gemini', 'Gemini', 504);
          }
          
          throw error;
        }
      }, maxRetries, 2000);

      const duration = Date.now() - startTime;
      logGeminiCall(prompt, result, duration);

      // Salva no cache se bem-sucedido
      if (useCache) {
        try {
          await caches.gemini.set(cacheKey, result, geminiConfig.cacheTtl);
        } catch (error) {
          logger.warn('Cache write error:', { error: error.message });
        }
      }

      return result;

    } catch (error) {
      const duration = Date.now() - startTime;
      logError(error, { 
        context: 'Gemini API call',
        prompt: prompt.substring(0, 100),
        duration,
        requestCount: this.requestCount,
      });

      // Trata erros específicos da API
      if (error.message?.includes('quota')) {
        throw new ExternalAPIError(
          'Cota da API Gemini excedida. Tente novamente mais tarde.',
          'Gemini',
          429
        );
      }

      if (error.message?.includes('safety')) {
        throw new ExternalAPIError(
          'Conteúdo bloqueado por políticas de segurança',
          'Gemini',
          400
        );
      }

      if (error.message?.includes('invalid')) {
        throw new ExternalAPIError(
          'Prompt inválido para a API Gemini',
          'Gemini',
          400
        );
      }

      // Se já é um ExternalAPIError, re-lança
      if (error instanceof ExternalAPIError) {
        throw error;
      }

      // Erro genérico
      throw new ExternalAPIError(
        'Erro na comunicação com a API Gemini',
        'Gemini',
        502
      );
    }
  }

  /**
   * Corrige texto usando Gemini
   */
  async corrigirTexto(texto, tipo = 'geral') {
    const prompts = {
      geral: `Corrija a gramática, ortografia e pontuação do seguinte texto, mantendo o sentido original. Retorne apenas o texto corrigido, sem explicações:

"${texto}"`,

      equipamento: `Corrija e padronize o nome do seguinte equipamento, mantendo apenas informações técnicas relevantes. Retorne apenas o nome corrigido:

"${texto}"`,

      defeito: `Corrija a gramática e ortografia da seguinte descrição de defeito técnico, mantendo todos os detalhes técnicos. Retorne apenas a descrição corrigida:

"${texto}"`,

      laudo: `Corrija a gramática e ortografia do seguinte laudo técnico, mantendo toda a informação técnica. Retorne apenas o laudo corrigido:

"${texto}"`,

      material: `Corrija e padronize a descrição do seguinte material/peça, mantendo especificações técnicas. Retorne apenas a descrição corrigida:

"${texto}"`,
    };

    const prompt = prompts[tipo] || prompts.geral;
    
    try {
      const resultado = await this.callGemini(prompt, { context: `correção_${tipo}` });
      return resultado.trim();
    } catch (error) {
      logger.warn(`Fallback: correção ${tipo} falhou`, { error: error.message });
      return texto; // Retorna texto original em caso de erro
    }
  }

  /**
   * Gera resumo de texto
   */
  async gerarResumo(texto, maxPalavras = 50) {
    const prompt = `Resuma o seguinte texto em no máximo ${maxPalavras} palavras, mantendo as informações mais importantes:

"${texto}"`;

    try {
      return await this.callGemini(prompt, { context: 'resumo' });
    } catch (error) {
      logger.warn('Fallback: geração de resumo falhou', { error: error.message });
      return texto.substring(0, maxPalavras * 6); // Aproximação de 6 chars por palavra
    }
  }

  /**
   * Classifica urgência de um defeito
   */
  async classificarUrgencia(defeito) {
    const prompt = `Classifique a urgência do seguinte defeito em uma escala de 1 a 5 (1=baixa, 5=crítica) e justifique brevemente:

"${defeito}"

Responda no formato: "Urgência: X - Justificativa"`;

    try {
      return await this.callGemini(prompt, { context: 'urgencia' });
    } catch (error) {
      logger.warn('Fallback: classificação de urgência falhou', { error: error.message });
      return 'Urgência: 3 - Classificação automática indisponível';
    }
  }

  /**
   * Obtém estatísticas de uso
   */
  getStats() {
    return {
      requestCount: this.requestCount,
      lastRequestTime: this.lastRequestTime,
      model: geminiConfig.model,
      cacheEnabled: true,
    };
  }

  /**
   * Limpa cache do Gemini
   */
  async clearCache() {
    await caches.gemini.clear();
    logger.info('Gemini cache cleared');
  }
}

// Instância singleton do gerenciador Gemini
const geminiManager = new GeminiManager();

module.exports = {
  callGemini: (prompt, options) => geminiManager.callGemini(prompt, options),
  corrigirTexto: (texto, tipo) => geminiManager.corrigirTexto(texto, tipo),
  gerarResumo: (texto, maxPalavras) => geminiManager.gerarResumo(texto, maxPalavras),
  classificarUrgencia: (defeito) => geminiManager.classificarUrgencia(defeito),
  getStats: () => geminiManager.getStats(),
  clearCache: () => geminiManager.clearCache(),
};