// Cobre a resiliência de js/catalogo.js: uma carga que falha (erro de rede
// ou HTTP fora de 2xx) não fica memorizada — a próxima chamada busca de
// novo; carga que tem sucesso continua memorizada; chamadas concorrentes,
// antes da carga terminar, reaproveitam a mesma busca em voo. Fetch falso
// controlado à mão, sem ler data/catalogo.json real. Cada teste importa o
// módulo com uma query string única (`?caso=...`) para forçar uma
// instância nova, já que o cache de módulos ES é por URL resolvida.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

/**
 * Fetch falso cujo resultado só se resolve quando o teste chama
 * `resolverComSucesso`/`resolverComHttpErro`/`falharRede` — dá controle
 * exato sobre quando a "busca" termina, sem depender de quantos
 * microtasks o import do módulo consome internamente.
 */
function criarFetchControlavel() {
  let resolver;
  let rejeitador;
  let chamadas = 0;

  function fetchFalso() {
    chamadas += 1;
    return new Promise((res, rej) => {
      resolver = res;
      rejeitador = rej;
    });
  }

  return {
    fetchFalso,
    get chamadas() {
      return chamadas;
    },
    resolverComSucesso(dados) {
      resolver({ ok: true, status: 200, json: async () => dados });
    },
    resolverComHttpErro(status) {
      resolver({ ok: false, status, json: async () => ({}) });
    },
    falharRede(erro = new Error('rede fora')) {
      rejeitador(erro);
    },
  };
}

describe('js/catalogo.js — resiliência da carga', () => {
  test('falha de rede não fica memorizada; a próxima chamada busca de novo; sucesso fica memorizado', async () => {
    const ctrl = criarFetchControlavel();
    globalThis.fetch = ctrl.fetchFalso;

    const { todos, catalogoPronto } = await import(`../js/catalogo.js?caso=rede-${Date.now()}-${Math.random()}`);

    // O import já dispara a 1ª busca (para catalogoPronto); fica pendente
    // até eu resolver o controle acima.
    assert.equal(ctrl.chamadas, 1, 'import dispara exatamente 1 busca');

    // Duas chamadas concorrentes, antes da busca terminar, reaproveitam a
    // mesma busca em voo — nenhuma dispara outro fetch.
    const p1 = todos();
    const p2 = todos();
    assert.equal(ctrl.chamadas, 1, 'chamadas concorrentes não disparam outra busca');

    ctrl.falharRede();
    const [r1, r2] = await Promise.allSettled([p1, p2]);
    assert.equal(r1.status, 'rejected');
    assert.equal(r2.status, 'rejected');

    // catalogoPronto nunca rejeita, mesmo com a carga tendo falhado.
    await assert.doesNotReject(catalogoPronto);

    // Depois da falha, a próxima chamada busca de novo (não ficou memorizada).
    const p3 = todos();
    assert.equal(ctrl.chamadas, 2, 'depois de falhar, a próxima chamada dispara nova busca');
    ctrl.resolverComSucesso({ discos: [{ id: 1 }] });
    assert.deepEqual(await p3, [{ id: 1 }]);

    // Carga boa fica memorizada: chamada seguinte não dispara outra busca.
    assert.deepEqual(await todos(), [{ id: 1 }]);
    assert.equal(ctrl.chamadas, 2, 'carga com sucesso não dispara outra busca');
  });

  test('HTTP fora de 2xx também não fica memorizado, e a próxima chamada busca de novo', async () => {
    const ctrl = criarFetchControlavel();
    globalThis.fetch = ctrl.fetchFalso;

    const { porId } = await import(`../js/catalogo.js?caso=http404-${Date.now()}-${Math.random()}`);

    assert.equal(ctrl.chamadas, 1);
    const p1 = porId(1);
    ctrl.resolverComHttpErro(404);
    await assert.rejects(p1);
    assert.equal(ctrl.chamadas, 1, 'a 1ª busca (404) não repete sozinha');

    // Depois do 404, a próxima chamada (de outra função exportada também)
    // busca de novo.
    const p2 = porId(1);
    assert.equal(ctrl.chamadas, 2, 'depois do HTTP de erro, a próxima chamada dispara nova busca');
    ctrl.resolverComSucesso({ discos: [{ id: 1 }, { id: 2 }] });
    assert.deepEqual(await p2, { id: 1 });
  });
});
