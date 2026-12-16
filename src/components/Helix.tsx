import { useEffect, useRef } from "react";

// Static, decorative projection. Draw once at double resolution so the fine
// strands stay crisp without animating or sharing the analysis worker.
function drawHelix(ctx: CanvasRenderingContext2D) {
  const width = 720;
  const height = 264;
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.clearRect(0, 0, width, height);

  let seed = 19;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const dot = (x: number, y: number, radius: number, color: string, opacity: number) => {
    ctx.globalAlpha = opacity;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
    ctx.fill();
  };

  for (let x = 8; x < width; x += 18) {
    for (let y = 6; y < height; y += 18) dot(x, y, 0.85, "#7197e3", 0.26);
  }

  // Twist two ribbons around the axis. Each ribbon has a lit front edge
  // and a softer far side, with a few particles drifting away from it.
  function point(x: number, side: number, offset = 0) {
    const angle = x / 56 - 1.1 + offset * 0.016;
    const z = Math.cos(angle) * side;
    const radius = 64 + 9 * Math.sin(x / 128 - 2) + offset;
    const rise = side * radius * Math.sin(angle);
    return {
      x: x + 0.23 * rise + 8 * z,
      y: 140 - (x - 360) * 0.23 + rise + 9 * Math.cos(x / 80),
      z,
    };
  }

  for (let i = 0; i < 620; i++) {
    const x = random() * width;
    const y = random() * height;
    const color = random() < 0.55 ? "#7186fc" : "#38badc";
    dot(x, y, 0.45 + random() ** 4 * 2.2, color, 0.12 + random() * 0.4);
  }

  for (let x = 0; x < width; x += 10) {
    const a = point(x, 1);
    const b = point(x, -1);
    const gradient = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
    gradient.addColorStop(0, "#5464fc");
    gradient.addColorStop(0.55, "#7fa4ff");
    gradient.addColorStop(1, "#13b0d6");
    ctx.strokeStyle = gradient;
    ctx.globalAlpha = 0.49;
    ctx.lineWidth = 1.65;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    dot(a.x, a.y, 2.4, "#4659f6", 0.68);
    dot(b.x, b.y, 2.4, "#0cb0d7", 0.7);
  }

  for (const front of [false, true]) {
    for (const side of [-1, 1]) {
      const color = side === 1 ? "#4841ef" : "#008ddf";
      const highlight = side === 1 ? "#8984ff" : "#12ccce";
      for (let x = 0; x < width; x += 2.5) {
        for (let i = -5; i <= 5; i++) {
          const p = point(x, side, i * 2.35);
          if (p.z >= 0 !== front) continue;
          const depth = (1 + p.z) / 2;
          const opacity = 0.33 + 0.65 * depth;
          const radius = 0.94 + 0.53 * depth - 0.22 * Math.abs(i / 5);
          dot(p.x, p.y, radius, i <= -1 ? highlight : color, opacity);
          const spread = 3 + random() ** 3 * 33;
          dot(
            p.x + (random() - 0.5) * spread,
            p.y + (random() - 0.5) * spread,
            random() * 1.16,
            random() < 0.5 ? color : highlight,
            opacity * 0.72,
          );
        }
      }
    }
  }
}

export function Helix() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (ctx) drawHelix(ctx);
  }, []);
  return <canvas ref={canvas} width={1440} height={528} aria-hidden="true" className="helix" />;
}
