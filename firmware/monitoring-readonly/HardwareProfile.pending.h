#pragma once
// MON-HW-8: ficha de preparação, NÃO é um perfil compilável/gravação autorizado.
// Não fornecer valores presumidos nem apagar esta barreira para testar na placa.
#error "MON_HARDWARE_PROFILE_BLOCKED: pinagem, sensores, EEPROM, origem e tempo fisicos pendentes"

// Preencher SOMENTE após conferência e nova autorização, em revisão própria:
// MON_POCO_TRIG       : PENDENTE (nenhum pino aprovado)
// MON_POCO_ECHO       : PENDENTE (nenhum pino aprovado)
// MON_CAIXA_TRIG      : PENDENTE (A2 legado não comprova conexão real)
// MON_CAIXA_ECHO      : PENDENTE (A1 legado não comprova conexão real)
// MON_DEVICE_ID       : PENDENTE (não reutilizar identidade TEST)
// MON_POCO_ID         : PENDENTE (variante/associação conferidas)
// MON_CAIXA_ID        : PENDENTE (variante/associação conferidas)
// MON_PROVISION_EMPTY_BOOT : NÃO autorizado; não habilitar provisionamento físico.
// EEPROM 0..31        : reserva proposta, NÃO aprovada para a placa/montagem.
// Fonte/schema       : envelope HARDWARE preparado; uso físico ainda bloqueado.
// Âncora temporal    : pendente de limites de latência/deriva e época reais.
// Alimentação/cargas : inspeção de professor/responsável técnico e autorização futura.
// Calibração         : backend por reservatório; não inserir dimensões aqui.
