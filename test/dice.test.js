import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roll, traitRoll, rollDie, grade, DiceError } from '../src/dice.js';

// Returns the given values in order, regardless of sides.
const seq = (...vals) => {
  let i = 0;
  return () => {
    if (i >= vals.length) throw new Error('rng sequence exhausted');
    return vals[i++];
  };
};

test('dice ace (explode) on max', () => {
  const d = rollDie(6, { rng: seq(6, 6, 2) });
  assert.equal(d.total, 14);
  assert.deepEqual(d.faces, [6, 6, 2]);
  assert.equal(rollDie(6, { ace: false, rng: seq(6) }).total, 6);
});

test('damage expression with aces', () => {
  const r = roll('d8+d6+1', { rng: seq(8, 3, 4) });
  assert.equal(r.total, 16);
  assert.match(r.breakdown, /8\+3💥/);
});

test('no-ace option', () => {
  assert.equal(roll('2d6', { ace: false, rng: seq(6, 6) }).total, 12);
});

test('grade: success and raises against TN 4', () => {
  assert.deepEqual(grade(3), { success: false, raises: 0 });
  assert.deepEqual(grade(4), { success: true, raises: 0 });
  assert.deepEqual(grade(8), { success: true, raises: 1 });
  assert.deepEqual(grade(15), { success: true, raises: 2 });
  assert.deepEqual(grade(9, 6), { success: true, raises: 0 });
});

test('wild card takes the higher of trait and wild die', () => {
  const r = traitRoll(8, { rng: seq(2, 5) }); // d8=2, wild d6=5
  assert.equal(r.total, 5);
  assert.equal(r.success, true);
  assert.match(r.breakdown, /~~2~~.*\*\*5\*\*/);
});

test('modifiers apply after choosing the die', () => {
  const r = traitRoll(6, { modifier: -2, rng: seq(6, 3, 1) }); // d6 aces 6+3=9, wild 1 → 9-2
  assert.equal(r.total, 7);
  assert.equal(r.raises, 0);
});

test('snake eyes is a critical failure even with big modifiers', () => {
  const r = traitRoll(10, { modifier: 10, rng: seq(1, 1) });
  assert.equal(r.critFail, true);
  assert.equal(r.success, false);
});

test('extras roll no wild die', () => {
  const r = traitRoll(6, { wild: false, rng: seq(1) });
  assert.equal(r.wildDie, null);
  assert.equal(r.critFail, false);
  assert.equal(r.total, 1);
});

test('rejects bad input', () => {
  for (const bad of ['', 'abc', '2d', 'd1', '1000d6', '2d6+', 'd20*2', '0d6', 'd6!']) {
    assert.throws(() => roll(bad), DiceError, `expected "${bad}" to throw`);
  }
});

test('real rng stays sane', () => {
  for (let i = 0; i < 300; i++) {
    const { total } = roll('2d6', { ace: false });
    assert.ok(total >= 2 && total <= 12);
    assert.ok(roll('d4').total >= 1);
  }
});
