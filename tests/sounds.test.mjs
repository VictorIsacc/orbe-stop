import assert from 'node:assert/strict';
import test from 'node:test';
import { playCountdown, playDelivery, playRoomAlert } from '../public/sounds.js';

test('el audio programa cuatro notas de entrega y un aviso por cada segundo final', () => {
  const notes = [];
  const noop = () => {};
  const context = {
    currentTime: 10, destination: {},
    createOscillator() {
      const oscillator = { frequency: {}, connect: noop, disconnect: noop,
        start: start => { oscillator.startTime = start; },
        stop: end => notes.push({ start: oscillator.startTime, end, frequency: oscillator.frequency.value })
      };
      return oscillator;
    },
    createGain: () => ({ connect: noop, disconnect: noop, gain: { setValueAtTime: noop, exponentialRampToValueAtTime: noop } })
  };
  const deliveryEnd = playDelivery(context);
  assert.deepEqual(notes.map(note => note.frequency), [660, 825, 660, 990]);
  assert.equal(notes[0].start, context.currentTime);
  assert.equal(notes.at(-1).end, deliveryEnd);
  assert(deliveryEnd - context.currentTime > 1.8);
  notes.length = 0;
  const alertEnd = playRoomAlert(context);
  assert.deepEqual(notes.map(note => note.frequency), [795, 795, 795]);
  assert.deepEqual(notes.map(note => note.start), [10, 10.28, 10.56]);
  assert.equal(notes.at(-1).end, alertEnd);
  notes.length = 0;
  for (let second = 5; second >= 1; second--) playCountdown(context, second, 20 + (5 - second));
  assert.deepEqual(notes.map(note => note.start), [20, 21, 22, 23, 24]);
  assert.deepEqual(notes.map(note => note.frequency), [620, 620, 620, 620, 880]);
});
