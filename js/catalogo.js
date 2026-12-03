// Acesso ao catálogo: um único fetch de data/catalogo.json, memoizado —
// mas só enquanto durar sucesso. Uma carga que falha (erro de rede ou HTTP
// fora da faixa 2xx) não fica memorizada: a próxima chamada busca de novo.
// Chamadas concorrentes, antes da carga terminar, reaproveitam a mesma
// busca em voo. Funciona com 0, 3 ou 60+ discos — nada aqui assume uma
// quantidade.
import { linkProcuraGenerica } from './whatsapp.js';

let _promessa = null;

function carregar() {
  if (!_promessa) {
    _promessa = fetch('data/catalogo.json')
      .then((resp) => {
        if (!resp.ok) throw new Error(`Falha ao carregar catálogo: HTTP ${resp.status}`);
        return resp.json();
      })
      .then((dados) => (Array.isArray(dados.discos) ? dados.discos : []))
      .catch((erro) => {
        _promessa = null;
        throw erro;
      });
  }
  return _promessa;
}

// Resolve (nunca rejeita) quando o catálogo terminou de carregar ou falhou —
// consumida por js/intro.js para não prender a abertura além do necessário.
export const catalogoPronto = carregar().then(
  () => undefined,
  () => undefined
);

/** Todos os discos do catálogo. */
export async function todos() {
  return carregar();
}

/** Um disco pelo id (aceita string ou number). Retorna null se não existir. */
export async function porId(id) {
  const alvo = Number(id);
  if (Number.isNaN(alvo)) return null;
  const discos = await carregar();
  return discos.find((d) => d.id === alvo) || null;
}

/**
 * Até n discos em destaque (padrão 3). Se houver menos que n marcados
 * `destaque: true`, completa com os mais recentes por `adicionadoEm`.
 */
export async function destaques(n = 3) {
  const discos = await carregar();
  const marcados = discos.filter((d) => d.destaque);
  if (marcados.length >= n) return marcados.slice(0, n);

  const usados = new Set(marcados.map((d) => d.id));
  const recentes = [...discos]
    .filter((d) => !usados.has(d.id))
    .sort((a, b) => new Date(b.adicionadoEm).getTime() - new Date(a.adicionadoEm).getTime());

  return [...marcados, ...recentes].slice(0, n);
}

/** Até n discos recém-adicionados: `novo` primeiro, depois adicionadoEm desc, depois ordem. */
export async function novidades(n = 12) {
  const discos = await carregar();
  return [...discos]
    .sort((a, b) => {
      if (a.novo !== b.novo) return a.novo ? -1 : 1;
      const diff = new Date(b.adicionadoEm).getTime() - new Date(a.adicionadoEm).getTime();
      if (diff !== 0) return diff;
      return a.ordem - b.ordem;
    })
    .slice(0, n);
}

/**
 * As seções com mais discos (até 4), cada uma com nome, quantidade e a capa
 * do disco de menor `ordem` naquela seção.
 */
export async function secoes() {
  const discos = await carregar();
  const porOrdem = [...discos].sort((a, b) => a.ordem - b.ordem);

  const quantidade = new Map();
  const capa = new Map();
  for (const d of porOrdem) {
    quantidade.set(d.secao, (quantidade.get(d.secao) || 0) + 1);
    if (!capa.has(d.secao)) capa.set(d.secao, d.capa);
  }

  return [...quantidade.entries()]
    .map(([nome, total]) => ({ nome, quantidade: total, capa: capa.get(nome) || null }))
    .sort((a, b) => b.quantidade - a.quantidade)
    .slice(0, 4);
}

/**
 * Estado de erro compartilhado pelas páginas quando a carga do catálogo
 * falha: remove todo esqueleto de carregamento (qualquer elemento cuja
 * classe contenha "skeleton", em qualquer região da página) e insere, em
 * `container`, o bloco de erro com um botão para tentar de novo.
 * `aoTentarDeNovo` é chamado ao clicar nele.
 */
export function mostrarErroCatalogo(container, aoTentarDeNovo) {
  for (const el of document.querySelectorAll('[class*="skeleton"]')) el.remove();

  const bloco = document.createElement('div');
  bloco.setAttribute('data-erro-catalogo', '');
  bloco.setAttribute('role', 'alert');

  const p = document.createElement('p');
  p.textContent = 'Não foi possível carregar o catálogo.';
  bloco.appendChild(p);

  const botao = document.createElement('button');
  botao.type = 'button';
  botao.setAttribute('data-tentar-de-novo', '');
  botao.textContent = 'Tentar de novo';
  botao.addEventListener('click', aoTentarDeNovo);
  bloco.appendChild(botao);

  const link = document.createElement('a');
  link.className = 'btn btn--whatsapp';
  link.target = '_blank';
  link.rel = 'noopener';
  link.href = linkProcuraGenerica();
  link.textContent = 'Fale comigo';
  bloco.appendChild(link);

  container.appendChild(bloco);
  return bloco;
}

/** Remove todo bloco de erro do catálogo deixado na página. */
export function removerErroCatalogo() {
  for (const el of document.querySelectorAll('[data-erro-catalogo]')) el.remove();
}

/**
 * Executa `iniciar`; se falhar, mostra o bloco de erro em `container` com
 * um botão que tenta `iniciar` de novo, removendo o bloco quando a
 * retentativa der certo (e deixando-o, em silêncio, se falhar outra vez).
 * `aoErro`, se passado, é chamado uma única vez — na primeira falha, antes
 * de mostrar o bloco.
 */
export async function iniciarComRetentativa(container, iniciar, aoErro) {
  try {
    await iniciar();
  } catch {
    if (aoErro) aoErro();
    mostrarErroCatalogo(container, async () => {
      try {
        await iniciar();
        removerErroCatalogo();
      } catch {
        // Continua em erro — o botão "Tentar de novo" ainda está na tela.
      }
    });
  }
}
