/**
 * Espelho do estado no IndexedDB, gravado com `durability: 'strict'` (vai para o disco ao concluir a transação).
 * O app continua lendo e gravando no localStorage (síncrono, abre na hora), mas o Chrome grava o localStorage em disco
 * com atraso: se o Android matar o app logo depois de um toque, o último passo podia se perder. Cada gravação leva um
 * número de sequência; ao abrir, se o espelho tiver um número maior que o do localStorage, ele é o estado mais novo.
 * Sem IndexedDB (testes de unidade, navegador antigo) tudo aqui vira no-op.
 */

const BANCO = 'ferracine_prod';
const LOJA = 'estado';
const CHAVE = 'v3';

/** Estado gravado: o JSON do AppData e o número da gravação. */
export interface Gravacao {
  seq: number;
  json: string;
}

/** Usa o espelho só se ele for mais novo que o localStorage (o contador do localStorage não chegou ao disco). */
export function espelhoMaisNovo(local: number, espelho: Gravacao | null): espelho is Gravacao {
  return !!espelho && espelho.seq > local && typeof espelho.json === 'string';
}

let banco: Promise<IDBDatabase | null> | null = null;

function abrir(): Promise<IDBDatabase | null> {
  banco ??= new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(BANCO, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(LOJA);
      req.onsuccess = () => {
        // O navegador pode fechar o banco por conta própria (pouco espaço): a próxima gravação abre de novo.
        req.result.onclose = () => {
          banco = null;
          gravando = false;
        };
        resolve(req.result);
      };
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return banco;
}

/** A gravação mais nova ainda não enviada ao banco, e se há uma em andamento. */
let pendente: Gravacao | null = null;
let gravando = false;

/**
 * Grava sem bloquear o app; falha calada (o localStorage continua valendo). Uma transação por vez: o que chega durante
 * a gravação espera, e só o estado mais novo é gravado (digitar depressa não forma fila de estados já superados).
 */
export function gravarEspelho(g: Gravacao): void {
  pendente = g;
  if (gravando) return;
  gravando = true;
  void abrir().then((db) => {
    const proxima = pendente;
    pendente = null;
    const fim = () => {
      gravando = false;
      if (pendente) gravarEspelho(pendente);
    };
    if (!db || !proxima) return fim();
    try {
      const tx = db.transaction(LOJA, 'readwrite', { durability: 'strict' });
      tx.oncomplete = fim;
      tx.onabort = fim; // ex.: cota cheia
      tx.objectStore(LOJA).put(proxima, CHAVE);
    } catch {
      banco = null; // banco fechado: o localStorage continua valendo e a próxima gravação abre de novo
      fim();
    }
  });
}

/** Quanto a abertura do app espera pelo espelho: um IndexedDB travado não pode impedir o app de abrir. */
const ESPERA_MS = 4000;

export function lerEspelho(): Promise<Gravacao | null> {
  const leitura = abrir().then(
    (db) =>
      new Promise<Gravacao | null>((resolve) => {
        if (!db) return resolve(null);
        try {
          const req = db.transaction(LOJA, 'readonly').objectStore(LOJA).get(CHAVE);
          req.onsuccess = () => {
            const v = req.result as Partial<Gravacao> | undefined;
            resolve(v && typeof v.seq === 'number' && typeof v.json === 'string' ? { seq: v.seq, json: v.json } : null);
          };
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      }),
  );
  return Promise.race([leitura, new Promise<null>((resolve) => setTimeout(() => resolve(null), ESPERA_MS))]);
}
