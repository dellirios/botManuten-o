const db = require('./src/config/db');

async function checkTable() {
  try {
    console.log('🔍 Verificando estrutura da tabela usuarios...');
    
    // Verifica se a tabela existe
    const [tables] = await db.query("SHOW TABLES LIKE 'usuarios'");
    console.log('📋 Tabelas encontradas:', tables);
    
    if (tables.length > 0) {
      // Mostra a estrutura da tabela
      const [structure] = await db.query("DESCRIBE usuarios");
      console.log('🏗️ Estrutura da tabela usuarios:');
      console.table(structure);
    } else {
      console.log('❌ Tabela usuarios não encontrada');
      
      // Lista todas as tabelas
      const [allTables] = await db.query("SHOW TABLES");
      console.log('📋 Todas as tabelas no banco:');
      console.table(allTables);
    }
    
    process.exit(0);
  } catch (error) {
    console.error('❌ Erro:', error.message);
    process.exit(1);
  }
}

checkTable();