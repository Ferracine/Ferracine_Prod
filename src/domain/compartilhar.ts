import type { MedicoesOS, OSDoTurno, TurnoCompartilhado } from 'kit-campo/turno';
import { isVisible, PERGUNTAS } from './catalog';
import { umaLinha } from './format';
import type { AppData, OSDraft, ServiceType } from './types';

/**
 * O que a Folha empresta ao Acionamento e ao Trafo dentro do hub (kit-campo/turno): a equipe e as OSs do turno, a que
 * está sendo preenchida primeiro. Sem DOM.
 */
export function turnoCompartilhado(d: AppData): TurnoCompartilhado {
  const emTela: OSDraft[] = [d.edicao, d.draft].filter((o): o is OSDraft => !!o);
  const salvas = [...d.ordens].filter((o) => o.id !== d.edicao?.id).sort((a, b) => b.registradaEm.localeCompare(a.registradaEm));
  return {
    equipe: (d.header ?? d.lastHeader)?.equipe.trim() ?? '',
    oss: [...emTela, ...salvas].flatMap((o) => (o.serviceType ? [osDoTurno(o, o.serviceType)] : [])),
  };
}

const UTM = PERGUNTAS.find((q) => q.id === 'utm')!;

function osDoTurno(o: OSDraft, tipo: ServiceType): OSDoTurno {
  const utm = o.answers.utm;
  // As medidas são do formulário comercial; na ocorrência, o que sobrou de antes da troca de tipo não vale.
  const f = (id: string) => (tipo === 'COMERCIAL' ? umaLinha(o.formulario[id] ?? '') : '');
  const medicoes: MedicoesOS = {
    correntes: { A: f('ia'), B: f('ib'), C: f('ic') },
    neutro: f('in'),
    tensoes: { A: f('van'), B: f('vbn'), C: f('vcn') },
    tensoesFF: { AB: f('vab'), BC: f('vbc'), CA: f('vac') },
  };
  return {
    numero: umaLinha(o.osNumber),
    tipo,
    utm: utm?.kind === 'text' && isVisible(UTM, tipo, o.answers) ? umaLinha(utm.value) : '',
    medicoes,
  };
}
