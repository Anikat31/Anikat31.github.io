/* The lines on the home page are data.

   1. Under the header: vorticity along one horizontal line of the 2D turbulence
      simulation, read back from the video's colours. 450 frames (9 s at 50 per
      second) of 360 points, one signed byte each, played at quarter speed. The domain is periodic, so the two ends meet.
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

/* ---------- 1. the simulation ---------- */

async function vorticityLine(figure) {
  const canvas = figure.querySelector('canvas');
  const button = figure.querySelector('button');
  const points = 360, fps = 50;
  const response = await fetch(canvas.dataset.src);
  if (!response.ok) return;
  const data = new Int8Array(await response.arrayBuffer());
  const frames = Math.floor(data.length / points);
  const last = (frames - 1) / fps;
  let time = 0, playing = false, visible = true, previous;

  function draw() {
    const { ctx, width, height } = prepare(canvas);
    const at = Math.min(time * fps, frames - 1);
    const f = Math.min(Math.floor(at), frames - 2), mix = at - f;
    const shown = Math.min(points, Math.max(150, Math.round(width / 3)));  // part of the line on phones
    const zero = height / 2, scale = height / 2 - 2;
    const path = new Path2D();
    let x0, y0;
    for (let i = 0; i <= shown; i++) {
      const j = i % points;
      const value = data[f * points + j] * (1 - mix) + data[(f + 1) * points + j] * mix;
      const x = i / shown * width, y = zero - value / 127 * scale;
      if (i) path.quadraticCurveTo(x0, y0, (x0 + x) / 2, (y0 + y) / 2);
      else path.moveTo(x, y);
      x0 = x; y0 = y;
    }
    path.lineTo(x0, y0);
    ctx.lineWidth = 1.6;
    for (const [colour, top] of [['--positive', 0], ['--negative', zero]]) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, top, width, zero);
      ctx.clip();
      ctx.strokeStyle = css(colour);
      ctx.stroke(path);
      ctx.restore();
    }
  }

  function step(now) {
    if (!playing || !visible) { previous = undefined; return; }
    time += previous === undefined ? 0 : Math.min((now - previous) / 1000, .1) * .25;  // quarter speed
    previous = now;
    if (time >= last) { time = last; setPlaying(false); }
    draw();
    requestAnimationFrame(step);
  }

  function setPlaying(value) {
    if (value && time >= last) time = 0;
    const start = value && !playing;
    playing = value;
    button.textContent = playing ? 'Pause' : 'Play';
    if (start && visible) requestAnimationFrame(step);
  }

  new IntersectionObserver(([entry]) => {
    const back = entry.isIntersecting && !visible;
    visible = entry.isIntersecting;
    if (back && playing) requestAnimationFrame(step);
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
if (signal) vorticityLine(signal).catch(() => { signal.hidden = true; });

for (const link of document.querySelectorAll('.pub-fig')) {
  const image = link.querySelector('img');
  const start = () => figureLine(link);
  if (image.complete && image.naturalWidth) start();
  else image.addEventListener('load', start, { once: true });
}
