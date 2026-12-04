// Testes de escolherCandidatasReedicao: a API devolve empates em `released` em ordem
// instável entre builds (ver CONTRATO.md "Preços (v4.1)"), então a função precisa ordenar
// deterministicamente antes de escolher, sem depender da ordem de entrada e sem mutar a
// lista recebida.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { escolherCandidatasReedicao } from '../scripts/discogs-versoes.mjs';

test('escolherCandidatasReedicao: empate em released nas duas ordens de entrada dá o mesmo id (o maior)', () => {
  const a = { id: 100, released: '2020', country: 'Germany' };
  const b = { id: 200, released: '2020', country: 'UK' };

  const ordemUm = escolherCandidatasReedicao([a, b]);
  const ordemDois = escolherCandidatasReedicao([b, a]);

  assert.deepEqual(ordemUm.map((c) => c.id), [200]);
  assert.deepEqual(ordemDois.map((c) => c.id), [200]);
});

test('escolherCandidatasReedicao: empate entre versões do Brasil escolhe o maior id', () => {
  const brasilBaixo = { id: 111, released: '2020', country: 'Brazil' };
  const brasilAlto = { id: 333, released: '2020', country: 'Brazil' };
  const geral = { id: 222, released: '2024', country: 'Germany' };

  const candidatas = escolherCandidatasReedicao([geral, brasilBaixo, brasilAlto]);

  assert.deepEqual(candidatas.map((c) => c.id), [333, 222]);
});

test('escolherCandidatasReedicao: released com data completa — "2020-12-31" vence "2020-01-05"', () => {
  const tardia = { id: 1, released: '2020-12-31', country: 'US' };
  const cedo = { id: 2, released: '2020-01-05', country: 'UK' };

  assert.deepEqual(escolherCandidatasReedicao([cedo, tardia]).map((c) => c.id), [1]);
  assert.deepEqual(escolherCandidatasReedicao([tardia, cedo]).map((c) => c.id), [1]);
});

test('escolherCandidatasReedicao: released com data completa — "2020-06-01" vence "2020" (só ano)', () => {
  const comData = { id: 1, released: '2020-06-01', country: 'US' };
  const soAno = { id: 2, released: '2020', country: 'UK' };

  assert.deepEqual(escolherCandidatasReedicao([soAno, comData]).map((c) => c.id), [1]);
  assert.deepEqual(escolherCandidatasReedicao([comData, soAno]).map((c) => c.id), [1]);
});

test('escolherCandidatasReedicao: released ausente (ou null) fica por último', () => {
  const semReleased = { id: 1, released: undefined, country: 'Brazil' };
  const releasedNull = { id: 2, released: null, country: 'Germany' };
  const comReleased = { id: 3, released: '2018', country: 'US' };

  const candidatas = escolherCandidatasReedicao([semReleased, releasedNull, comReleased]);

  // geral: a com released ('2018') vem antes das sem released, então vence como "mais recente".
  // Brasil: só semReleased é do Brasil, entra como candidata mesmo ficando por último na ordenação.
  assert.deepEqual(candidatas.map((c) => c.id), [1, 3]);
});

test('escolherCandidatasReedicao: a lista de entrada não é mutada', () => {
  const entrada = [
    { id: 100, released: '2020', country: 'Germany' },
    { id: 200, released: '2024', country: 'Brazil' },
    { id: 300, released: '2015', country: 'US' },
  ];
  const copiaOriginal = entrada.map((v) => ({ ...v }));

  escolherCandidatasReedicao(entrada);

  assert.deepEqual(entrada, copiaOriginal);
});
