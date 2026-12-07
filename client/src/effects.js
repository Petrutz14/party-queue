function filter(ctx, type, frequency, gain = 0) {
  return new BiquadFilterNode(ctx, { type, frequency, gain, Q: type === 'lowshelf' ? 1 : 0.7 });
}

function connect(...nodes) {
  nodes.reduce((from, to) => from.connect(to));
  return { input: nodes[0], output: nodes.at(-1) };
}

// Mixes the untouched sound with a processed copy of it.
function mix(ctx, dryLevel, wetLevel, wet) {
  const input = new GainNode(ctx);
  const output = new GainNode(ctx);
  input.connect(new GainNode(ctx, { gain: dryLevel })).connect(output);
  input.connect(wet.input);
  wet.output.connect(new GainNode(ctx, { gain: wetLevel })).connect(output);
  return { input, output };
}

function bass(ctx) {
  // Turned down first, so the louder bass doesn't clip.
  return connect(new GainNode(ctx, { gain: 0.6 }), filter(ctx, 'lowshelf', 130, 10));
}

function radio(ctx) {
  // Small speakers have no lows or highs, and distort a little.
  const curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(3 * (i / 512 - 1)) / 1.6);
  return connect(
    filter(ctx, 'highpass', 450),
    filter(ctx, 'highpass', 450),
    new WaveShaperNode(ctx, { curve }),
    filter(ctx, 'lowpass', 3200),
  );
}

function underwater(ctx) {
  return connect(filter(ctx, 'lowpass', 420), filter(ctx, 'lowpass', 420), new GainNode(ctx, { gain: 0.75 }));
}

function echo(ctx) {
  const delay = new DelayNode(ctx, { delayTime: 0.32 });
  const feedback = new GainNode(ctx, { gain: 0.45 });
  delay.connect(feedback).connect(delay);
  return mix(ctx, 0.75, 0.45, { input: delay, output: delay });
}

function stadium(ctx) {
  // Fading noise is a good stand-in for a recording of a big hall.
  const seconds = 2.8;
  const length = Math.round(seconds * ctx.sampleRate);
  const buffer = new AudioBuffer({ length, numberOfChannels: 2, sampleRate: ctx.sampleRate });
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  }
  const reverb = new ConvolverNode(ctx, { buffer });
  return mix(ctx, 0.65, 0.6, connect(reverb, filter(ctx, 'lowpass', 5000)));
}

// None of these change the speed or delay the main sound, so devices stay in time.
export const EFFECTS = [
  { id: 'none', label: 'Original', build: (ctx) => connect(new GainNode(ctx)) },
  { id: 'bass', label: 'Bass boost', build: bass },
  { id: 'radio', label: 'Car radio', build: radio },
  { id: 'underwater', label: 'Underwater', build: underwater },
  { id: 'echo', label: 'Echo', build: echo },
  { id: 'stadium', label: 'Stadium', build: stadium },
];
