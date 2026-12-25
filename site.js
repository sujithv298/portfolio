{
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(hover: none)').matches;

/* ── the filmed city, for browsers that have 3D switched off ─ */
const film = {
  on: false, stop: '', clip: '', turn: 0, order: ['roof', 'trade', 'case0', 'case1', 'case2', 'case3', 'case4', 'case5', 'wire', 'record', 'contact'],
  loop: { roof: 5, light: 4, pay1: 3, pay2: 3.9 },                         // where each clip starts again; the others start with a flight of 2.6 seconds
  start() {
    if (this.on || still) return; this.on = true;
    const make = () => { const v = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto' }); v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); return v; };
    this.v = [make(), make()]; this.warm = make(); $('#night').append(...this.v); this.now = 1;
    this.v.forEach(v => v.addEventListener('timeupdate', () => { if (v === this.v[this.now] && v.duration && v.currentTime > v.duration - 0.95 && !v.leaving) { v.leaving = true; this.after(); } }));
    const torch = document.createElement('div'); torch.id = 'torch'; $('#night').append(torch);
    addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; torch.style.opacity = 1; torch.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; $('#night').style.setProperty('--px', (e.clientX / innerWidth - 0.5).toFixed(3)); $('#night').style.setProperty('--py', (e.clientY / innerHeight - 0.5).toFixed(3)); }, { passive: true });
    document.documentElement.classList.add('film'); place();
  },
  after() { this.clip === 'pay' ? this.play('wire', 2.6) : this.play(this.clip, this.loop[this.clip] ?? 2.6); },
  play(clip, at = 0) {
    const turn = ++this.turn, v = this.v[1 - this.now], src = `films/${clip}.mp4`; this.clip = clip; v.leaving = false; v.style.objectPosition = { case0: '88%', case2: '88%', case4: '88%', case1: '10%', case3: '10%', case5: '10%', roof: '72%', trade: '62%' }[clip] || '50%';
    return new Promise(done => {
      const go = () => { if (turn !== this.turn) return done(); v.play().catch(() => {}); this.v[this.now].classList.remove('on'); v.classList.add('on'); const old = this.v[this.now]; this.now = 1 - this.now; setTimeout(() => { if (old !== this.v[this.now]) old.pause(); }, 700); done(); };
      const seek = () => { if (Math.abs(v.currentTime - at) < 0.05) return v.readyState > 2 ? go() : v.addEventListener('canplay', go, { once: true }); v.addEventListener('seeked', go, { once: true }); v.currentTime = at; };
      if (v.getAttribute('src') === src && v.readyState > 0) seek(); else { v.src = src; v.addEventListener('loadedmetadata', seek, { once: true }); v.load(); }
      setTimeout(done, 1500);
    });
  },
  go(stop) {
    if (!this.on || stop === this.stop) return; const from = this.order.indexOf(this.stop), to = this.order.indexOf(stop); this.stop = stop;
    this.play(stop === 'contact' && lit ? 'light' : stop, to === 0 && from < 0 || to === from + 1 ? 0 : this.loop[stop] ?? 2.6);
    const next = this.order[to + 1]; if (next) setTimeout(() => { if (this.stop === stop) this.warm.src = `films/${next}.mp4`; }, 1200);
  }
};

