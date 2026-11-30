import type { ServiceType } from './types';

/**
 * Banco de códigos de serviço (POP 006 - Aplicar Metodologia MIP, páginas 21 a 25): tabela de serviços comerciais e
 * tabela de serviços técnicos (as ocorrências). Vai dentro do app (offline): escolhido o tipo na tela da OS, o código
 * digitado preenche "Qual tipo de serviço?". Textos como no documento, agrupados pelo índice (ICI, ICLN...); só
 * foram completadas duas falhas dele: "SECUNDÁIA" (504) e "RET.MEDIDO" (7 e 380).
 */
export const SERVICOS: Record<ServiceType, ReadonlyMap<string, string>> = {
  COMERCIAL: banco({
    // ICI
    30: 'SELAR CAIXA MEDIDOR',
    31: 'TROCAR VISOR DA CAIXA DE MEDICAO',
    33: 'INSPECAO',
    38: 'PREPARAR CROQUIS',
    383: 'INSPEÇÃO DE MEDIÇÃO COM DÉBITO',
    // ICLN
    1: 'LIGACAO NOVA COM INSTALACAO DE MEDIDOR',
    // ICLP
    8: 'LIGACAO PROVISORIA S/ INSTALAR MEDIDOR',
    9: 'LIGACAO PROVISORIA C/ INSTALAC. MEDIDOR',
    10: 'DESLIGAMENTO PROVISORIA SEM RET. MEDIDOR',
    11: 'DESLIGAMENTO PROVISORIA C/ RET. MEDIDOR',
    712: 'LIGAÇÃO TEMPORÁRIA',
    713: 'DESLIGAMENTO DA LIGAÇÃO TEMPORÁRIA',
    // ICMP
    27: 'MARCAR PADRAO',
    // ICOT
    14: 'TESTE DE MEDIDOR',
    25: 'VERIFICACAO LEITURA',
    35: 'TROCAR DISJUNTOR',
    70: 'TROCAR PARA-RAIOS',
    76: 'MANOBRAS',
    77: 'PODA DE ARVORE',
    146: 'APROPRIAÇÃO DE MÃO DE OBRA',
    258: 'VISTORIA DE DANOS ELETRICOS',
    324: 'SUBSTITUIÇÃO DE MEDIÇÃO OBSOLETA',
    325: 'INSPEÇÃO E VISTORIA DE DANOS ELÉTRICOS',
    381: 'COLETA DE LEITURA DE GRUPO A',
    // ICP
    18: 'PADRONIZACAO DE ENTRADA DE SERVICO',
    148: 'AUMENTO DE CARGA',
    149: 'REDUÇÃO DE CARGA',
    // ICR
    2: 'RELIGACAO COM INSTAL. MEDIDOR',
    3: 'RELIGACAO SEM INSTAL. MEDIDOR',
    4: 'RELIGAÇÃO POR SUSPENSÃO INDEVIDA',
    81: 'RELIGACAO DE URGENCIA COM INST. MEDIDOR',
    82: 'RELIGACAO DE URGENCIA SEM INST. MEDIDOR',
    208: 'RELIGACAO JUDICIAL C/ INSTAL. MEDIDOR',
    209: 'RELIGACAO JUDICIAL S/ INSTAL. MEDIDOR',
    // ICRS
    15: 'RETIRAR RAMAL DE SERVICO',
    16: 'EMENDAR RAMAL DE SERVICO',
    17: 'TROCAR RAMAL DE SERVICO',
    122: 'MANUTENÇÃO DO RAMAL DE SERVIÇO',
    // ICSF
    5: 'SUSPENS.FORNEC.FALTA-PGT.SEM RET.MEDIDOR',
    6: 'SUSPENS.FORNEC.FALTA-PGT.COM RET.MEDIDOR',
    32: 'SUSPENSÃO FORNECIM. IMPEDIMENTO LEITURA',
    198: 'INSPEÇÃO DE DESLIGADOS',
    // ICSFP
    7: 'PED.CLIENT. SUSPENS.FORNEC-SEM RET.MEDIDOR',
    380: 'PED.CLIENT. SUSPENS.FORNEC-COM RET.MEDIDOR',
    // ICTRM
    12: 'INSTALACAO DE MEDIDOR',
    13: 'RETIRADA DE MEDIDOR',
    29: 'TROCA DE MEDIDOR PARA AFERICAO',
    39: 'MEDICAO TENSAO CORRENTE CIRC. SECUNDARIO',
    83: 'TROCA DE MEDIDOR',
    // ICV
    709: 'VISTORIA PARA AUMENTO DE CARGA',
    710: 'VISTORIA PARA REDUÇÃO DE CARGA',
    711: 'VISTORIA DE LIGAÇÃO TEMPORÁRIA',
    28: 'VISTORIAR PADRAO',
  }),
  OCORRENCIA: banco({
    // ITFE
    501: 'RV POSTE ABALROADO',
    502: 'RV POSTE ABALROADO SEM FIO PARTIDO',
    503: 'RV CONDUTOR PARTIDO DE MT OU BT',
    504: 'RV FIO PARTIDO NA REDE SECUNDÁRIA',
    505: 'RV RAMAL DE SERVIÇO PARTIDO',
    506: 'RV OBJETO ESTRANHO NA REDE',
    507: 'RV OUTROS',
    508: 'FE FALTA DE ENERGIA',
    509: 'FE FALTA DE FASE',
    513: 'DF CENTELHAMENTO EM CONDUTOR DE MT/BT',
    514: 'DF FIO DANDO FOGO NA REDE SECUNDÁRIA',
    515: 'DF CENTELHAMENTO EM RAMAL DE SERVIÇO',
    516: 'DF CENTEL PROVENIENTE DE ÁRVORE NA REDE',
    517: 'RV CHOQUE EM INSTALAÇÃO',
    518: 'DF FALHA EM RAMAL DE SERVIÇO',
    519: 'DF FALHA EM MEDIDOR',
    520: 'DF FALHA NO QUICK-LAG',
    526: 'OT OUTROS',
    527: 'DF INVERSÃO DE FASE',
    528: 'DF ELO QUEIMADO CHAVE FUSÍVEL RELIGADORA',
    529: 'DF FALHA NO DISJUNTOR',
    530: 'RV INCÊNDIO',
    531: 'RV POSTE INCLINADO OU TOMBADO',
    532: 'FE FALTA DE ENERGIA CLIENTE VIP',
    533: 'FE FALTA DE ENERGIA GERAL',
    536: 'DF TRANSFORMADOR VAZANDO ÓLEO C/ BARULHO',
    539: 'RV CONDUTOR DESNIVELADO/MUITO BAIXO',
    // ITNT
    510: 'NT OSCILAÇÃO DE TENSÃO',
    511: 'NT TENSÃO ALTA',
    512: 'NT TENSÃO BAIXA',
    534: 'NT OSCILAÇÃO DE TENSÃO CLIENTE VIP',
    535: 'NT MUDANÇA DE TAP/FASE - EXCLUSIVO 505',
  }),
};

function banco(tabela: Record<string, string>): ReadonlyMap<string, string> {
  return new Map(Object.entries(tabela));
}

/** Código como a OS guarda: sem espaços e em maiúsculas. */
export function limparCodigo(code: string): string {
  return code.replace(/\s+/g, '').toUpperCase();
}

/** Descrição do código no banco do tipo (espaços e zeros à esquerda não contam); undefined = código fora da tabela. */
export function descricaoServico(type: ServiceType, code: string): string | undefined {
  return SERVICOS[type].get(limparCodigo(code).replace(/^0+/, ''));
}
