// Lógica de carrinho.html: lista, quantidade, observação, total e o link
// "Pedir pelo WhatsApp" com a mensagem do pedido inteiro.
import { INSTAGRAM } from './config.js';
import { linkProcuraGenerica, linkPedido } from './whatsapp.js';
import { todos } from './catalogo.js';
import {
  carregar,
  salvar,
  remover,
  definirQtd,
  total,
  formatarPreco,
  formatarSubtotal,
  formatarTotal,
  atualizarContadorHeader,
} from './carrinho.js';

function ligarCabecalhoRodape() {
  const linkProcura = linkProcuraGenerica();
  for (const id of ['whatsapp-header', 'whatsapp-footer']) {
    const elLink = document.getElementById(id);
    if (elLink) elLink.href = linkProcura;
  }
  const instagram = document.getElementById('instagram-footer');
  if (instagram) {
    instagram.href = `https://instagram.com/${INSTAGRAM}`;
    instagram.textContent = `Instagram @${INSTAGRAM}`;
  }
  atualizarContadorHeader();
  document.addEventListener('carrinho:mudou', atualizarContadorHeader);
}

function el(tag, className, texto) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (texto != null) node.textContent = texto;
  return node;
}

function criarBotao(className, texto, onClick, ariaLabel) {
  const botao = document.createElement('button');
  botao.type = 'button';
  botao.className = className;
  if (ariaLabel) botao.setAttribute('aria-label', ariaLabel);
  botao.textContent = texto;
  botao.addEventListener('click', onClick);
  return botao;
}

function renderVazio(container) {
  container.innerHTML = '';
  const div = el('div', 'estado-vazio');
  div.appendChild(el('p', null, 'Seu carrinho está vazio'));
  const a = document.createElement('a');
  a.className = 'btn btn--primary';
  a.href = 'catalogo.html';
  a.textContent = 'Ver catálogo';
  div.appendChild(a);
  container.appendChild(div);
}

/**
 * Bloco de erro quando o catálogo não carrega (fetch falhou) ou vem vazio
 * (zero discos): substitui o conteúdo (esqueletos incluídos) de `container`.
 * Nunca toca no carrinho salvo.
 */
function renderErroCatalogo(container) {
  container.innerHTML = '';
  const div = document.createElement('div');
  div.dataset.erroCatalogo = '';
  div.setAttribute('role', 'alert');
  div.appendChild(el('p', null, 'Não foi possível carregar o catálogo.'));

  const btnTentar = document.createElement('button');
  btnTentar.type = 'button';
  btnTentar.dataset.tentarDeNovo = '';
  btnTentar.textContent = 'Tentar de novo';
  btnTentar.addEventListener('click', () => window.location.reload());
  div.appendChild(btnTentar);

  const a = document.createElement('a');
  a.className = 'btn btn--whatsapp';
  a.target = '_blank';
  a.rel = 'noopener';
  a.href = linkProcuraGenerica();
  a.textContent = 'Fale comigo';
  div.appendChild(a);

  container.appendChild(div);
}

/** Cria a linha de um item e devolve os nós que `atualizarLinhaQtd` reaproveita (nunca recria o botão clicado). */
function criarLinhaItem(item, disco, { onMenos, onMais, onRemover }) {
  const row = el('div', 'carrinho-item');
  row.dataset.id = String(disco.id);

  const img = document.createElement('img');
  img.className = 'carrinho-item__capa';
  img.loading = 'lazy';
  img.alt = `Capa de ${disco.artista} – ${disco.titulo}`;
  img.src = disco.capa || 'img/capa-placeholder.svg';
  img.addEventListener('error', () => {
    img.src = 'img/capa-placeholder.svg';
  }, { once: true });
  row.appendChild(img);

  const info = el('div', 'carrinho-item__info');
  info.appendChild(el('p', 'carrinho-item__artista', disco.artista));
  info.appendChild(el('p', 'carrinho-item__titulo', `${disco.titulo} – ${disco.formatoLabel}`));
  const selo = `${disco.selo || ''}${disco.catno ? ` ${disco.catno}` : ''}`.trim();
  if (selo) info.appendChild(el('p', 'carrinho-item__meta', selo));
  info.appendChild(el('p', 'carrinho-item__preco', disco.preco != null ? formatarPreco(disco.preco) : 'Sob consulta'));
  row.appendChild(info);

  const nomeDisco = `${disco.artista} – ${disco.titulo}`;

  const qtdWrap = el('div', 'carrinho-item__qtd');
  const btnMenos = criarBotao('carrinho-item__menos', '−', onMenos, `Diminuir quantidade de ${nomeDisco}`);
  const spanQtd = el('span', 'carrinho-item__qtd-valor', String(item.qtd));
  spanQtd.setAttribute('aria-live', 'polite');
  const btnMais = criarBotao('carrinho-item__mais', '+', onMais, `Aumentar quantidade de ${nomeDisco}`);
  btnMenos.disabled = item.qtd <= 1;

  qtdWrap.appendChild(btnMenos);
  qtdWrap.appendChild(spanQtd);
  qtdWrap.appendChild(btnMais);
  row.appendChild(qtdWrap);

  const elSubtotal = el('p', 'carrinho-item__subtotal', formatarSubtotal(disco.preco, item.qtd));
  row.appendChild(elSubtotal);

  const btnRemover = criarBotao('btn btn--ghost carrinho-item__remover', 'Remover', onRemover, `Remover ${nomeDisco} do carrinho`);
  row.appendChild(btnRemover);

  return { row, spanQtd, btnMenos, btnMais, elSubtotal };
}