/* ── the city ───────────────────────────────────────────── */
let broken = false, city = null, ratio = Math.min(devicePixelRatio || 1, touch ? 1.25 : 1.5), last = 0, slow = 0, count = 0, dirty = 3;
const canvas = $('#city');
function start() {
  if (!window.THREE || !window.createCity) return film.start();
  try {
    const c = document.createElement('canvas').getContext('webgl2'); if (!c) return film.start();
    c.getExtension('WEBGL_lose_context')?.loseContext();
    city = createCity(THREE, { canvas, makeCanvas: (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }), marks: MARKS, samples: 4, still, quality: touch ? 0.5 : 1 });
  } catch (e) { console.warn('The city could not be drawn, so the film plays instead.', e); city = null; return film.start(); }
  city.renderer.debug.onShaderError = () => { broken = true; };
  size(); measure(); place(); city.state.onThunder = thunder;
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); canvas.classList.remove('on'); city = null; film.start(); });
  requestAnimationFrame(t => { last = t; frame(t); canvas.classList.add('on'); });
}
function size() { if (city) { city.resize(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight, ratio); dirty = 3; } }
function frame(t) {
  if (!city) return;
  requestAnimationFrame(frame);
  if (document.hidden) { last = t; return; }
  const dt = Math.min((t - last) / 1000, 0.1); last = t;
  if (still) { if (dirty > 0) { dirty--; city.render(0.016); } return; }
  try { city.render(dt); if (broken) throw new Error('a shader did not compile'); } catch (e) { console.warn('Switching to the film.', e); city = null; canvas.classList.remove('on'); film.start(); return; }
  slow += dt; if (++count === 45) {                                       // drop detail on slower machines
    if (slow / count > 0.026 && ratio > 0.6) { ratio = Math.max(0.6, ratio * 0.8); size(); }
    if (ratio <= 0.6 && slow / count > 0.055) { city = null; canvas.classList.remove('on'); film.start(); return; }   // no real graphics chip: play the film
    slow = count = 0;
  }
}

/* ── words arrive as you reach them ─────────────────────── */
$$('h1 .ln').forEach(l => { const s = l.textContent; l.textContent = ''; [...s].forEach(c => { const i = document.createElement('i'); i.textContent = c === ' ' ? '\u00a0' : c; i.style.setProperty('--n', $$('h1 i').length); l.append(i); }); });
$$('h1 i')[13]?.classList.add('loose');
$$('.words').forEach(w => [...w.children].forEach((c, i) => c.style.setProperty('--i', i)));
const seen = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('seen'); const id = e.target.id; $$('nav a').forEach(a => a.classList.toggle('here', a.hash === '#' + id || (a.hash === '#policy' && e.target.classList.contains('case')))); } }), { rootMargin: '-38% 0px -38% 0px' });
$$('section').forEach(s => seen.observe(s)); window.siteReady = true;

/* ── scroll position to camera stop ─────────────────────── */
let spans = [];
function measure() {
  const vh = innerHeight;
  spans = $$('[data-stop]').map(el => { const top = el.getBoundingClientRect().top + scrollY, slack = Math.max(0, el.offsetHeight - vh);
    return { stop: el.dataset.stop, from: top + slack * 0.12, to: top + slack }; });
}
function place() {
  const y = scrollY; $('.me').classList.toggle('on', y > innerHeight * 0.6);
  if (!spans.length) return;
  let i = spans.findIndex(s => y <= s.to); if (i < 0) i = spans.length - 1;
  const cur = spans[i], prev = spans[i - 1]; let a = cur.stop, b = cur.stop, t = 0;
  if (prev && y < cur.from) { a = prev.stop; t = (y - prev.to) / Math.max(1, cur.from - prev.to); if (still) { a = b = t < 0.5 ? a : b; t = 0; } }
  film.go(t && t < 0.35 ? a : b);
  if (!city) return; const S = city.state; S.a = a; S.b = b; S.t = t;
  if (!lit) S.wake = 0.25 + 0.75 * Math.min(1, y / (document.documentElement.scrollHeight - innerHeight || 1)); dirty = 3;
}
addEventListener('scroll', place, { passive: true });
let sized = innerWidth;
addEventListener('resize', () => { if (touch && innerWidth === sized) { measure(); return; } sized = innerWidth; size(); measure(); place(); });
new ResizeObserver(() => { measure(); place(); }).observe($('main'));

