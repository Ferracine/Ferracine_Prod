import { utm } from './domain/utm';
import { androidBridge, type TelaConfiguracao } from 'kit-campo/platform';

export interface Localizacao {
  utm: string;
  /** Raio de erro do GPS, em metros. */
  precisao: number;
}

/** Até aqui (metros) a posição serve na hora; até `ACEITAVEL`, só se não vier melhor no tempo de espera. */
export const PRECISAO_BOA = 15;
const PRECISAO_ACEITAVEL = 100;
/** Sem internet o GPS pode levar dezenas de segundos para achar os satélites. */
const ESPERA_MS = 45_000;

const NAO_PERMITIDA = 'Localização precisa não permitida: libere nas configurações do celular ou digite a UTM.';
const DESLIGADA = 'A localização do celular está desligada: ligue ou digite a UTM.';
const SEM_POSICAO = 'O GPS não achou a posição: confira se a localização está ligada, vá para céu aberto ou digite a UTM.';

/** Falha que se resolve numa tela de configuração do Android (o APK abre). */
export class ErroDeConfiguracao extends Error {
  constructor(mensagem: string, readonly tela: TelaConfiguracao) {
    super(mensagem);
  }
}

/**
 * Posição pelo GPS do aparelho (funciona sem internet; a posição não sai do celular). Espera a leitura ficar boa: a
 * primeira costuma ser a da antena ou do Wi-Fi, com centenas de metros de erro. Rejeita com a mensagem para mostrar, ou
 * com AbortError se `signal` cancelar. No APK, a MainActivity pede a permissão do Android.
 */
export function pegarLocalizacao(signal: AbortSignal): Promise<Localizacao> {
  const geo = navigator.geolocation;
  let prazo: ReturnType<typeof setTimeout> | undefined;
  let escuta: number | undefined;
  return new Promise<Localizacao>((resolve, reject) => {
    if (!geo) return reject(new Error(SEM_POSICAO));
    // Sem isto, a busca só falharia no fim do prazo.
    if (androidBridge && !androidBridge.isLocationEnabled()) return reject(new ErroDeConfiguracao(DESLIGADA, 'location'));
    let melhor: Localizacao | undefined;
    const vencer = () => {
      if (melhor && melhor.precisao <= PRECISAO_ACEITAVEL) resolve(melhor);
      else reject(new Error(melhor ? `GPS impreciso (${melhor.precisao} m): vá para céu aberto e tente de novo, ou digite a UTM.` : SEM_POSICAO));
    };
    const contar = () => {
      clearTimeout(prazo);
      prazo = setTimeout(vencer, ESPERA_MS);
    };
    // Prazo próprio (o `timeout` da API não conta enquanto a permissão não é respondida); respondida, recomeça.
    contar();
    let respondeu = false;
    const resposta = () => {
      if (!respondeu) contar();
      respondeu = true;
    };
    signal.addEventListener('abort', () => reject(new DOMException('cancelado', 'AbortError')));
    escuta = geo.watchPosition(
      ({ coords }) => {
        resposta();
        const precisao = Math.round(coords.accuracy);
        if (!melhor || precisao < melhor.precisao) melhor = { utm: utm(coords.latitude, coords.longitude), precisao };
        if (precisao <= PRECISAO_BOA) resolve(melhor);
      },
      (e) => {
        if (e.code === 1) reject(new ErroDeConfiguracao(NAO_PERMITIDA, 'app'));
        else resposta(); // sem posição agora (código 2 ou 3): pode vir até o prazo
      },
      { enableHighAccuracy: true, maximumAge: 0 },
    );
  }).finally(() => {
    clearTimeout(prazo);
    if (escuta !== undefined) geo.clearWatch(escuta);
  });
}
