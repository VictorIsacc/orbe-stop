function tone(context, frequency, start, duration, volume) {
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  const end = start + duration;
  oscillator.type = 'triangle';
  oscillator.frequency.value = frequency;
  envelope.gain.setValueAtTime(.001, start);
  envelope.gain.exponentialRampToValueAtTime(volume, start + .025);
  envelope.gain.setValueAtTime(volume, end - .08);
  envelope.gain.exponentialRampToValueAtTime(.001, end);
  oscillator.connect(envelope);
  envelope.connect(context.destination);
  oscillator.start(start);
  oscillator.stop(end);
  oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
  return end;
}

export function playDelivery(context, start = context.currentTime) {
  [660, 825, 660].forEach((frequency, index) => tone(context, frequency, start + index * .43, .36, .28));
  return tone(context, 990, start + 1.29, .55, .28);
}

export function playRoomAlert(context, start = context.currentTime) {
  for (const delay of [0, .28, .56]) tone(context, 795, start + delay, .18, .24);
  return start + .74;
}

export function playCountdown(context, seconds, start = context.currentTime) {
  return tone(context, seconds === 1 ? 880 : 620, start, seconds === 1 ? .4 : .26, .21);
}
