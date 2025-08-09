/**
 * @fileoverview Sistema de cache otimizado em memória e arquivo
 * @description Cache inteligente com TTL, invalidação automática e persistência
 * @author Danilo Guloni
 * @version 2.0.0
 */

const fs = require('fs').promises;
const path = require('path');
const { logger } = require('./logger');

/**
 * Classe para gerenciamento de cache em memória
 */
class MemoryCache {
  constructor() {
    this.cache = new Map();
    this.timers = new Map();
  }

  /**
   * Define um valor no cache com TTL opcional
   * @param {string} key - Chave do cache
   * @param {*} value - Valor a ser armazenado
   * @param {number} ttl - Time to live em milissegundos (opcional)
   */
  set(key, value, ttl = null) {
    // Remove timer anterior se existir
    if (this.timers.has(key)) {
      clearTimeout(this.timers.get(key));
      this.timers.delete(key);
    }

    // Armazena o valor com timestamp
    this.cache.set(key, {
      value,
      timestamp: Date.now(),
      ttl,
    });

    // Define timer para expiração se TTL foi especificado
    if (ttl) {
      const timer = setTimeout(() => {
        this.delete(key);
      }, ttl);
      this.timers.set(key, timer);
    }

    logger.debug(`Cache set: ${key}`, { ttl });
  }

  /**
   * Obtém um valor do cache
   * @param {string} key - Chave do cache
   * @returns {*} - Valor armazenado ou null se não encontrado/expirado
   */
  get(key) {
    const item = this.cache.get(key);
    
    if (!item) {
      return null;
    }

    // Verifica se expirou
    if (item.ttl && (Date.now() - item.timestamp) > item.ttl) {
      this.delete(key);
      return null;
    }

    logger.debug(`Cache hit: ${key}`);
    return item.value;
  }

  /**
   * Remove um item do cache
   * @param {string} key - Chave do cache
   */
  delete(key) {
    if (this.timers.has(key)) {
      clearTimeout(this.timers.get(key));
      this.timers.delete(key);
    }
    
    const deleted = this.cache.delete(key);
    if (deleted) {
      logger.debug(`Cache deleted: ${key}`);
    }
    return deleted;
  }

  /**
   * Limpa todo o cache
   */
  clear() {
    // Limpa todos os timers
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    
    this.cache.clear();
    this.timers.clear();
    logger.debug('Cache cleared');
  }

  /**
   * Verifica se uma chave existe no cache
   * @param {string} key - Chave do cache
   * @returns {boolean}
   */
  has(key) {
    return this.get(key) !== null;
  }

  /**
   * Obtém estatísticas do cache
   * @returns {Object} - Estatísticas do cache
   */
  getStats() {
    return {
      size: this.cache.size,
      keys: Array.from(this.cache.keys()),
    };
  }
}

/**
 * Classe para cache persistente em arquivo
 */
class FileCache {
  constructor(filePath) {
    this.filePath = filePath;
    this.cache = new Map();
    this.loaded = false;
  }

  /**
   * Carrega o cache do arquivo
   */
  async load() {
    try {
      // Garante que o diretório existe
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      
      const data = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(data);
      
      // Carrega dados válidos (não expirados)
      const now = Date.now();
      for (const [key, item] of Object.entries(parsed)) {
        if (!item.ttl || (now - item.timestamp) <= item.ttl) {
          this.cache.set(key, item);
        }
      }
      
      this.loaded = true;
      logger.debug(`File cache loaded: ${this.filePath}`, { size: this.cache.size });
    } catch (error) {
      if (error.code !== 'ENOENT') {
        logger.error('Error loading file cache:', { error: error.message, filePath: this.filePath });
      }
      this.loaded = true;
    }
  }

  /**
   * Salva o cache no arquivo
   */
  async save() {
    try {
      const data = Object.fromEntries(this.cache);
      await fs.writeFile(this.filePath, JSON.stringify(data, null, 2));
      logger.debug(`File cache saved: ${this.filePath}`);
    } catch (error) {
      logger.error('Error saving file cache:', { error: error.message, filePath: this.filePath });
    }
  }

  /**
   * Define um valor no cache
   */
  async set(key, value, ttl = null) {
    if (!this.loaded) {
      await this.load();
    }

    this.cache.set(key, {
      value,
      timestamp: Date.now(),
      ttl,
    });

    await this.save();
  }

  /**
   * Obtém um valor do cache
   */
  async get(key) {
    if (!this.loaded) {
      await this.load();
    }

    const item = this.cache.get(key);
    
    if (!item) {
      return null;
    }

    // Verifica se expirou
    if (item.ttl && (Date.now() - item.timestamp) > item.ttl) {
      await this.delete(key);
      return null;
    }

    return item.value;
  }

