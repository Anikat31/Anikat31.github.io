/* The lines on the home page.

   1. Under the header: randomly forced Burgers equations, one for each line, solved
      here as you watch. They start from a different random state at every visit.
   2. Beside each publication figure: brightness of that figure along its bottom
      edge, read from the image itself. The edge runs on as the line. A new paper
      gets its line automatically. Moving the pointer over a figure moves the cut. */

const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function prepare(canvas) {
  const ratio = Math.min(window.devicePixelRatio || 1, 3);
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.lineJoin = 'round';
  return { ctx, width, height };
}

/* ---------- 1. the Burgers equations ---------- */

/* Every line solves its own du/dt + u du/dx = nu d2u/dx2 + f on a periodic line of
   length 2 pi. Finite volumes: Godunov flux on limited slopes (minmod), two-stage
   Runge-Kutta. f is random, of strength "push" on each wavenumber in "band". It
   drifts instead of jumping: noise passed twice through a filter of time "memory".
   It also changes slowly from one line to the next ("across" wavenumbers along the
   stack) and travels towards the front ("roll" lengths per time unit), so that the
   shocks of neighbouring lines join into wave fronts. */
class Burgers {
  constructor({ lines = 28, n = 512, nu = .012, push = 1.2, memory = .4, band = [9, 16], across = 2, roll = .18 } = {}) {
    Object.assign(this, { n, nu, push, memory, across, roll, dx: 2 * Math.PI / n, time: 0 });
    this.u = Array.from({ length: lines }, () => new Float64Array(n));
    this.v = new Float64Array(n);
    this.f = new Float64Array(n);
    this.rate = new Float64Array(n);
    this.waves = [];
    for (let k = band[0]; k <= band[1]; k++) {
      this.waves.push(Float64Array.from({ length: n }, (_, i) => Math.cos(k * i * this.dx)),
                      Float64Array.from({ length: n }, (_, i) => Math.sin(k * i * this.dx)));
    }
    this.noise = new Float64Array(this.waves.length * (2 * across + 1));
    this.force = new Float64Array(this.noise.length);
    for (let i = 0; i < 100; i++) this.stir(.03);         // forget the flat start
    for (let i = 0; i < 50; i++) this.step(.03);
  }

  changes(u) {
    const { n, dx, nu, rate } = this;
    const limited = (a, b) => a * b <= 0 ? 0 : Math.abs(a) < Math.abs(b) ? a : b;
    let a = u[n - 2], b = u[n - 1], c = u[0];
    let left = b + limited(b - a, c - b) / 2, before;     // state on the left of the face between b and c
    for (let i = 0; i <= n; i++) {
      const d = u[(i + 1) % n], slope = limited(c - b, d - c) / 2, right = c - slope;
      const l = Math.max(left, 0), r = Math.min(right, 0);
      const flux = Math.max(l * l, r * r) / 2 - nu * (c - b) / dx;
      if (i) rate[i - 1] = (before - flux) / dx;
      before = flux; left = c + slope; b = c; c = d;
    }
  }

  flow(u, time) {
    const { n, nu, dx, v, rate } = this;
    let fastest = 0;
    for (let i = 0; i < n; i++) fastest = Math.max(fastest, Math.abs(u[i]));
    const parts = Math.ceil(time * (fastest / dx + 2 * nu / dx ** 2) / .75);  // shorter steps when the flow is fast
    const dt = time / parts;
    for (let part = 0; part < parts; part++) {
      this.changes(u);
      for (let i = 0; i < n; i++) v[i] = u[i] + dt * rate[i];
      this.changes(v);
      for (let i = 0; i < n; i++) u[i] = (u[i] + v[i] + dt * rate[i]) / 2;
    }
  }

  stir(time) {
    const { noise, force } = this;
    const keep = Math.exp(-time / this.memory), fresh = 2 * this.push * Math.sqrt((1 - keep * keep) / (this.across + 1));
    for (let m = 0; m < noise.length; m++) {
      const normal = Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
      noise[m] = keep * noise[m] + fresh * normal;
      force[m] = keep * force[m] + (1 - keep) * noise[m];
    }
    this.time += time;
  }

  step(time) {
    const { n, f, waves, force, across } = this;
    this.stir(time);
    this.u.forEach((u, line) => {
      const place = 2 * Math.PI * (line / (this.u.length - 1) / 1.5 - this.roll * this.time);
      let m = 0;
      f.fill(0);
      for (const wave of waves) {
        let size = force[m++];
        for (let q = 1; q <= across; q++) size += force[m++] * Math.cos(q * place) + force[m++] * Math.sin(q * place);
        for (let i = 0; i < n; i++) f[i] += size * wave[i];
      }
      this.flow(u, time);
      for (let i = 0; i < n; i++) u[i] += time * f[i];
    });
  }
}

