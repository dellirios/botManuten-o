// test_os_function.js - Teste da função getOsByStatus
// Script para testar se o erro foi corrigido

require('dotenv').config();
const { getOsByStatus } = require('./src/services/osService');

async function testGetOsByStatus() {
    console.log('🧪 [TEST] Iniciando teste da função getOsByStatus...');
    
    try {
        console.log('🧪 [TEST] Testando busca por status "Aberto"...');
        const osAberto = await getOsByStatus('Aberto');
        console.log('✅ [TEST] Sucesso! Resultado:', {
            quantidade: osAberto.length,
            primeiros3: osAberto.slice(0, 3)
        });
        
        console.log('🧪 [TEST] Testando busca por status "Em Andamento"...');
        const osAndamento = await getOsByStatus('Em Andamento');
        console.log('✅ [TEST] Sucesso! Resultado:', {
            quantidade: osAndamento.length,
            primeiros3: osAndamento.slice(0, 3)
        });
        
        console.log('🧪 [TEST] Testando busca por status "Finalizado"...');
        const osFinalizado = await getOsByStatus('Finalizado');
        console.log('✅ [TEST] Sucesso! Resultado:', {
            quantidade: osFinalizado.length,
            primeiros3: osFinalizado.slice(0, 3)
        });
        
        console.log('🎉 [TEST] Todos os testes passaram! A função está funcionando corretamente.');
        
    } catch (error) {
        console.error('❌ [TEST] Erro durante o teste:', error.message);
        console.error('❌ [TEST] Stack trace:', error.stack);
        process.exit(1);
    }
    
    process.exit(0);
}

// Executa o teste
testGetOsByStatus();