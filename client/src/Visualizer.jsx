import { useEffect, useRef } from 'react';

const BAR_WIDTH = 26;
const GAP = 3;
const WINDOW = 5;
const FLOOR = 13;
const LOWEST_HZ = 50;
const HIGHEST_HZ = 12_000;
const INK = '#121014';
const LIGHT = '#ffc53d';

// A skyline that rises with what this device is playing, from bass on the left to treble on the right.
export function Visualizer({ player, playing }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!playing || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = canvasRef.current;
    const context = canvas.getContext('2d');
    const { analyser } = player;
    const levels = new Uint8Array(analyser.frequencyBinCount);
    const hzPerBin = player.ctx.sampleRate / analyser.fftSize;
    let frame;

    function draw() {
      frame = requestAnimationFrame(draw);
      const { clientWidth: width, clientHeight: height } = canvas;
      const scale = devicePixelRatio;
      if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
      }
      context.setTransform(scale, 0, 0, scale, 0, 0);
      context.clearRect(0, 0, width, height);
      analyser.getByteFrequencyData(levels);

      const bars = Math.max(1, Math.floor((width + GAP) / (BAR_WIDTH + GAP)));
      const step = (width + GAP) / bars;
      // Equal musical steps, because equal steps in Hz would squeeze everything audible into a few bars.
      const edge = (i) => (LOWEST_HZ * (HIGHEST_HZ / LOWEST_HZ) ** (i / bars)) / hzPerBin;
      for (let i = 0; i < bars; i += 1) {
        const from = Math.floor(edge(i));
        const to = Math.max(from + 1, Math.floor(edge(i + 1)));
        let peak = 0;
        for (let bin = from; bin < to; bin += 1) peak = Math.max(peak, levels[bin]);
        const size = (peak / 255) ** 2 * height;
        const left = i * step;
        const top = height - size;
        context.fillStyle = INK;
        context.fillRect(left, top, step - GAP, size);
        context.fillStyle = LIGHT;
        // Windows stay put while the roof moves past them. A fixed pattern leaves some dark.
        for (let floor = 0; (floor + 1) * FLOOR < size; floor += 1) {
          const y = height - (floor + 1) * FLOOR + 4;
          if ((i * 7 + floor * 5) % 4) context.fillRect(left + 5, y, WINDOW, WINDOW);
          if ((i * 3 + floor * 7) % 5) context.fillRect(left + step - GAP - 5 - WINDOW, y, WINDOW, WINDOW);
        }
      }
    }
    draw();
    return () => {
      cancelAnimationFrame(frame);
      context.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [player, playing]);

  return <canvas ref={canvasRef} className="visualizer" aria-hidden="true" />;
}
