import { showToast } from './ui/feedback';

/**
 * Copia `texto` para a área de transferência e avisa. A API moderna precisa de contexto seguro (https, localhost e a
 * WebView do APK); no teste pela rede local cai no `execCommand('copy')` de um campo escondido.
 */
export async function copiarTexto(texto: string, aviso: string): Promise<void> {
  let ok = true;
  try {
    await navigator.clipboard.writeText(texto);
  } catch {
    ok = copiarPorCampo(texto);
  }
  showToast(ok ? aviso : 'Não foi possível copiar.', ok ? 'success' : 'error');
}

function copiarPorCampo(texto: string): boolean {
  const foco = document.activeElement;
  const campo = document.createElement('textarea');
  campo.value = texto;
  campo.setAttribute('readonly', '');
  campo.style.position = 'fixed';
  campo.style.top = '0';
  campo.style.opacity = '0';
  document.body.append(campo);
  campo.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    campo.remove();
    if (foco instanceof HTMLElement) foco.focus({ preventScroll: true });
  }
}