async function main() {
  ligarCabecalhoRodape();
  const container = document.getElementById('carrinho-root');
  if (!container) return;

  let catalogo;
  try {
    catalogo = await todos();
  } catch {
    catalogo = null;
  }

  if (!Array.isArray(catalogo) || catalogo.length === 0) {
    renderErroCatalogo(container);
    return;
  }

  let estado = carregar();

  // Item cujo id não existe mais no catálogo é descartado silenciosamente.
  const idsValidos = new Set(catalogo.map((d) => d.id));
  const itensValidos = estado.itens.filter((it) => idsValidos.has(it.id));
  if (itensValidos.length !== estado.itens.length) {
    estado = { ...estado, itens: itensValidos };
    salvar(estado);
  }

  let linhasPorId = new Map();
  let totalEl = null;
  let btnPedir = null;

  function recalcularTotalEPedir() {
    if (totalEl) totalEl.textContent = formatarTotal(total(estado, catalogo));
    if (btnPedir) btnPedir.href = linkPedido(estado, catalogo);
  }

  // Atualiza só texto/atributos da linha já existente — nunca recria botão,
  // preservando o foco de quem clicou. Se o "−" ficar desligado, o foco vai
  // para o "+" do mesmo disco (o "−" que acabou de ser desativado não pode
  // mais retê-lo).
  function atualizarLinhaQtd(id) {
    const refs = linhasPorId.get(id);
    const item = estado.itens.find((it) => it.id === id);
    const disco = catalogo.find((d) => d.id === id);
    if (!refs || !item || !disco) return;
    refs.spanQtd.textContent = String(item.qtd);
    refs.btnMenos.disabled = item.qtd <= 1;
    if (refs.btnMenos.disabled) refs.btnMais.focus();
    refs.elSubtotal.textContent = formatarSubtotal(disco.preco, item.qtd);
  }

  function mudarQtd(id, delta) {
    const atual = estado.itens.find((it) => it.id === id);
    if (!atual) return;
    estado = definirQtd(estado, id, atual.qtd + delta);
    salvar(estado);
    atualizarLinhaQtd(id);
    recalcularTotalEPedir();
  }

  // Remover muda a lista de linhas (uma desaparece), então refaz a lista
  // inteira e move o foco: para o primeiro "Remover" que sobrou, ou para
  // "Ver catálogo" se o carrinho esvaziou.
  function removerItem(id) {
    estado = remover(estado, id);
    salvar(estado);
    renderLista();
    if (estado.itens.length === 0) {
      const link = container.querySelector('.estado-vazio a');
      if (link) link.focus();
    } else {
      const primeiroRemover = container.querySelector('.carrinho-item__remover');
      if (primeiroRemover) primeiroRemover.focus();
    }
  }

  function renderLista() {
    container.innerHTML = '';
    linhasPorId = new Map();
    totalEl = null;
    btnPedir = null;

    if (estado.itens.length === 0) {
      renderVazio(container);
      return;
    }

    const lista = el('div', 'carrinho-lista');
    for (const item of estado.itens) {
      const disco = catalogo.find((d) => d.id === item.id);
      if (!disco) continue;
      const refs = criarLinhaItem(item, disco, {
        onMenos: () => mudarQtd(disco.id, -1),
        onMais: () => mudarQtd(disco.id, +1),
        onRemover: () => removerItem(disco.id),
      });
      linhasPorId.set(disco.id, refs);
      lista.appendChild(refs.row);
    }
    container.appendChild(lista);

    const obsWrap = el('div', 'campo carrinho-obs');
    const label = document.createElement('label');
    label.setAttribute('for', 'carrinho-obs');
    label.textContent = 'Observação (opcional)';
    const textarea = document.createElement('textarea');
    textarea.id = 'carrinho-obs';
    textarea.rows = 3;
    textarea.maxLength = 500;
    textarea.value = estado.obs || '';
    textarea.addEventListener('input', () => {
      estado = { ...estado, obs: textarea.value };
      salvar(estado);
      recalcularTotalEPedir();
    });
    obsWrap.appendChild(label);
    obsWrap.appendChild(textarea);
    container.appendChild(obsWrap);

    totalEl = el('p', 'carrinho-total', formatarTotal(total(estado, catalogo)));
    container.appendChild(totalEl);

    const acoes = el('div', 'carrinho-acoes');

    btnPedir = document.createElement('a');
    btnPedir.id = 'btn-pedir';
    btnPedir.className = 'btn btn--whatsapp btn--bloco';
    btnPedir.target = '_blank';
    btnPedir.rel = 'noopener';
    btnPedir.textContent = 'Pedir pelo WhatsApp';
    btnPedir.href = linkPedido(estado, catalogo);
    acoes.appendChild(btnPedir);

    const btnEsvaziar = criarBotao('btn btn--ghost btn--bloco', 'Esvaziar carrinho', () => {
      if (window.confirm('Esvaziar o carrinho?')) {
        estado = { itens: [], obs: '' };
        salvar(estado);
        renderLista();
      }
    });
    acoes.appendChild(btnEsvaziar);

    container.appendChild(acoes);
  }

  renderLista();
}

main();
