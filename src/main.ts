import { byId, forceUppercase, h } from 'kit-campo/dom';
import { lerBancoAntigo } from 'kit-campo/banco-antigo';
import { type Gravacao, lerEspelho } from 'kit-campo/espelho';
import { iniciar } from 'kit-campo/iniciar';
import { androidBridge, noHub } from 'kit-campo/platform';
import logo from 'kit-campo/assets/energisa.svg';
import { registerSW } from 'virtual:pwa-register';
import { startApp } from './app';
import { STORAGE_KEY } from './storage';
import './marca.css'; // por último: usa as camadas (@layer) do kit

/** No app separado, o topo leva o logo, o nome e a situação do turno; no hub, só os três botões de toda ferramenta. */
function mostrarMarca(): void {
  const titulo = byId('badge-status').parentElement!.querySelector('h1')!;
  titulo.className = 'text-sm font-extrabold leading-tight text-fg border-l border-fg/15 pl-3';
  const badge = byId('badge-status');
  badge.className = '';
  const selo = h(
    'div',
    { class: 'selo-status hidden sm:flex items-center gap-2 bg-fg/5 border border-fg/10 px-3 py-1.5 rounded-full text-xs font-semibold text-muted' },
    h('span', { class: 'w-2 h-2 rounded-full bg-brand animate-pulse' }),
  );
  badge.before(selo);
  selo.append(badge);
  const marca = h('div', { class: 'flex items-center gap-3 min-w-0 mr-auto' }, h('img', { src: logo, alt: 'Grupo Energisa', class: 'h-9 w-auto shrink-0' }));
  titulo.before(marca);
  marca.append(titulo);
}

/** Até a 1.4.24 o espelho ficava num banco próprio: na primeira abertura depois de atualizar, ele pode ser o mais novo. */
async function espelho(): Promise<Gravacao | null> {
  const [atual, antigo] = await Promise.all([
    lerEspelho(STORAGE_KEY),
    noHub ? null : lerBancoAntigo<Gravacao | undefined>('ferracine_prod', (loja) => loja.get('v3'), 4000).catch(() => null),
  ]);
  return antigo && antigo.seq > (atual?.seq ?? 0) ? antigo : atual;
}

forceUppercase();
if (!noHub) mostrarMarca();
// O espelho é lido antes de o app abrir (e gravar): se for mais novo que o localStorage, é ele que vale.
iniciar(async () => startApp(byId('app'), window.localStorage, await espelho()));

// Só no navegador: guarda o app no aparelho para abrir sem internet e se atualiza sozinho. O que está sendo preenchido
// está salvo, então a recarga da atualização não perde nada. No APK e no hub os arquivos já estão no celular.
if (!androidBridge) registerSW({ immediate: true });
