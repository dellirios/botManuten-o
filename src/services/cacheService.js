// src/services/cacheService.js
const fs = require('fs');
const path = require('path');

// Nome do arquivo de cache conforme solicitado
const CACHE_FILE_PATH = path.join(__dirname, '../../data/manu.json');

/**
 * Salva os dados de usuários em um arquivo JSON.
 * @param {Array<object>} users O array de objetos de usuário a ser salvo.
 */
function saveMaintenanceUsersToCache(users) {
    try {
        // Cria o diretório 'data' se ele não existir
        const dir = path.dirname(CACHE_FILE_PATH);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        
        fs.writeFileSync(CACHE_FILE_PATH, JSON.stringify(users, null, 2), 'utf-8');
        console.log('✅ Dados de usuários da manutenção salvos em manu.json.');
    } catch (error) {
        console.error('❌ Erro ao salvar dados no cache:', error.message);
    }
}

/**
 * Lê os dados de usuários de um arquivo JSON.
 * @returns {Array<object>} O array de objetos de usuário ou um array vazio se houver erro.
 */
function getMaintenanceUsersFromCache() {
    try {
        if (fs.existsSync(CACHE_FILE_PATH)) {
            const data = fs.readFileSync(CACHE_FILE_PATH, 'utf-8');
            return JSON.parse(data);
        }
        return [];
    } catch (error) {
        console.error('❌ Erro ao ler dados do cache:', error.message);
        return [];
    }
}

module.exports = {
    saveMaintenanceUsersToCache,
    getMaintenanceUsersFromCache
};