/* ── the visitor's light ────────────────────────────────── */
addEventListener('pointermove', e => { if (!city || (e.pointerType === 'touch')) return; city.pointer.x = e.clientX / innerWidth * 2 - 1; city.pointer.y = 1 - e.clientY / innerHeight * 2; city.pointer.want = 1; dirty = 3; }, { passive: true });
addEventListener('touchmove', e => { if (!city) return; const p = e.touches[0]; city.pointer.x = p.clientX / innerWidth * 2 - 1; city.pointer.y = 1 - p.clientY / innerHeight * 2; city.pointer.want = 1; }, { passive: true });
document.documentElement.addEventListener('pointerleave', () => { if (city) city.pointer.want = 0; });

/* ── the payment ────────────────────────────────────────── */
const BANKS = {
  'Lantern Freight': { bank: 'Harbor Trust', bic: 'HRBTUS33', town: 'Port Merrow' },
  'Kestrel Supply': { bank: 'Northgate Savings', bic: 'NGSVUS44', town: 'Alder Falls' },
  'Vesper Instruments': { bank: 'Old Mint Bank', bic: 'OMNTUS31', town: 'Saltmarsh' }
};
const F = { to: $('#to'), amount: $('#amount'), bic: $('#bic'), town: $('#town'), ref: $('#ref') };
const desk = $('#desk'), gates = $$('#gates li'), settled = new Set(['INV-2041']);
let next = 2042, run = 0;
Object.keys(BANKS).forEach(n => F.to.add(new Option(n, n)));
F.to.onchange = () => { F.bic.value = BANKS[F.to.value].bic; F.town.value = BANKS[F.to.value].town; tidy(); };
Object.values(F).forEach(f => f.addEventListener('input', () => { f.classList.remove('bad', 'mended'); }));
function tidy() { Object.values(F).forEach(f => f.classList.remove('bad', 'mended')); }
function pick(kind) {
  const who = { clean: 'Lantern Freight', bic: 'Kestrel Supply', town: 'Vesper Instruments', twice: 'Lantern Freight' }[kind], b = BANKS[who];
  F.to.value = who; F.bic.value = kind === 'bic' ? 'NGSVUS4' : b.bic; F.town.value = kind === 'town' ? '' : b.town;
  F.amount.value = { clean: '48,250.00', bic: '9,120.00', town: '132,000.00', twice: '48,250.00' }[kind];
  F.ref.value = kind === 'twice' ? 'INV-2041' : 'INV-' + next++; tidy();
  $$('[data-pick]').forEach(p => p.setAttribute('aria-pressed', p.dataset.pick === kind));
}
/* each gate looks at the message and returns a problem, or nothing */
const money = () => Number(F.amount.value.replace(/[$,\s]/g, ''));
const CHECK = [
  () => null,
  () => {
    const m = money(), b = BANKS[F.to.value];
    if (!(m > 0)) return { field: 'amount', code: 'AM01', why: 'The amount is zero or can\'t be read.', plan: 'Nobody here can guess an amount. Ask the sender.', note: `We can't process ${F.ref.value || 'your payment'}: the amount is missing or zero. Please confirm it and send it again.`, act: null };
    if (settled.has(F.ref.value.trim())) return { field: 'ref', code: 'AM05', why: `${F.ref.value} has already settled. This looks like a duplicate.`, plan: 'Stop this one, and tell the sender it was paid the first time.', note: `${F.ref.value} settled earlier. We stopped a second payment with the same reference. If it was meant, please send it with a new one.`, act: null };
    if (!/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(F.bic.value.trim())) return { field: 'bic', code: 'RC01', why: `"${F.bic.value || 'Blank'}" isn't a valid bank code. A BIC has 8 or 11 characters.`, plan: `The directory lists ${b.bank} as ${b.bic}. Use that.`, note: `We corrected the bank code on ${F.ref.value} to ${b.bic} for ${b.bank}. Please update your records.`, act: () => mend('bic', b.bic) };
    if (!F.town.value.trim()) return { field: 'town', code: 'BE04', why: 'The payment has no town for the person being paid.', plan: `${F.to.value} is on file in ${b.town}. Add it.`, note: `${F.ref.value} arrived without a town for ${F.to.value}. We added ${b.town} from our records. Please include it next time.`, act: () => mend('town', b.town) };
  },
  () => { const b = BANKS[F.to.value]; if (F.bic.value.trim().slice(0, 8) !== b.bic) return { field: 'bic', code: 'RC01', why: `${F.bic.value} is a valid shape, but it isn't ${b.bank}, where ${F.to.value} banks.`, plan: `Change it to ${b.bic}.`, note: `The bank code on ${F.ref.value} didn't match ${b.bank}. We corrected it to ${b.bic}.`, act: () => mend('bic', b.bic) }; },
  () => null, () => null
];
const PASS = ['Message arrived', 'Fields check out', 'Bank found', 'Sent to the network', 'Paid'];
function mend(id, v) { F[id].value = v; F[id].classList.remove('bad'); F[id].classList.add('mended'); }
const wait = ms => still ? Promise.resolve() : new Promise(r => setTimeout(r, ms));
const say = (...kids) => { const d = document.createElement('div'); d.append(...kids); desk.replaceChildren(d); return d; };
const el = (t, text, cls) => { const e = document.createElement(t); e.textContent = text; if (cls) e.className = cls; return e; };
const part = (h, p) => { const d = document.createElement('div'); d.append(el('h3', h), el('p', p)); return d; };
function scene3(i, bad, show = 1) { if (!city) return; const S = city.state; S.pkt = i < 0 ? 0 : (i + 0.86) / 5.32; S.pktShow = show; S.alarm = bad ? 1 : 0; S.lit = S.lit.map((_, k) => k < i ? 1 : k === i ? (bad ? -1 : 1) : 0); dirty = 3; }
/* glide the light from gate to gate */
function glide(i, id) { if (film.on) return wait(720); if (!city || still) { scene3(i); return Promise.resolve(); } const S = city.state, a = S.pkt, b = (i + 0.86) / 5.32, t0 = performance.now(), ms = 720;
  return new Promise(done => { (function step(t) { if (id !== run || !city) return done(); const k = Math.min(1, (t - t0) / ms); S.pkt = a + (b - a) * k * k * (3 - 2 * k); k < 1 ? requestAnimationFrame(step) : done(); })(t0); }); }
