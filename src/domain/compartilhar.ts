import { umaLinha } from 'kit-campo/texto';
import type { CabecalhoDoTurno, OSDoTurno, TurnoCompartilhado } from 'kit-campo/turno';
import { isVisible, PERGUNTAS } from './catalog';

import type { AppData, OSDraft, ServiceType, ShiftHeader } from './types';

/**
 * O que a Folha empresta às outras ferramentas dentro do hub (kit-campo/turno): a equipe e as OSs do turno, a que
 * está na tela primeiro (Acionamento e Trafo), e o cabeçalho (Apresentação de Equipe). Sem turno, vale o último. Sem DOM.
 */
export function turnoCompartilhado(d: AppData): TurnoCompartilhado {
  const emTela: OSDraft[] = [d.edicao, d.draft].filter((o): o is OSDraft => !!o);
  const salvas = d.ordens.filter((o) => o.id !== d.edicao?.id).sort((a, b) => (a.registradaEm < b.registradaEm ? 1 : -1)); // ISO 8601: comparar o texto basta
  const header = d.header ?? d.lastHeader;
  return {
    equipe: header?.equipe.trim() ?? '',
    oss: [...emTela, ...salvas].flatMap((o) => (o.serviceType ? [osDoTurno(o, o.serviceType)] : [])),
    ...(header ? { cabecalho: cabecalhoDoTurno(header) } : {}),
  };
}

const preenchidos = (...v: string[]) => v.map(umaLinha).filter(Boolean);

function cabecalhoDoTurno(h: ShiftHeader): CabecalhoDoTurno {
  return {
    eletricistas: preenchidos(h.nome1, h.nome2),
    horaInicio: h.horaInicio.trim(),
    horaFim: h.horaFim.trim(),
    viatura: umaLinha(h.viatura),
    bodycams: preenchidos(h.bodycam1, h.bodycam2),
  };
}

const UTM = PERGUNTAS.find((q) => q.id === 'utm')!;

function osDoTurno(o: OSDraft, tipo: ServiceType): OSDoTurno {
  const utm = o.answers.utm;
  return { numero: umaLinha(o.osNumber), tipo, utm: utm?.kind === 'text' && isVisible(UTM, tipo, o.answers) ? umaLinha(utm.value) : '' };
}
