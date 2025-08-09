// src/utils/constants.js

const STEPS = {
    INITIAL: 'initial',
    MENU: 'menu',
    ABRIR_OS_ASK_CLIENTE_ID: 'abrir_os_ask_cliente_id',
    ABRIR_OS_ASK_EQUIPAMENTO: 'abrir_os_ask_equipamento',
    ABRIR_OS_ASK_DEFEITO: 'abrir_os_ask_defeito',
    ABRIR_OS_SUMMARY_CONFIRM: 'abrir_os_summary_confirm',

    EXECUTAR_OS_ASK_OS_ID: 'executar_os_ask_os_id', // Gatilho de validação do usuário
    EXECUTAR_OS_ASK_ACTION: 'executar_os_ask_action', // Pergunta se sabe o ID ou quer listar por status
    EXECUTAR_OS_SELECT_STATUS_FROM_LIST: 'executar_os_select_status_from_list', // Selecionar status por número
    EXECUTAR_OS_LIST_BY_STATUS: 'executar_os_list_by_status', // Exibe lista de OS por status
    EXECUTAR_OS_ASK_LAUDO: 'executar_os_ask_laudo', // Pergunta o laudo técnico
    EXECUTAR_OS_ASK_MATERIAL_USED: 'executar_os_ask_material_used', // Pergunta o material usado
    EXECUTAR_OS_ASK_MATERIAL_ORIGIN: 'executar_os_ask_material_origin', // Pergunta a origem do material
    EXECUTAR_OS_ASK_STATUS: 'executar_os_ask_status', // Pergunta o novo status da OS
    EXECUTAR_OS_SUMMARY_CONFIRM: 'executar_os_summary_confirm',

    SERVICO_SEM_OS_ASK_CLIENTE_ID: 'servico_sem_os_ask_cliente_id', // Gatilho de validação do manutencionista
    SERVICO_SEM_OS_SELECT_CLIENT_FROM_LIST: 'servico_sem_os_select_client_from_list', // Selecionar cliente da lista
    SERVICO_SEM_OS_ASK_SERVICO: 'servico_sem_os_ask_servico',
    SERVICO_SEM_OS_ASK_MATERIAL: 'servico_sem_os_ask_material',
    SERVICO_SEM_OS_ASK_RESPONSIBLE: 'servico_sem_os_ask_responsible',
    SERVICO_SEM_OS_SUMMARY_CONFIRM: 'servico_sem_os_summary_confirm',
    COMPLETE: 'complete'
};

const VALID_OS_STATUSES = [
    'Aberto',
    'Em Andamento',
    'Finalizado',
    'Cancelado',
    'Aguardando Peças',
    'Aprovado',
    'Orçamento'
];

module.exports = {
    STEPS,
    VALID_OS_STATUSES,
};