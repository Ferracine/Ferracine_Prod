import '@fontsource-variable/inter';
import './fonts.css';
import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import { startApp } from './app';
import { lerEspelho } from './espelho';
import { androidBridge } from './platform';
import { initTheme } from './theme';
import { byId, forceUppercase } from './ui/dom';
import { initUpdates } from './update';

forceUppercase();
initTheme(byId('theme-toggle'), byId('estilo-toggle'));
// O espelho é lido antes de o app abrir (e gravar): se for mais novo que o localStorage, é ele que vale.
void lerEspelho().then((espelho) => startApp(byId('app'), window.localStorage, espelho));
initUpdates();
// Pede ao navegador para não apagar os dados do app quando faltar espaço no celular.
void navigator.storage?.persist?.().catch(() => undefined);

// Service worker (só no navegador/PWA): guarda o app no aparelho para abrir sem internet e se atualiza sozinho.
// O estado (inclusive a OS em preenchimento) está salvo, então a recarga da atualização não perde nada.
// No APK os arquivos já estão dentro do pacote: não há o que guardar nem atualizar pela rede.
if (!androidBridge) registerSW({ immediate: true });