async function travel(from) {
  const id = ++run; if (from === 0) { gates.forEach(g => { g.className = ''; g.lastElementChild.textContent = ''; }); scene3(-1); desk.replaceChildren(); }
  if (city) { city.state.pktShow = 1; city.state.alarm = 0; }
  if (film.on) { let bad = from; while (bad < 5 && !CHECK[bad]()) bad++; await film.play(bad < 5 ? 'pay' + bad : 'pay', from * 0.89); if (id !== run) return; }
  for (let i = from; i < 5; i++) {
    await glide(i, id); if (id !== run) return;
    const bad = CHECK[i](); gates[i].className = bad ? 'stop' : 'ok'; gates[i].lastElementChild.textContent = bad ? 'Stopped here' : PASS[i]; scene3(i, !!bad);
    if (bad) { F[bad.field].classList.add('bad'); return stop(i, bad, id); }
    await wait(170); if (id !== run) return;
  }
  settled.add(F.ref.value.trim()); if (city) { city.state.pkt = 1; city.state.pktShow = 0; city.pulse(); }
  say(`Paid. $${money().toLocaleString('en-US', { minimumFractionDigits: 2 })} reached ${F.to.value}. Press send again with the same reference and see what happens.`).className = 'said';
}
/* write the note out as if someone were typing it; the full text is there for screen readers */
function type(p) { if (still) return; const s = p.textContent, r = document.createElement('span'), rest = document.createElement('span'); rest.style.opacity = 0; r.setAttribute('aria-hidden', 'true'); rest.setAttribute('aria-hidden', 'true'); p.setAttribute('aria-label', s); p.replaceChildren(r, rest); let n = 0; (function step() { if (!p.isConnected) return; n = Math.min(s.length, n + 2); r.textContent = s.slice(0, n); rest.textContent = s.slice(n); if (n < s.length) setTimeout(step, 22); })(); }
function stop(i, bad, id) {
  const acts = el('div', '', 'acts');
  const back = () => { ++run; if (film.on) film.play('wire', 2.6); say(`${F.ref.value || 'The payment'} went back to the sender with that note. No money moved.`).className = 'said'; if (city) { city.state.pktShow = 0; city.state.alarm = 0; dirty = 3; } };
  if (bad.act) { const y = el('button', 'Approve repair', 'go'); y.type = 'button'; y.onclick = () => { bad.act(); desk.replaceChildren(); $('#send').focus({ preventScroll: true }); travel(i); }; acts.append(y); }
  const n = el('button', bad.act ? 'Send it back' : 'Send it back', bad.act ? 'go quiet' : 'go'); n.type = 'button'; n.onclick = back; acts.append(n);
  const note = part('Note to the sender', bad.note); say(part(`Stopped: ${bad.code}`, bad.why), part('Suggested', bad.plan), note, acts); type(note.lastElementChild);
}
$('#pay').onsubmit = e => { e.preventDefault(); tidy(); travel(0); };
$$('[data-pick]').forEach(b => b.onclick = () => { pick(b.dataset.pick); travel(0); });
pick('clean');

