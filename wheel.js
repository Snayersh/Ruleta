/**
 * Motor gráfico y sonoro de la Ruleta Secreta.
 * Dibuja únicamente casillas misteriosas ("?") sin mostrar nunca ningún nombre.
 */

const SLICE_PALETTE = [
  { fill: '#C83E2B', deep: '#9E2D1D' }, // Terracota carmesí
  { fill: '#2F6F5E', deep: '#215144' }, // Verde salvia profundo
  { fill: '#D4952A', deep: '#A77119' }, // Ocre dorado
  { fill: '#2B5D73', deep: '#1E4354' }, // Azul pizarra
  { fill: '#7B3352', deep: '#5A223B' }, // Borgoña ciruela
  { fill: '#657A3A', deep: '#4A5B28' }, // Oliva bosque
  { fill: '#B85D3B', deep: '#8E4428' }, // Siena tostado
  { fill: '#2D3B4E', deep: '#1E2938' }, // Azul tinta
  { fill: '#9E4758', deep: '#773240' }, // Palo de rosa
  { fill: '#B87D28', deep: '#8D5D19' }, // Ámbar latón
];

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  _ensureContext() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setEnabled(value) {
    this.enabled = Boolean(value);
  }

  /** Sonido suave de clavija al pasar cada casilla */
  playTick(intensity = 1) {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    const baseFreq = 620 + Math.min(intensity, 1) * 240;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.032);

    gain.gain.setValueAtTime(0.085, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.04);
  }

  /** Acorde festivo corto al revelar el resultado */
  playWinChime() {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      const start = now + idx * 0.085;
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.55);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(start);
      osc.stop(start + 0.58);
    });
  }
}

export class MysteryWheel {
  constructor(canvas, { onTick } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onTick = onTick || (() => {});

    this.sliceCount = 10;
    this.rotation = 0; // radianes
    this.isSpinning = false;
    this.highlightedSlice = -1;
    this._rafId = null;

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const size = Math.max(240, Math.round(rect.width || 380));
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);

    this.displaySize = size;
    this.canvas.width = Math.round(size * dpr);
    this.canvas.height = Math.round(size * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.draw();
  }

  setSliceCount(count) {
    this.sliceCount = Math.max(0, Number(count) || 0);
    this.highlightedSlice = -1;
    this.draw();
  }

