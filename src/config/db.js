/**
 * @fileoverview Configuração otimizada do banco de dados MySQL
 * @description Pool de conexões com retry automático, health check e monitoramento
 * @author Danilo Guloni
 * @version 2.0.0
 */

const mysql = require('mysql2/promise');
const { logger, logDbOperation, logError } = require('../utils/logger');
const { DatabaseError, retryWithBackoff } = require('../utils/errorHandler');

/**
 * Configuração do pool de conexões
 */
const dbConfig = {
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  port: process.env.DB_PORT || 3306,
  
  // Configurações do pool
  waitForConnections: true,
  connectionLimit: parseInt(process.env.DB_CONNECTION_LIMIT) || 10,
  queueLimit: 0,
  
  // Configurações de charset
  charset: 'utf8mb4',
  
  // Configurações SSL se necessário
  ssl: process.env.DB_SSL === 'true' ? {
    rejectUnauthorized: false
  } : false,
  
  // Configurações de timezone
  timezone: '+00:00',
  
  // Configurações de performance
  supportBigNumbers: true,
  bigNumberStrings: true,
  dateStrings: false,
  
  // Configurações de pool específicas do MySQL2
  idleTimeout: 300000, // 5 minutos
  maxIdle: 5,
};

/**
 * Classe para gerenciamento do pool de conexões
 */
class DatabaseManager {
  constructor() {
    this.pool = null;
    this.isConnected = false;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 5;
    this.healthCheckInterval = null;
    
    // Só inicializa se não estiver em modo de desenvolvimento
    if (process.env.SKIP_DATABASE !== 'true') {
      this.init();
    } else {
      logger.warn('Database initialization skipped (development mode)');
    }
  }

  /**
   * Inicializa o pool de conexões
   */
  init() {
    try {
      this.pool = mysql.createPool(dbConfig);
      this.setupEventListeners();
      this.startHealthCheck();
      logger.info('Database pool initialized successfully');
    } catch (error) {
      logError(error, { context: 'Database initialization' });
      throw new DatabaseError('Falha ao inicializar conexão com banco de dados');
    }
  }

  /**
   * Configura listeners de eventos do pool
   */
  setupEventListeners() {
    this.pool.on('connection', (connection) => {
      logger.info(`New database connection established: ${connection.threadId}`);
      this.isConnected = true;
      this.reconnectAttempts = 0;
    });

    this.pool.on('error', (error) => {
      logError(error, { context: 'Database pool error' });
      this.isConnected = false;
      
      if (error.code === 'PROTOCOL_CONNECTION_LOST') {
        this.handleDisconnection();
      }
    });
  }

  /**
   * Trata desconexões do banco
   */
  async handleDisconnection() {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      logger.error('Max reconnection attempts reached');
      return;
    }

    this.reconnectAttempts++;
    logger.warn(`Attempting to reconnect to database (attempt ${this.reconnectAttempts})`);