function burgersWaves(figure) {
  const canvas = figure.querySelector('canvas');
  const button = figure.querySelector('button');
  const flow = new Burgers({ lines: canvas.clientWidth < 700 ? 18 : 28 });
  const pace = .5;                                        // time units per second
  const far = .42;                                        // size of the last line; the first has size 1
  let playing = false, visible = true, previous;

  // Seen in perspective, from the back to the front. Each line hides what lies behind it.
  function draw() {
    const { ctx, width, height } = prepare(canvas);
    const n = flow.n, count = flow.u.length, tall = .063 * height;  // height of velocity 1 on the first line
    const back = 2.7 * tall * far, front = height - 2.7 * tall;
    const shown = n * .5 * Math.min(1, Math.max(.5, width / 1080));  // part of the first line in view
    const [ground, up, rest, down] = ['--bg', '--positive', '--muted', '--negative'].map(css);
    flow.u.forEach((u, line) => {
      const size = 1 / (1 / far + (1 - 1 / far) * line / (count - 1)), near = (size - far) / (1 - far);
      const zero = back + (front - back) * near, one = tall * size;
      const span = shown / size, start = (n - span) / 2, path = new Path2D();
      let x0, y0;
      for (let i = Math.floor(start); i < start + span + 2; i++) {
        const x = (i - start) / span * width, y = zero - u[(i + n) % n] * one;
        if (y0 === undefined) path.moveTo(x, y);
        else path.quadraticCurveTo(x0, y0, (x0 + x) / 2, (y0 + y) / 2);
        x0 = x; y0 = y;
      }
      const water = new Path2D(path);
      water.lineTo(x0, zero + 4 * one);
      water.lineTo(0, zero + 4 * one);
      ctx.fillStyle = ground;
      ctx.fill(water);
      const colour = ctx.createLinearGradient(0, zero - one, 0, zero + one);
      colour.addColorStop(0, up);
      colour.addColorStop(.5, rest);
      colour.addColorStop(1, down);
      ctx.globalAlpha = .3 + .7 * near;
      ctx.lineWidth = .7 + .9 * near;
      ctx.strokeStyle = colour;
      ctx.stroke(path);
      ctx.globalAlpha = 1;
    });
  }

  function advance(now) {
    if (!playing || !visible) { previous = undefined; return; }
    if (previous !== undefined && now > previous) flow.step(Math.min((now - previous) / 1000, .05) * pace);
    previous = now;
    draw();
    requestAnimationFrame(advance);
  }

  function setPlaying(value) {
    const start = value && !playing;
    playing = value;
    button.textContent = playing ? 'Pause' : 'Play';
    if (start && visible) requestAnimationFrame(advance);
  }

  new IntersectionObserver(([entry]) => {
    const back = entry.isIntersecting && !visible;
    visible = entry.isIntersecting;
    if (back && playing) requestAnimationFrame(advance);
  }).observe(canvas);
  new ResizeObserver(draw).observe(canvas);
  document.addEventListener('themechange', draw);
  button.hidden = false;
  button.addEventListener('click', () => setPlaying(!playing));
  draw();
  setPlaying(!matchMedia('(prefers-reduced-motion: reduce)').matches);
}

/* ---------- 2. the figures ---------- */

function figureLine(link) {
  const image = link.querySelector('img');
  const canvas = link.parentElement.querySelector('.cut');
  const samples = 640;
  let pixels, side, ratio, cut;

  // Read the part of the image that is visible (object-fit: cover, centred).
  function read() {
    ratio = image.clientHeight / image.clientWidth;
    side = Math.max(1, Math.round(samples * ratio));
    const scale = Math.max(samples / image.naturalWidth, side / image.naturalHeight);
    const width = samples / scale, height = side / scale;
    const buffer = document.createElement('canvas');
    buffer.width = samples;
    buffer.height = side;
    const ctx = buffer.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, (image.naturalWidth - width) / 2, (image.naturalHeight - height) / 2, width, height, 0, 0, samples, side);
    pixels = ctx.getImageData(0, 0, samples, side).data;
  }

  function draw() {
    const { ctx, width, height } = prepare(canvas);
    const row = Math.floor(Math.min(cut, .985) * side);  // just inside the edge
    const line = [];
    for (let i = 6; i < samples - 6; i++) {  // skips any border drawn into the image
      const k = 4 * (row * samples + i);
      line.push(.2126 * pixels[k] + .7152 * pixels[k + 1] + .0722 * pixels[k + 2]);
    }
    const low = Math.min(...line), range = Math.max(48, Math.max(...line) - low);
    const base = height - .5;  // the darkest point sits level with the figure's bottom edge
    const y = v => base - (v - low) / range * (height - 2);
    // Leave the figure's corner along its edge and curve over the gap; the data starts at the text.
    const gap = Math.max(0, -parseFloat(getComputedStyle(canvas).marginLeft));
    ctx.beginPath();
    if (gap) {
      ctx.moveTo(0, base);
      ctx.bezierCurveTo(gap * .6, base, gap * .6, y(line[0]), gap, y(line[0]));
    }
    line.forEach((v, i) => ctx.lineTo(gap + i / (line.length - 1) * (width - gap), y(v)));
    ctx.lineWidth = 1;
    ctx.strokeStyle = css('--ink');
    ctx.stroke();
  }

  function rest() {
    cut = 1;
    link.classList.remove('is-cutting');
    draw();
  }

  function move(value) {
    cut = Math.max(0, Math.min(1, value));
    link.style.setProperty('--cut', cut);
    link.classList.add('is-cutting');
    draw();
  }

  link.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    const box = image.getBoundingClientRect();
    move((event.clientY - box.top) / box.height);
  });
  link.addEventListener('pointerleave', rest);
  document.addEventListener('themechange', draw);
  new ResizeObserver(() => { read(); rest(); }).observe(link.parentElement);
}

/* ---------- start ---------- */

const signal = document.querySelector('.signal');
if (signal) burgersWaves(signal);

for (const link of document.querySelectorAll('.pub-fig')) {
  const image = link.querySelector('img');
  const start = () => figureLine(link);
  if (image.complete && image.naturalWidth) start();
  else image.addEventListener('load', start, { once: true });
}