  draw() {
    const ctx = this.ctx;
    const size = this.displaySize || 380;
    const cx = size / 2;
    const cy = size / 2;
    const outerRadius = size * 0.475;
    const rimWidth = Math.max(11, size * 0.036);
    const wheelRadius = outerRadius - rimWidth;

    ctx.clearRect(0, 0, size, size);

    // Sombra suave debajo del aro exterior
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy + 4, outerRadius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(28, 25, 23, 0.14)';
    ctx.filter = 'blur(8px)';
    ctx.fill();
    ctx.restore();

    // Aro exterior de latón dorado
    const rimGrad = ctx.createLinearGradient(cx - outerRadius, cy - outerRadius, cx + outerRadius, cy + outerRadius);
    rimGrad.addColorStop(0, '#E6BA63');
    rimGrad.addColorStop(0.45, '#C8922A');
    rimGrad.addColorStop(0.85, '#9A6B17');
    rimGrad.addColorStop(1, '#D9AB4E');

    ctx.beginPath();
    ctx.arc(cx, cy, outerRadius, 0, Math.PI * 2);
    ctx.fillStyle = rimGrad;
    ctx.fill();

    // Filete oscuro sutil en el borde exterior
    ctx.beginPath();
    ctx.arc(cx, cy, outerRadius - 0.75, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(28, 25, 23, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Filete interior marfil
    ctx.beginPath();
    ctx.arc(cx, cy, wheelRadius + 2, 0, Math.PI * 2);
    ctx.strokeStyle = '#FAF6F0';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Estado cuando ya no quedan casillas disponibles
    if (this.sliceCount === 0) {
      const doneGrad = ctx.createRadialGradient(cx, cy - wheelRadius * 0.2, 8, cx, cy, wheelRadius);
      doneGrad.addColorStop(0, '#3C3632');
      doneGrad.addColorStop(1, '#1C1917');
      ctx.beginPath();
      ctx.arc(cx, cy, wheelRadius, 0, Math.PI * 2);
      ctx.fillStyle = doneGrad;
      ctx.fill();

      ctx.fillStyle = '#F3E7D3';
      ctx.font = `600 ${Math.round(size * 0.055)}px "Fraunces", Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Sorteo completo', cx, cy);
      return;
    }

    const n = this.sliceCount;
    const sliceAngle = (Math.PI * 2) / n;

    // Dibujar casillas misteriosas (NUNCA nombres)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.rotation);

    for (let i = 0; i < n; i++) {
      const start = i * sliceAngle;
      const end = start + sliceAngle;
      const mid = start + sliceAngle / 2;
      const colors = SLICE_PALETTE[i % SLICE_PALETTE.length];

      // Relleno con gradiente radial sutil para textura y profundidad
      const sliceGrad = ctx.createRadialGradient(0, 0, wheelRadius * 0.14, 0, 0, wheelRadius);
      sliceGrad.addColorStop(0, colors.deep);
      sliceGrad.addColorStop(0.55, colors.fill);
      sliceGrad.addColorStop(1, colors.deep);

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, wheelRadius, start, end);
      ctx.closePath();
      ctx.fillStyle = sliceGrad;
      ctx.fill();

      // Brillo sutil si es la casilla ganadora recién detenida
      if (this.highlightedSlice === i) {
        ctx.fillStyle = 'rgba(255, 248, 231, 0.22)';
        ctx.fill();
      }

      // Separador marfil entre casillas
      if (n > 1) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(start) * wheelRadius, Math.sin(start) * wheelRadius);
        ctx.strokeStyle = 'rgba(250, 246, 240, 0.85)';
        ctx.lineWidth = Math.max(1.8, size * 0.0055);
        ctx.stroke();
      }

      // Emblema misterioso ("?") y adorno geométrico
      ctx.save();
      ctx.rotate(mid);

      const emblemDist = n === 1 ? wheelRadius * 0.52 : wheelRadius * 0.64;
      const fontSize = Math.round(
        Math.min(size * 0.095, Math.max(size * 0.055, (wheelRadius * sliceAngle) * 0.44))
      );

      // Pequeña estrella/rombo decorativo hacia el borde
      const dotDist = wheelRadius * 0.84;
      ctx.fillStyle = 'rgba(250, 246, 240, 0.55)';
      ctx.beginPath();
      ctx.arc(dotDist, 0, Math.max(2.2, size * 0.007), 0, Math.PI * 2);
      ctx.fill();

      // Símbolo de misterio "?"
      ctx.translate(emblemDist, 0);
      ctx.rotate(Math.PI / 2);

      ctx.fillStyle = 'rgba(28, 25, 23, 0.25)';
      ctx.font = `700 ${fontSize}px "Fraunces", Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', 1, 2);

      ctx.fillStyle = '#FAF6F0';
      ctx.fillText('?', 0, 0);

      ctx.restore();
    }

    // Clavijas doradas alrededor del aro (una por cada separador o mínimo 10)
    const pegCount = Math.max(n, 10);
    const pegStep = (Math.PI * 2) / pegCount;
    const pegDist = wheelRadius + rimWidth * 0.52;
    const pegRadius = Math.max(2.8, size * 0.009);

    for (let i = 0; i < pegCount; i++) {
      const a = i * pegStep;
      const px = Math.cos(a) * pegDist;
      const py = Math.sin(a) * pegDist;

      ctx.beginPath();
      ctx.arc(px, py, pegRadius, 0, Math.PI * 2);
      ctx.fillStyle = '#FAF6F0';
      ctx.fill();
      ctx.strokeStyle = '#7A5110';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    ctx.restore();

    // Sombra interior alrededor del eje central
    const hubRadius = Math.max(24, size * 0.088);
    ctx.beginPath();
    ctx.arc(cx, cy + 2, hubRadius + 3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(28, 25, 23, 0.25)';
    ctx.fill();

    // Medallón central de marfil y latón
    const hubGrad = ctx.createRadialGradient(
      cx - hubRadius * 0.3,
      cy - hubRadius * 0.3,
      2,
      cx,
      cy,
      hubRadius
    );
    hubGrad.addColorStop(0, '#FFFDF9');
    hubGrad.addColorStop(0.75, '#F2E7D5');
    hubGrad.addColorStop(1, '#D7C3A3');

    ctx.beginPath();
    ctx.arc(cx, cy, hubRadius, 0, Math.PI * 2);
    ctx.fillStyle = hubGrad;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, hubRadius, 0, Math.PI * 2);
    ctx.strokeStyle = '#C8922A';
    ctx.lineWidth = Math.max(3, size * 0.01);
    ctx.stroke();

    // Punto central decorativo
    ctx.beginPath();
    ctx.arc(cx, cy, hubRadius * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = '#C83E2B';
    ctx.fill();
  }

  /**
   * Gira la ruleta suavemente y se detiene exactamente en una casilla aleatoria.
   * @param {number} sliceCount Cantidad de casillas misteriosas mostradas durante el giro
   * @returns {Promise<number>} Índice de la casilla donde se detuvo
   */
  spin(sliceCount) {
    if (this.isSpinning) return Promise.resolve(0);

    const n = Math.max(1, sliceCount);
    this.sliceCount = n;
    this.highlightedSlice = -1;
    this.isSpinning = true;

    const targetIndex = Math.floor(Math.random() * n);
    const sliceAngle = (Math.PI * 2) / n;

    // El puntero está arriba (12 en punto = -Math.PI / 2).
    // Queremos que el centro (con ligera variación natural dentro del 56% central)
    // de targetIndex quede bajo -Math.PI / 2.
    const jitter = (Math.random() - 0.5) * sliceAngle * 0.56;
    const targetSliceAngle = targetIndex * sliceAngle + sliceAngle / 2 + jitter;

    const twoPi = Math.PI * 2;
    const currentNorm = ((this.rotation % twoPi) + twoPi) % twoPi;
    const desiredFinalNorm = ((-Math.PI / 2 - targetSliceAngle) % twoPi + twoPi) % twoPi;

    let deltaToTarget = desiredFinalNorm - currentNorm;
    if (deltaToTarget <= 0) {
      deltaToTarget += twoPi;
    }

    const extraTurns = 6 + Math.floor(Math.random() * 3); // 6 a 8 vueltas completas
    const totalDelta = extraTurns * twoPi + deltaToTarget;
    const startRotation = this.rotation;
    const duration = 5100; // ms
    const startTime = performance.now();

    const pegCount = Math.max(n, 10);
    const pegStep = twoPi / pegCount;
    let lastPegIndex = Math.floor((startRotation + Math.PI / 2) / pegStep);

    return new Promise((resolve) => {
      const animate = (now) => {
        const elapsed = now - startTime;
        const t = Math.min(1, elapsed / duration);

        // Curva de desaceleración suave y natural
        const eased = 1 - Math.pow(1 - t, 4.4);
        this.rotation = startRotation + totalDelta * eased;

        // Detectar paso por clavija bajo el puntero
        const currentPegIndex = Math.floor((this.rotation + Math.PI / 2) / pegStep);
        if (currentPegIndex !== lastPegIndex) {
          lastPegIndex = currentPegIndex;
          this.onTick(1 - t);
        }

        this.draw();

        if (t < 1) {
          this._rafId = requestAnimationFrame(animate);
        } else {
          this.isSpinning = false;
          this.highlightedSlice = targetIndex;
          this.draw();
          resolve(targetIndex);
        }
      };

      this._rafId = requestAnimationFrame(animate);
    });
  }
}

/**
 * Animación ligera de confeti en colores cálidos al revelar el ganador.
 */
export function launchConfetti(canvas) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;

  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const colors = ['#C83E2B', '#C8922A', '#2F6F5E', '#D4952A', '#7B3352', '#FAF6F0'];
  const particles = Array.from({ length: 85 }, () => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.4;
    const speed = 5 + Math.random() * 9.5;
    return {
      x: w / 2 + (Math.random() - 0.5) * Math.min(260, w * 0.45),
      y: h * 0.42 + (Math.random() - 0.5) * 40,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2,
      size: 6 + Math.random() * 6,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.25,
      color: colors[Math.floor(Math.random() * colors.length)],
      alpha: 1,
      shape: Math.random() > 0.35 ? 'rect' : 'circle',
    };
  });

  const start = performance.now();
  const maxDuration = 2600;

  function frame(now) {
    const elapsed = now - start;
    ctx.clearRect(0, 0, w, h);

    let alive = false;
    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.26; // gravedad
      p.vx *= 0.99;
      p.rot += p.vrot;
      if (elapsed > 1500) {
        p.alpha = Math.max(0, 1 - (elapsed - 1500) / (maxDuration - 1500));
      }

      if (p.alpha > 0.01 && p.y < h + 40) {
        alive = true;
        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.shape === 'rect') {
          ctx.fillRect(-p.size / 2, -p.size * 0.3, p.size, p.size * 0.6);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.36, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    if (alive && elapsed < maxDuration) {
      requestAnimationFrame(frame);
    } else {
      ctx.clearRect(0, 0, w, h);
    }
  }

  requestAnimationFrame(frame);
}