let ac, gain;
/* a low roll a moment after the lightning, only when sound is on */
function thunder() { if (!ac || $('#sound').getAttribute('aria-pressed') !== 'true') return; const n = ac.sampleRate * 3.2 | 0, buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0); let low = 0; for (let i = 0; i < n; i++) { const t = i / n; low = low * 0.996 + (Math.random() * 2 - 1) * 0.004; d[i] = low * 9 * Math.min(1, t * 9) * Math.pow(1 - t, 2.2) * (0.7 + 0.3 * Math.sin(t * 26)); } const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = buf; g.gain.value = 0.5; s.connect(g).connect(ac.destination); s.start(ac.currentTime + 1.1); }
/* ── signal, short version, copy, rain ──────────────────── */
let lit = false;
$('#light').onclick = e => { lit = !lit; e.currentTarget.setAttribute('aria-pressed', lit); e.currentTarget.textContent = lit ? 'Turn it off' : 'Light the signal'; if (film.on) film.play(lit ? 'light' : 'contact', lit ? 0 : 2.6); if (city) { city.state.signalOn.contact = lit; if (lit) { city.state.wake = 1.6; setTimeout(() => city?.release(), still ? 0 : 700); city.pulse(-404); } } place(); };
$('#short').onclick = () => $('#brief').showModal();
$('#brief').onclick = e => { if (e.target === e.currentTarget) e.currentTarget.close(); };
$('#copy').onclick = async e => { const b = e.currentTarget; try { await navigator.clipboard.writeText('saisujith298@gmail.com'); b.textContent = 'Copied'; } catch { b.textContent = 'Select the address to copy it'; } setTimeout(() => b.textContent = 'Copy email', 2200); };
if (window.AudioContext) {
  const b = $('#sound'); b.hidden = false;
  b.onclick = async () => {
    if (!ac) {
      ac = new AudioContext(); gain = ac.createGain(); gain.gain.value = 0; gain.connect(ac.destination);
      const n = ac.sampleRate * 4, buf = ac.createBuffer(2, n, ac.sampleRate);
      for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); let low = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; low = low * 0.985 + w * 0.015; d[i] = w * 0.16 + low * 1.5 + (Math.random() < 0.0009 ? w * 0.5 : 0); } }
      const src = ac.createBufferSource(); src.buffer = buf; src.loop = true; const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3400; src.connect(lp).connect(gain); src.start();
    }
    const on = b.getAttribute('aria-pressed') !== 'true'; try { await ac.resume(); } catch {} b.setAttribute('aria-pressed', on); gain.gain.setTargetAtTime(on ? 0.16 : 0, ac.currentTime, 0.5);
  };
}
start();
addEventListener('load', () => { measure(); place(); });
document.fonts?.ready.then(() => { measure(); place(); });
}