  /**
   * Remove um item do cache
   */
  async delete(key) {
    if (!this.loaded) {
      await this.load();
    }

    const deleted = this.cache.delete(key);
    if (deleted) {
      await this.save();
    }
    return deleted;
  }

  /**
   * Limpa todo o cache
   */
  async clear() {
    this.cache.clear();
    await this.save();
  }
}

/**
 * Cache híbrido que combina memória e arquivo
 */
class HybridCache {
  constructor(filePath, memoryTtl = 5 * 60 * 1000) { // 5 minutos padrão
    this.memoryCache = new MemoryCache();
    this.fileCache = new FileCache(filePath);
    this.memoryTtl = memoryTtl;
  }

  /**
   * Define um valor no cache híbrido
   */
  async set(key, value, ttl = null) {
    // Armazena em memória com TTL menor
    this.memoryCache.set(key, value, this.memoryTtl);
    
    // Armazena em arquivo com TTL original
    await this.fileCache.set(key, value, ttl);
  }

  /**
   * Obtém um valor do cache híbrido
   */
  async get(key) {
    // Tenta primeiro da memória
    let value = this.memoryCache.get(key);
    if (value !== null) {
      return value;
    }

    // Se não encontrou em memória, tenta do arquivo
    value = await this.fileCache.get(key);
    if (value !== null) {
      // Recoloca em memória para próximas consultas
      this.memoryCache.set(key, value, this.memoryTtl);
    }

    return value;
  }

  /**
   * Remove um item do cache híbrido
   */
  async delete(key) {
    this.memoryCache.delete(key);
    return await this.fileCache.delete(key);
  }

  /**
   * Limpa todo o cache híbrido
   */
  async clear() {
    this.memoryCache.clear();
    await this.fileCache.clear();
  }
}

/**
 * Instâncias de cache para diferentes propósitos
 */
const caches = {
  // Cache de usuários (híbrido - dados importantes)
  users: new HybridCache(path.join(__dirname, '../../data/cache/users.json'), 10 * 60 * 1000), // 10 min

  // Cache de clientes (híbrido - dados importantes)
  clients: new HybridCache(path.join(__dirname, '../../data/cache/clients.json'), 15 * 60 * 1000), // 15 min

  // Cache de O.S. (memória - dados temporários)
  orders: new MemoryCache(),

  // Cache de sessões de conversa (memória - dados temporários)
  sessions: new MemoryCache(),

  // Cache de resultados da API Gemini (arquivo - economia de cota)
  gemini: new FileCache(path.join(__dirname, '../../data/cache/gemini.json')),
};

/**
 * Funções utilitárias para cache
 */
const cacheUtils = {
  /**
   * Gera chave de cache baseada em parâmetros
   */
  generateKey: (...params) => {
    return params.map(p => String(p)).join(':');
  },

  /**
   * Wrapper para funções com cache automático
   */
  withCache: (cacheInstance, keyGenerator, ttl = null) => {
    return (fn) => {
      return async (...args) => {
        const key = keyGenerator(...args);
        
        // Tenta obter do cache
        let result = await cacheInstance.get(key);
        if (result !== null) {
          return result;
        }

        // Se não encontrou, executa função e armazena resultado
        result = await fn(...args);
        await cacheInstance.set(key, result, ttl);
        
        return result;
      };
    };
  },

  /**
   * Invalida cache relacionado a um padrão
   */
  invalidatePattern: async (cacheInstance, pattern) => {
    if (cacheInstance instanceof MemoryCache) {
      const keys = Array.from(cacheInstance.cache.keys());
      for (const key of keys) {
        if (key.includes(pattern)) {
          cacheInstance.delete(key);
        }
      }
    }
  },

  /**
   * Limpa todos os caches
   */
  clearAll: async () => {
    await Promise.all([
      caches.users.clear(),
      caches.clients.clear(),
      caches.orders.clear(),
      caches.sessions.clear(),
      caches.gemini.clear(),
    ]);
    logger.info('All caches cleared');
  },

  /**
   * Obtém estatísticas de todos os caches
   */
  getAllStats: () => {
    return {
      users: caches.users.memoryCache.getStats(),
      clients: caches.clients.memoryCache.getStats(),
      orders: caches.orders.getStats(),
      sessions: caches.sessions.getStats(),
    };
  },
};

module.exports = {
  MemoryCache,
  FileCache,
  HybridCache,
  caches,
  ...cacheUtils,
};