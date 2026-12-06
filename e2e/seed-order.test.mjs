// How a run looks ahead at the Seeds the last full run asked for. `pnpm e2e:guards` runs this file.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { seedOrder } from './seed-order.mjs';

const known = [
  ['a', 'friends'],
  ['b', 'friends'],
  ['c', 'base'],
  ['c', 'friends'],
  ['d', 'groups'],
];

describe('the order of Seeds', () => {
  it('gives the Seeds the last run asked for after this Reset', () => {
    const order = seedOrder(known);
    assert.deepEqual(order.next('a', 'friends', 3), ['friends', 'base', 'friends']);
    assert.deepEqual(order.next('b', 'friends', 3), ['base', 'friends', 'groups']);
  });

  it('tells two Resets of one test apart', () => {
    const order = seedOrder(known);
    assert.deepEqual(order.next('c', 'base', 2), ['friends', 'groups']);
    assert.deepEqual(order.next('c', 'friends', 2), ['groups']);
  });

  it('skips the tests a filtered run leaves out', () => {
    const order = seedOrder(known);
    assert.deepEqual(order.next('d', 'groups', 2), []);
  });

  it('gives nothing for a test, or a Seed, the last run did not have', () => {
    const order = seedOrder(known);
    assert.deepEqual(order.next('new test', 'friends', 3), []);
    assert.deepEqual(order.next('a', 'media', 3), []);
  });

  it('gives nothing at all with no last run', () => {
    assert.deepEqual(seedOrder([]).next('a', 'friends', 3), []);
  });

  it('records every Reset of this run, known or not', () => {
    const order = seedOrder(known);
    order.next('a', 'friends', 1);
    order.next('new test', 'media', 1);
    assert.deepEqual(order.asked, [['a', 'friends'], ['new test', 'media']]);
  });
});
