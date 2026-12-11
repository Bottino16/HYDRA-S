#pragma once
// Mapa atual em Config.h, sem atribuições novas. Exige revisão de montagem,
// sensores, calibração, TRES bombas físicas e isolamento pelo responsável técnico.
// Montagem informada: relés D11/D12/D13, duas máximas LOW em D2/D3.
// Pendentes: validação elétrica/polaridades, proteção de boot/reset no D13 e
// comprovação de água na origem B01. Duas máximas não preenchem cinco condições.
// NÃO remover esta barreira sem aprovação específica; não gravar o build de teste.
#error "HYDRA_PHYSICAL_PROFILE_BLOCKED: aprovacao tecnica da montagem pendente"