    try {
      await this.reconnect();
    } catch (error) {
      logError(error, { context: 'Database reconnection', attempt: this.reconnectAttempts });
      
      // Retry com backoff exponencial
      setTimeout(() => {
        this.handleDisconnection();
      }, Math.pow(2, this.reconnectAttempts) * 1000);
    }
  }

  /**
   * Reconecta ao banco de dados
   */
  async reconnect() {
    if (this.pool) {
      await this.pool.end();
    }
    
    this.pool = mysql.createPool(dbConfig);
    this.setupEventListeners();
    
    // Testa a conexão
    await this.healthCheck();
    logger.info('Database reconnected successfully');
  }

  /**
   * Executa health check do banco
   */
  async healthCheck() {
    // Modo de desenvolvimento - simula health check bem-sucedido
    if (process.env.SKIP_DATABASE === 'true') {
      logger.info('Database health check skipped (development mode)');
      this.isConnected = true;
      return {
        status: 'healthy (mocked)',
        duration: 1,
        serverTime: new Date().toISOString(),
      };
    }
    
    try {
      const startTime = Date.now();
      logger.info('Executing database health check...', {
        host: dbConfig.host,
        database: dbConfig.database,
        user: dbConfig.user
      });
      
      const [rows] = await this.pool.execute('SELECT 1 as health_check, NOW() as server_time');
      const duration = Date.now() - startTime;
      
      this.isConnected = true;
      logger.info('Database health check successful', { duration, serverTime: rows[0].server_time });
      
      return {
        status: 'healthy',
        duration,
        serverTime: rows[0].server_time,
      };
    } catch (error) {
      this.isConnected = false;
      console.error('💥 [DB] Database health check failed:', {
        error: error.message,
        code: error.code,
        errno: error.errno,
        sqlState: error.sqlState,
        host: dbConfig.host,
        database: dbConfig.database,
        stack: error.stack
      });
      logger.error('Database health check failed', {
        error: error.message,
        code: error.code,
        errno: error.errno,
        sqlState: error.sqlState,
        host: dbConfig.host,
        database: dbConfig.database
      });
      logError(error, { context: 'Database health check' });
      throw new DatabaseError(`Health check falhou: ${error.message}`);
    }
  }

  /**
   * Inicia health check periódico
   */
  startHealthCheck() {
    // Health check a cada 5 minutos (menos agressivo)
    this.healthCheckInterval = setInterval(async () => {
      try {
        await this.healthCheck();
      } catch (error) {
        // Health check falhou, tenta reconectar
        await this.handleDisconnection();
      }
    }, 5 * 60 * 1000);
  }

  /**
   * Para health check periódico
   */
  stopHealthCheck() {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
      this.healthCheckInterval = null;
    }
  }

  /**
   * Executa query com retry automático
   */
  async execute(sql, params = []) {
    return retryWithBackoff(async () => {
      const startTime = Date.now();
      
      try {
        const result = await this.pool.execute(sql, params);
        const duration = Date.now() - startTime;
        
        logDbOperation('EXECUTE', 'query', { 
          sql: sql.substring(0, 100) + (sql.length > 100 ? '...' : ''),
          duration,
          affectedRows: result[0]?.affectedRows || 0,
        });
        
        return result;
      } catch (error) {
        logError(error, { 
          context: 'Database execute',
          sql: sql.substring(0, 100),
          params: params.length,
        });
        throw error;
      }
    }, 3, 1000);
  }

  /**
   * Executa query simples com retry automático
   */
  async query(sql, params = []) {
    return retryWithBackoff(async () => {
      const startTime = Date.now();
      
      try {
        const result = await this.pool.query(sql, params);
        const duration = Date.now() - startTime;
        
        logDbOperation('QUERY', 'query', { 
          sql: sql.substring(0, 100) + (sql.length > 100 ? '...' : ''),
          duration,
          rows: result[0]?.length || 0,
        });
        
        return result;
      } catch (error) {
        logError(error, { 
          context: 'Database query',
          sql: sql.substring(0, 100),
          params: params.length,
        });
        throw error;
      }
    }, 3, 1000);
  }

  /**
   * Inicia transação
   */
  async beginTransaction() {
    const connection = await this.pool.getConnection();
    await connection.beginTransaction();
    
    logDbOperation('BEGIN', 'transaction');
    
    return {
      connection,
      commit: async () => {
        await connection.commit();
        connection.release();
        logDbOperation('COMMIT', 'transaction');
      },
      rollback: async () => {
        await connection.rollback();
        connection.release();
        logDbOperation('ROLLBACK', 'transaction');
      },
      execute: async (sql, params) => {
        return await connection.execute(sql, params);
      },
    };
  }

  /**
   * Obtém estatísticas do pool
   */
  getPoolStats() {
    return {
      isConnected: this.isConnected,
      reconnectAttempts: this.reconnectAttempts,
      config: {
        connectionLimit: dbConfig.connectionLimit,
        host: dbConfig.host,
        database: dbConfig.database,
      },
    };
  }

  /**
   * Fecha todas as conexões
   */
  async close() {
    this.stopHealthCheck();
    
    if (this.pool) {
      await this.pool.end();
      logger.info('Database pool closed');
    }
  }
}

// Instância singleton do gerenciador de banco
const dbManager = new DatabaseManager();

/**
 * Função de compatibilidade para conectar ao banco
 * @deprecated Use dbManager.healthCheck() diretamente
 */
async function connectToDatabase() {
  return await dbManager.healthCheck();
}

// Graceful shutdown
process.on('SIGINT', async () => {
  logger.info('Received SIGINT, closing database connections...');
  await dbManager.close();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  logger.info('Received SIGTERM, closing database connections...');
  await dbManager.close();
  process.exit(0);
});

module.exports = dbManager;
module.exports.connectToDatabase = connectToDatabase;