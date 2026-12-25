/* The night city. createCity(THREE, opts) returns { render, resize, set... }.
   No page markup in here, so it can be drawn off screen as well. */
function createCity(THREE, opts) {
  const { canvas, makeCanvas, context } = opts;
  const quality = opts.quality || 1;
  const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: false, powerPreference: 'high-performance' });
  renderer.autoClear = false;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.3, 900);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp01 = t => Math.min(1, Math.max(0, t));
  const ease = t => t * t * (3 - 2 * t);

  /* a repeatable random, so the skyline is the same on every visit */
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const between = (a, b) => a + (b - a) * rnd();

  const U = {
    time: { value: 0 },
    torch: { value: V(0, 0, -1) }, torchPow: { value: 0 },
    beamFrom: { value: V(0, 0, 0) }, beamTo: { value: V(0, 1, 0) }, beamPow: { value: 0 },
    fogColor: { value: new THREE.Color(0.060, 0.086, 0.118) },
    wake: { value: 0 }, alarm: { value: 0 }, alarmZ: { value: 0 },
    dawn: { value: 0 }, flash: { value: 0 }, flashDir: { value: V(0, 0.25, -1).normalize() }, wave: { value: -99 }, waveZ: { value: 0 },
    trail: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, -1, 0)) }, rush: { value: V(0, 0, 0) }
  };

  const NOISE = `
    float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
      return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
    float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a*noise(p); p = p*2.03 + 17.1; a *= 0.5; } return v; }`;

  /* light shared by every solid thing: moon, street glow, the visitor's torch, the signal beam, fog */
  const LIGHT = `
    uniform vec3 torch, fogColor, beamFrom, beamTo; uniform vec3 flashDir; uniform float torchPow, beamPow, time, alarm, alarmZ, flash;
    vec3 shade(vec3 base, vec3 emit, vec3 w, vec3 n){
      float wy = abs(w.y);
      vec3 toEye = w - cameraPosition; float d = length(toEye); vec3 rd = toEye / d;
      float moon = max(dot(n, normalize(vec3(-0.55, 0.62, -0.42))), 0.0);
      float side = max(dot(n, normalize(vec3(0.75, 0.15, 0.62))), 0.0);
      vec3 l = vec3(0.10, 0.135, 0.18) * (0.35 + 0.65 * smoothstep(0.0, 70.0, wy));
      l += vec3(0.42, 0.55, 0.70) * moon * 0.55 + vec3(0.13, 0.16, 0.21) * side;
      l += vec3(0.95, 0.50, 0.18) * exp(-wy / 7.0) * 0.26;
      float a = dot(rd, torch);
      float cone = smoothstep(0.972, 0.998, a) * torchPow;
      l += vec3(1.0, 0.90, 0.70) * cone * (0.35 + 0.65 * max(dot(n, -rd), 0.0)) * 2.1 * exp(-d * 0.006);
      vec3 bd = normalize(beamTo - beamFrom); vec3 q = w - beamFrom; float t = max(dot(q, bd), 0.0);
      float off = length(q - bd * t);
      l += vec3(1.0, 0.88, 0.62) * beamPow * 0.5 * exp(-off * 0.10);
      l += vec3(1.0, 0.10, 0.06) * alarm * exp(-abs(w.z - alarmZ) * 0.14) * exp(-wy * 0.09) * 1.15 * (0.8 + 0.2 * sin(time * 4.0));
      l += vec3(0.62, 0.76, 1.0) * flash * (0.25 + 1.6 * max(dot(n, flashDir), 0.0));
      vec3 c = base * l + emit * (1.0 + cone * 0.6);
      float f = 1.0 - exp(-pow(d * 0.0078, 1.55));
      f = clamp(f + (1.0 - f) * 0.22 * exp(-wy * 0.05) * smoothstep(20.0, 140.0, d), 0.0, 1.0);
      vec3 fog = mix(fogColor * vec3(1.55, 1.18, 0.92) + vec3(0.030, 0.014, 0.0), fogColor, smoothstep(0.0, 75.0, wy));
      fog += vec3(0.30, 0.38, 0.52) * flash * (0.25 + 0.75 * pow(max(dot(rd, flashDir), 0.0), 3.0));
      fog += vec3(1.0, 0.86, 0.62) * pow(max(a, 0.0), 260.0) * torchPow * 0.16;
      return mix(c, fog, f);
    }`;

  /* ── towers ─────────────────────────────────────────────── */
  const boxes = [], cones = [], drums = [];
  const box = (x, y, z, w, h, d, s, kind = 0) => boxes.push([x, y + h / 2, z, w, h, d, s, kind]);
  const cone = (x, y, z, r, h, s) => cones.push([x, y + h / 2, z, r, h, r, s, 2]);
  const drum = (x, y, z, r, h, s, kind = 1) => drums.push([x, y + h / 2, z, r, h, r, s, kind]);

  function pinnacles(x, y, z, w, d, h, s) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      box(x + sx * w / 2, y - h * 0.5, z + sz * d / 2, 0.55, h * 0.9, 0.55, s, 1);
      cone(x + sx * w / 2, y + h * 0.4, z + sz * d / 2, 0.42, h * 0.9, s);
    }
  }
  function tower(x, z, w, d, h, style) {
    const s = rnd(); let y = 0, tw = w, td = d;
    const tiers = style === 'slab' ? 2 : style === 'needle' ? 6 : 3 + Math.floor(rnd() * 2);
    for (let i = 0; i < tiers; i++) {
      const left = h - y, th = i === tiers - 1 ? left : left * (i === 0 ? between(0.42, 0.56) : between(0.36, 0.5));
      box(x, y, z, tw, th, td, s + i * 0.013);
      box(x, y + th - 0.35, z, tw + 0.5, 0.55, td + 0.5, s, 1);            // cornice
      if (tw > 5) for (const sx of [-1, 1]) {                             // corner buttresses
        box(x + sx * tw * 0.36, y, z, tw * 0.13, th + 0.9, td + 0.55, s, 1);
        box(x, y, z + sx * td * 0.36, tw + 0.55, th + 0.9, td * 0.13, s, 1);
      }
      y += th;
      if (style !== 'plain' && tw > 4.5 && h > 34) pinnacles(x, y, z, tw, td, 2.4 + h * 0.02, s);
      tw *= between(0.66, 0.8); td *= between(0.66, 0.8);
    }
    return { x, z, y, w: tw / 0.73, s };
  }
  function crown(t, kind) {
    const { x, z, y, w, s } = t;
    if (kind === 'spire') { cone(x, y, z, w * 0.62, w * 1.7, s); drum(x, y + w * 1.2, z, 0.12, w * 1.7, s); return y + w * 1.6; }
    if (kind === 'twin') {
      for (const k of [-1, 1]) { box(x + k * w * 0.3, y, z, w * 0.3, w * 0.9, w * 0.42, s); cone(x + k * w * 0.3, y + w * 0.9, z, w * 0.24, w * 1.5, s); }
      return y + w * 1.2;
    }
    if (kind === 'lantern') { drum(x, y, z, w * 0.38, w * 0.3, s); drum(x, y + w * 0.3, z, w * 0.31, w * 0.5, s, 3); drum(x, y + w * 0.8, z, w * 0.40, w * 0.1, s); cone(x, y + w * 0.9, z, w * 0.40, w * 0.95, s); drum(x, y + w * 1.6, z, 0.08, w * 0.8, s); return y + w * 0.55; }
    if (kind === 'needle') { for (let i = 0; i < 5; i++) box(x, y + i * w * 0.42, z, w * (0.7 - i * 0.12), w * 0.45, w * (0.7 - i * 0.12), s, 1); drum(x, y + w * 2, z, 0.16, w * 2.4, s); return y + w * 2.1; }
    if (kind === 'dial') { box(x, y, z, w * 0.9, w * 1.05, w * 0.7, s, 1); cone(x, y + w * 1.05, z, w * 0.6, w * 0.8, s); return y + w * 0.55; }
    if (kind === 'stack') { let yy = y; for (const r of [0.55, 0.44, 0.34, 0.22]) { drum(x + (r * 7 % 1 - 0.4) * 0.5, yy, z, w * r, w * r * 0.62, s); yy += w * r * 0.62; } return yy; }
    return y;
  }

  /* six landmark towers, one for each piece of work */
  const LAND = [
    { x: -23, z: -34, w: 15, d: 15, h: 84, crown: 'spire' },
    { x: 24, z: -74, w: 16, d: 14, h: 80, crown: 'twin' },
    { x: -24, z: -114, w: 15, d: 15, h: 72, crown: 'lantern' },
    { x: 24, z: -154, w: 14, d: 14, h: 86, crown: 'needle', style: 'needle' },
    { x: -24, z: -194, w: 15, d: 15, h: 74, crown: 'dial' },
    { x: 24, z: -234, w: 15, d: 15, h: 66, crown: 'stack' }
  ];
  for (const L of LAND) { const t = tower(L.x, L.z, L.w, L.d, L.h, L.style); L.top = crown(t, L.crown); L.roof = t.y; L.tw = t.w; }

  const near = (x, z, r) => LAND.some(L => Math.abs(L.x - x) < r && Math.abs(L.z - z) < r);
  for (let z = 74; z > -430; z -= 15) {
    for (const side of [-1, 1]) {
      for (let c = 0; c < 7; c++) {
        const x = side * (13.5 + c * 15 + between(-1, 1)), zz = z + between(-1.5, 1.5);
        if (near(x, zz, 15)) continue;
        if (z > 40 && c < 2) continue;                                    // keep the first roof's view open
        if (z < -370 && c < 1) continue;
        const front = c === 0 ? between(14, 30) : c === 1 ? between(20, 44) : between(26, 72);
        const h = (z > 25 ? Math.min(front, 36) : front) * (rnd() < 0.09 && c > 1 ? 1.35 : 1);
        const style = rnd() < 0.3 ? 'slab' : 'mix';
        const t = tower(x, zz, between(10, 13), between(10, 13), h, style);
        const r = rnd();
        if (h > 48) crown(t, r < 0.5 ? 'spire' : r < 0.7 ? 'needle' : 'lantern');
        else if (r < 0.45) {                                              // water tank
          const wx = x + between(-2, 2), wz = zz + between(-2, 2);
          for (const a of [-1, 1]) for (const b of [-1, 1]) drum(wx + a * 0.7, t.y, wz + b * 0.7, 0.09, 1.7, 0.4);
          drum(wx, t.y + 1.6, wz, 1.05, 1.9, 0.4); cone(wx, t.y + 3.5, wz, 1.2, 0.9, 0.4);
        }
      }
    }
  }

  /* the two roofs the visitor stands on, with their projector lamps */
  const ROOF_A = { x: 6.2, y: 53, z: 58 }, ROOF_B = { x: 0, y: 70, z: -404 };
  function roof(R, dir) {
    box(R.x, 0, R.z + dir * 8, 26, R.y - 1.2, 22, 0.31);
    box(R.x, R.y - 1.2, R.z + dir * 8, 27, 1.2, 23, 0.31, 1);
    box(R.x, R.y, R.z - dir * 3.2, 27, 0.8, 0.8, 0.31, 1);                // parapet
    for (const k of [-12.4, -6.2, 6.2, 12.4]) { box(R.x + k, R.y, R.z - dir * 3.2, 1.2, 1.9, 1.2, 0.31, 1); cone(R.x + k, R.y + 1.9, R.z - dir * 3.2, 0.8, 1.5, 0.31); }
    drum(R.x, R.y, R.z, 2.1, 0.32, 0.31); drum(R.x, R.y + 0.32, R.z, 1.5, 0.3, 0.31); drum(R.x, R.y + 0.6, R.z, 0.55, 0.45, 0.31);
  }
  roof(ROOF_A, 1); roof(ROOF_B, -1);

  /* five gates across the avenue: the stations a payment passes */
  const GATES = [-268, -284, -300, -316, -332];
  for (const z of GATES) {
    for (const s of [-1, 1]) { box(s * 5.6, 0, z, 1.0, 7.2, 1.0, 0.2, 1); cone(s * 5.6, 7.2, z, 0.8, 1.8, 0.2); box(s * 5.6, 0, z, 1.6, 0.8, 1.6, 0.2, 1); }
    box(0, 6.3, z, 11.4, 0.5, 0.7, 0.2, 1); box(0, 5.5, z, 11.4, 0.16, 0.4, 0.2, 1);
    box(0, 6.8, z, 6.4, 0.55, 0.7, 0.2, 1); box(0, 7.35, z, 3.4, 0.6, 0.7, 0.2, 1); box(0, 7.95, z, 1.3, 1.0, 0.7, 0.2, 1); cone(0, 8.95, z, 0.7, 1.7, 0.2);
    for (let k = -5; k <= 5; k++) box(k * 1.0, 5.6, z, 0.1, 0.8, 0.12, 0.2, 1);
  }
  /* elevated line on the right */
  for (let z = 60; z > -400; z -= 9) { box(8.7, 0, z, 0.5, 8.6, 0.5, 0.2, 1); box(8.7, 8.4, z, 2.6, 0.35, 0.5, 0.2, 1); }
  box(8.7, 8.7, -170, 2.2, 0.35, 460, 0.2, 1);

  const cityMat = new THREE.ShaderMaterial({
    uniforms: U, extensions: { derivatives: true },
    vertexShader: `
      attribute vec2 info; attribute vec3 dims; varying vec3 vW, vN, vL, vD; varying vec2 vI;
      void main(){
        vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vW = w.xyz; vD = dims; vL = position * dims; vI = info;
        vN = normalize(mat3(instanceMatrix) * (normal / max(dims*dims, vec3(1e-4))));
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: NOISE + LIGHT + `
      varying vec3 vW, vN, vL, vD; varying vec2 vI; uniform float wake, dawn, wave, waveZ; uniform vec4 trail[6];
      void main(){
        float away = length(vW - cameraPosition);
        vec3 n = normalize(vN); float wy = abs(vW.y);
        float grime = noise(vec2(vW.x + vW.z, wy * 0.35) * 0.9) * 0.35 + 0.72;
        vec3 stone = mix(vec3(0.24, 0.27, 0.31), vec3(0.33, 0.30, 0.28), hash(vec2(floor(vI.x * 90.0), 2.0))) * grime;
        vec3 emit = vec3(0.0);
        if (vI.y > 2.5) { float a = atan(vN.z, vN.x) * 14.0 / 3.14159, fa = fwidth(a), fy = fwidth(wy * 0.8); float bars = mix(smoothstep(0.10, 0.10 + fa, abs(fract(a) - 0.5)) , 0.8, clamp(fa, 0.0, 1.0)) * mix(smoothstep(0.08, 0.08 + fy, abs(fract(wy * 0.8) - 0.5)), 0.85, clamp(fy, 0.0, 1.0)); emit = vec3(1.0, 0.66, 0.30) * 0.62 * bars * step(away, dawn); }
        if (vI.y < 0.5 && abs(n.y) < 0.5) {
          bool fx = abs(n.x) > abs(n.z);
          float u = fx ? vL.z : vL.x, wide = fx ? vD.z : vD.x;
          float cols = max(2.0, floor(wide / 0.92)); u = (u / wide + 0.5) * cols; float v = wy / 1.32;
          vec2 id = floor(vec2(u, v)), f = fract(vec2(u, v));
          vec2 fw = fwidth(vec2(u, v)); float far = clamp(max(fw.x, fw.y) * 1.25, 0.0, 1.0);
          float aa = max(fw.x, 0.02), ab = max(fw.y, 0.02);
          float win = smoothstep(0.24 - aa, 0.24 + aa, f.x) * (1.0 - smoothstep(0.76 - aa, 0.76 + aa, f.x))
                    * smoothstep(0.20 - ab, 0.20 + ab, f.y) * (1.0 - smoothstep(0.80 - ab, 0.80 + ab, f.y));
          float pier = smoothstep(0.10 + aa, 0.10 - aa, abs(f.x - 0.02)) ;
          float face = fx ? 3.0 : 7.0; float sx = floor(vI.x * 97.0) * 3.0 + face + ((fx ? n.x : n.z) > 0.0 ? 11.0 : 0.0);
          float r = hash(id + sx), floorLit = step(0.90, hash(vec2(id.y, sx)));
          float share = mix(0.07, 0.30, hash(vec2(sx, 5.0))) * mix(0.55, 1.0, wake);
          vec3 look = (vW - cameraPosition) / away; float warmed = 0.0;
          for (int i = 0; i < 6; i++) warmed = max(warmed, smoothstep(0.984, 0.9985, dot(look, trail[i].xyz)) * trail[i].w);
          float ring = wave > 0.0 ? exp(-pow((length(vec2(vW.x, vW.z - waveZ)) - wave) / 16.0, 2.0)) : 0.0;
          share = min(share + warmed * 0.55 + ring * 0.8, 0.96) * smoothstep(0.0, 26.0, dawn - away - 30.0 * hash(vec2(sx, 8.0)));
          float on = max(step(1.0 - share, r), floorLit * step(0.35, r) * step(0.03, share));
          float flick = step(0.996, hash(id + sx + floor(time * 0.35)));
          on = mix(on, 1.0 - on, flick * step(200.0, dawn)); on *= step(0.001, share);
          vec3 warm = mix(vec3(1.0, 0.56, 0.22), vec3(1.0, 0.80, 0.50), hash(id * 1.7 + sx));
          warm = mix(warm, vec3(0.62, 0.82, 0.95), step(0.93, hash(id * 2.3 + sx)));
          float glow = (0.35 + 0.95 * hash(id * 3.1 + sx)) * (0.65 + 0.35 * f.y);
          float mull = 1.0 - 0.75 * (1.0 - smoothstep(0.02, 0.02 + aa, abs(f.x - 0.5))) * (1.0 - far) - 0.75 * (1.0 - smoothstep(0.02, 0.02 + ab, abs(f.y - 0.62))) * (1.0 - far);
          float blind = step(0.45, hash(id * 5.1 + sx)) * step(1.0 - 0.6 * hash(id * 4.3 + sx), f.y); glow *= mix(1.0, 0.45, blind) * mull;
          vec3 glass = vec3(0.055, 0.080, 0.110);
          vec3 nearC = mix(stone * (0.80 + 0.35 * pier) * mix(1.0, 0.72, step(f.y, 0.20)), glass, win);
          vec3 farE = vec3(1.0, 0.64, 0.32) * 0.36 * share * 0.72;
          emit += mix(warm * glow * on * win, farE, far * far) * 1.05;
          stone = mix(nearC, stone * 0.62, far);
        } else if (abs(n.y) > 0.72) stone *= 0.42;
        else if (vI.y > 1.5 && vI.y < 2.5) {
          float c = fract(wy * 1.7), fwy = fwidth(wy * 1.7);
          stone = mix(vec3(0.17, 0.21, 0.25), vec3(0.20, 0.27, 0.27), hash(vec2(floor(vI.x * 97.0), 9.0))) * grime;
          stone *= mix(1.0, mix(0.55, 1.08, smoothstep(0.0, 0.16 + fwy, c)), 1.0 - clamp(fwy * 1.4, 0.0, 1.0));
        } else {
          float c = fract(wy * 0.9), fwy = fwidth(wy * 0.9);
          stone *= mix(0.86, mix(0.62, 0.92, smoothstep(0.0, 0.07 + fwy, c)), 1.0 - clamp(fwy * 1.6, 0.0, 1.0));
        }
        gl_FragColor = vec4(shade(stone, emit, vW, n), 1.0);
      }`
  });
  const city = new THREE.Group(); scene.add(city);
  function instanced(geo, list) {
    const m = new THREE.InstancedMesh(geo, cityMat, list.length), M = new THREE.Matrix4();
    const info = new Float32Array(list.length * 2), dims = new Float32Array(list.length * 3);
    list.forEach((b, i) => { M.makeScale(b[3], b[4], b[5]); M.setPosition(b[0], b[1], b[2]); m.setMatrixAt(i, M); info.set([(Math.floor((b[6] % 1) * 89) + 0.5) / 97, b[7]], i * 2); dims.set([b[3], b[4], b[5]], i * 3); });
    geo.setAttribute('info', new THREE.InstancedBufferAttribute(info, 2));
    geo.setAttribute('dims', new THREE.InstancedBufferAttribute(dims, 3));
    m.frustumCulled = false; city.add(m); return m;
  }
  instanced(new THREE.BoxGeometry(1, 1, 1), boxes);
  const four = new THREE.ConeGeometry(1, 1, 4, 1); four.rotateY(Math.PI / 4); instanced(four, cones);
  instanced(new THREE.CylinderGeometry(1, 1, 1, 14), drums);

  /* plain solid parts that move: the lamps and the airship */
  const solid = (color, emit = 0) => new THREE.ShaderMaterial({
    uniforms: { ...U, base: { value: new THREE.Color(color) }, em: { value: emit } },
    vertexShader: `varying vec3 vW, vN; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: LIGHT + `uniform vec3 base; uniform float em; varying vec3 vW, vN; void main(){ gl_FragColor = vec4(shade(base, base * em, vW, normalize(vN)), 1.0); }`
  });
  function lamp(R) {
    const g = new THREE.Group(), tilt = new THREE.Group(), steel = solid(0x65707b), dark = solid(0x343d46), brass = solid(0x8c8676);
    const add = (geo, mat, x, y, z, rx = 0, to = tilt) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; to.add(m); return m; };
    const q = Math.PI / 2;
    add(new THREE.CylinderGeometry(1.42, 1.42, 1.5, 48, 1, true), steel, 0, 0, -0.35, -q);
    add(new THREE.CylinderGeometry(1.42, 0.92, 0.7, 48), steel, 0, 0, 0.75, -q);
    add(new THREE.CylinderGeometry(0.92, 0.80, 0.35, 48), dark, 0, 0, 1.27, -q);
    add(new THREE.CylinderGeometry(0.34, 0.26, 0.4, 24), brass, 0, 0, 1.6, -q);
    for (let i = 0; i < 9; i++) add(new THREE.TorusGeometry(1.44, 0.035, 6, 48), dark, 0, 0, -0.85 + i * 0.15);   // cooling fins
    add(new THREE.TorusGeometry(1.46, 0.085, 10, 56), brass, 0, 0, -1.1); add(new THREE.TorusGeometry(1.44, 0.05, 8, 48), brass, 0, 0, 0.42);
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; add(new THREE.BoxGeometry(0.07, 0.07, 0.62), dark, Math.cos(a) * 1.16, Math.sin(a) * 1.16, 0.80); }
    add(new THREE.BoxGeometry(0.5, 0.42, 0.8), dark, 0, 1.55, 0);                                                    // vent hood
    const glass = add(new THREE.CircleGeometry(1.36, 48), solid(0xffe6b0, 0), 0, 0, -1.08); glass.rotation.y = Math.PI;
    for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.26, 0.26, 0.4, 20), brass, s * 1.62, 0, 0).rotation.z = q;
    const yoke = new THREE.Group(); g.add(yoke);
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.2, 2.15, 0.62), dark, s * 1.72, -0.85, 0, 0, yoke);
    add(new THREE.BoxGeometry(3.64, 0.26, 0.7), dark, 0, -1.92, 0, 0, yoke);
    g.add(tilt); g.position.set(R.x, R.y + 2.95, R.z); scene.add(g); return { g, tilt, yoke, glass };
  }
  const lampA = lamp(ROOF_A), lampB = lamp(ROOF_B);

  const ship = new THREE.Group();
  { const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20), solid(0x4a545e)); hull.scale.set(17, 4.1, 4.1); ship.add(hull);
    for (const a of [0, 1, 2, 3]) { const f = new THREE.Mesh(new THREE.BoxGeometry(4.4, 4.2, 0.16), solid(0x3a434c)); f.position.set(-14.5, 0, 0); f.rotation.x = a * Math.PI / 2; f.geometry.translate(0, 2.6, 0); ship.add(f); }
    const cab = new THREE.Mesh(new THREE.BoxGeometry(5, 1.1, 1.5), solid(0x2f363e)); cab.position.y = -4.4; ship.add(cab);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.36, 1.56), solid(0xffb765, 1.6)); glow.position.y = -4.3; ship.add(glow);
    for (const x of [-9, -3, 3, 9]) { const p = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), solid(0xff6a4a, 2.2)); p.position.set(x, 4.15 * Math.sqrt(1 - x * x / 289), 0); ship.add(p); } }
  scene.add(ship);

  const train = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const car = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.7, 8), solid(0x39424b)); car.position.z = i * 8.5; train.add(car);
    for (let k = 0; k < 7; k++) { const w = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.62, 0.72), solid(0xffcf8a, 1.25)); w.position.set(0, 0.22, i * 8.5 - 3.1 + k * 1.03); train.add(w); }
  }
  train.position.set(8.7, 10, 0); city.add(train);

  /* ── sky ────────────────────────────────────────────────── */
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 40, 24), new THREE.ShaderMaterial({
    uniforms: U, side: THREE.BackSide, depthWrite: false,
    vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: NOISE + `
      varying vec3 vD; uniform vec3 torch, fogColor, flashDir; uniform float time, torchPow, flash;
      void main(){
        vec3 d = normalize(vD); float h = max(d.y, 0.0);
        vec3 c = mix(fogColor * 1.45, vec3(0.012, 0.020, 0.034), pow(clamp(h * 1.7, 0.0, 1.0), 0.6));
        c += vec3(0.115, 0.058, 0.018) * exp(-h * 9.0);
        vec2 p = d.xz / (h + 0.16);
        float cl = fbm(p * 0.95 + vec2(time * 0.012, time * 0.006)), cl2 = fbm(p * 2.2 - vec2(time * 0.018, 0.0) + cl);
        float dens = smoothstep(0.36, 0.82, cl * 0.7 + cl2 * 0.42);
        vec3 md = normalize(vec3(-0.50, 0.40, -0.77)); float m = dot(d, md);
        float disc = smoothstep(0.99885, 0.99900, m);
        vec3 moon = vec3(0.92, 0.93, 0.88) * (0.80 + 0.2 * noise(d.xy * 60.0));
        vec3 halo = vec3(0.42, 0.54, 0.66) * (pow(max(m, 0.0), 90.0) * 0.55 + pow(max(m, 0.0), 12.0) * 0.16);
        c = mix(c, moon, disc * (1.0 - dens * 0.72));
        c += halo * (0.35 + 0.85 * dens) * smoothstep(-0.02, 0.10, d.y);
        c = mix(c, c * 0.62 + vec3(0.050, 0.068, 0.090) * (0.5 + cl2), dens * smoothstep(0.02, 0.22, h) * 0.85);
        c += vec3(1.0, 0.88, 0.66) * smoothstep(0.985, 1.0, dot(d, torch)) * torchPow * (0.03 + 0.20 * dens) * smoothstep(0.0, 0.12, h);
        float fd = max(dot(d, flashDir), 0.0); c += vec3(0.60, 0.72, 1.0) * flash * (pow(fd, 26.0) * 0.9 + pow(fd, 5.0) * 0.30) * (0.25 + 1.1 * cl2 * dens);
        gl_FragColor = vec4(c, 1.0);
      }`
  }));
  sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);

  /* ── the signal in the clouds and its beam ──────────────── */
  const marks = opts.marks || [], plate = makeCanvas(384, 384), ink = plate.getContext('2d'), stencil = new THREE.CanvasTexture(plate);
  stencil.minFilter = THREE.LinearFilter; stencil.generateMipmaps = false;
  let cut = { mark: -1, since: 0, drawn: -9 };
  function engrave(mark, now, power) {                                    // redraw the emblem about 30 times a second while it shows
    if (mark !== cut.mark) cut = { mark, since: now, drawn: -9 };
    if (power < 0.05) { cut.since = now; if (cut.drawn > 0 || !marks[mark]) return; }
    if (now - cut.drawn < 0.032 && cut.drawn > 0 && !state.still) return; cut.drawn = now;
    marks[mark](ink, 384, state.still ? 1 : Math.min(1, (now - cut.since) / 1.5), state.still ? 1.1 : now - cut.since); stencil.needsUpdate = true;
  }
  const signal = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: { ...U, map: { value: stencil }, power: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: NOISE + `
      varying vec2 vU; uniform sampler2D map; uniform float power, time;
      void main(){
        vec2 p = vU - 0.5; float r = length(p) * 2.0;
        float c = fbm(vU * 4.2 + vec2(time * 0.05, time * 0.02)), c2 = fbm(vU * 10.0 - vec2(time * 0.06, 0.0));
        vec2 w = vU + (vec2(c, c2) - 0.5) * 0.020;
        float mark = texture2D(map, w).r;
        float disc = smoothstep(0.86, 0.72, r + (c2 - 0.5) * 0.10);
        float halo = exp(-r * r * 2.6) * smoothstep(1.0, 0.72, r) * 0.12;
        float cloud = 0.30 + 0.62 * c * (0.6 + 0.8 * c2);
        float v = disc * (1.0 - mark * 0.93) * cloud * (1.12 - 0.35 * r) + halo * (1.0 - mark * disc);
        gl_FragColor = vec4(vec3(1.0, 0.905, 0.70) * v * power, 1.0);
      }`
  }));
  signal.frustumCulled = false; signal.renderOrder = 5; scene.add(signal);

  const beamGeo = new THREE.CylinderGeometry(1, 0.048, 1, 40, 1, true); beamGeo.translate(0, 0.5, 0);
  const beam = new THREE.Mesh(beamGeo, new THREE.ShaderMaterial({
    uniforms: { ...U, power: signal.material.uniforms.power }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `varying float vY; varying vec3 vW, vN; void main(){ vY = position.y; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * vec3(normal.x, 0.0, normal.z)); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: NOISE + `varying float vY; varying vec3 vW, vN; uniform float power, time;
      void main(){ vec3 rd = normalize(vW - cameraPosition);
        float edge = pow(abs(dot(normalize(vN), rd)), 1.7);
        float dust = 0.62 + 0.6 * noise(vW.xy * 0.22 + time * 0.35) * noise(vW.zy * 0.5 - time * 0.2);
        float a = edge * dust * (0.36 / (0.35 + vY * 2.4)) * smoothstep(1.0, 0.72, vY) * power;
        gl_FragColor = vec4(vec3(1.0, 0.88, 0.64) * a * 0.42, 1.0); }`
  }));
  beam.frustumCulled = false; beam.renderOrder = 6; scene.add(beam);

  /* ── rain ───────────────────────────────────────────────── */
  const drops = Math.round(3000 * quality), rp = new Float32Array(drops * 6), re = new Float32Array(drops * 2);
  for (let i = 0; i < drops; i++) { const a = rnd(), b = rnd(), c = rnd(); rp.set([a, b, c, a, b, c], i * 6); re[i * 2 + 1] = 1; }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3)); rg.setAttribute('end', new THREE.BufferAttribute(re, 1));
  const rain = new THREE.LineSegments(rg, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float end; uniform float time; uniform vec3 rush; varying float vA; varying vec3 vW;
      void main(){ vec3 box = vec3(46.0, 34.0, 46.0); vec3 p = position * box; float sp = 25.0 + 12.0 * position.x;
        p.y -= time * sp; p.x -= time * 2.2; vec3 c = cameraPosition;
        p = mod(p - c, box) - box * 0.5 + c; p.y += end * 0.95; p.x += end * 0.085; p += rush * end; vW = p;
        float d = length(p - c); vA = (0.05 + 0.20 * position.z) * smoothstep(23.0, 8.0, d) * smoothstep(1.0, 3.5, d) * (0.3 + 0.7 * end);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `varying float vA; varying vec3 vW; uniform vec3 torch; uniform float torchPow, alarm;
      void main(){ float t = smoothstep(0.965, 0.998, dot(normalize(vW - cameraPosition), torch)) * torchPow;
        gl_FragColor = vec4(mix(vec3(0.55, 0.68, 0.82), vec3(1.0, 0.86, 0.6), t) * vA * (1.0 + t * 3.0), 1.0); }`
  }));
  rain.frustumCulled = false; rain.renderOrder = 8; scene.add(rain);

  /* ── street: lamps, traffic and the payment itself ──────── */
  const sprite = (color, size) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: { ...U, tint: { value: new THREE.Color(color) }, size: { value: size }, power: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `uniform float size; varying vec2 vU; varying float vF; void main(){ vU = uv - 0.5; vec4 c = modelViewMatrix * vec4(0.0,0.0,0.0,1.0); vF = exp(-pow(length(c.xyz) * 0.0065, 1.5)); c.xy += position.xy * size; gl_Position = projectionMatrix * c; }`,
      fragmentShader: `uniform vec3 tint; uniform float power; varying vec2 vU; varying float vF; void main(){ float r = length(vU) * 2.0; float g = exp(-r * r * 7.0) * 0.55 + exp(-r * r * 90.0) * 2.0; gl_FragColor = vec4(tint * g * power * vF * smoothstep(1.0, 0.7, r), 1.0); }`
    })); m.frustumCulled = false; m.renderOrder = 7; return m;
  };
  function many(list, color, size) {
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv;
    g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(list.flat()), 4)); g.instanceCount = list.length;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...U, size: { value: size }, tint: { value: new THREE.Color(color) } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 at; uniform float size, time; varying vec2 vU; varying float vF; void main(){ vU = uv - 0.5; vec3 p = at.xyz; if (at.w != 0.0) p.z = mod(p.z + time * at.w + 400.0, 460.0) - 400.0; vec4 c = modelViewMatrix * vec4(p, 1.0); vF = exp(-pow(length(c.xyz) * 0.0085, 1.4)); c.xy += position.xy * size; gl_Position = projectionMatrix * c; }`,
      fragmentShader: `uniform vec3 tint; varying vec2 vU; varying float vF; void main(){ float r = length(vU) * 2.0; float g = exp(-r * r * 9.0) * 0.38 + exp(-r * r * 120.0) * 1.8; gl_FragColor = vec4(tint * g * vF * smoothstep(1.0, 0.7, r), 1.0); }`
    })); m.frustumCulled = false; m.renderOrder = 7; city.add(m); return m;
  }
  const posts = []; for (let z = 66; z > -400; z -= 12) for (const s of [-1, 1]) posts.push([s * 6.4, 4.6, z, 0]);
  many(posts, 0xffb060, 3.4);
  const heads = [], tails = [];
  for (let i = 0; i < 54; i++) { const z = -400 + rnd() * 460, sp = between(9, 15), k = rnd() < 0.5 ? 0 : 2.0; for (const e of [-0.45, 0.45]) { heads.push([-1.6 - k + e, 0.55, z, sp]); tails.push([1.6 + k + e, 0.6, z + 13, -sp]); } }
  many(heads, 0xffe2b0, 1.5); many(tails, 0xff3b22, 1.2);
  const gateLights = GATES.map(z => { const g = []; for (let i = 0; i < 9; i++) { const s = sprite(0xffb765, 1.5); s.position.set(-4.4 + i * 1.1, 5.95, z + 0.5); city.add(s); g.push(s); } return g; });
  const packet = sprite(0xffe9b8, 5.2); packet.position.set(0, 1.7, GATES[0] + 14); city.add(packet);
  const tail = Array.from({ length: 14 }, (_, i) => { const s = sprite(0xffc070, 2.6 - i * 0.13); city.add(s); return s; });

  /* ── wet ground with a real reflection ──────────────────── */
  const mirror = new THREE.WebGLRenderTarget(4, 4);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.ShaderMaterial({
    uniforms: { ...U, mirror: { value: mirror.texture }, res: { value: new THREE.Vector2(1, 1) }, use: { value: 1 } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: NOISE + LIGHT + `uniform sampler2D mirror; uniform vec2 res; uniform float use; varying vec3 vW;
      vec2 ring(vec2 p, float k){ vec2 i = floor(p), f = fract(p) - 0.5; float h = hash(i + k); float t = fract(time * (0.9 + h * 0.5) + h * 7.0);
        f += (vec2(hash(i + 3.1 + k), hash(i + 7.7 + k)) - 0.5) * 0.5; float r = length(f); return normalize(f + 1e-4) * sin((r - t * 0.42) * 62.0) * smoothstep(0.07, 0.0, abs(r - t * 0.42)) * (1.0 - t); }
      void main(){
        float d = length(vW - cameraPosition); vec2 p = vW.xz;
        float puddle = smoothstep(0.38, 0.62, fbm(p * vec2(0.42, 0.13)));
        vec2 n = (vec2(noise(p * 3.1), noise(p * 3.1 + 40.0)) - 0.5) * mix(0.030, 0.004, puddle);
        float nearW = smoothstep(46.0, 4.0, d); n += (ring(p * 0.95, 1.0) + ring(p * 1.6 + 4.0, 2.0) * 0.6) * 0.008 * nearW * (0.4 + puddle);
        vec2 uv = gl_FragCoord.xy / res; float k = 1.0 / (1.0 + d * 0.02);
        vec3 r = vec3(0.0);
        for (int i = 0; i < 5; i++) { float o = (float(i) - 1.5) * mix(0.020, 0.005, puddle) * k; r += texture2D(mirror, uv + n * k * 2.2 + vec2(0.0, o)).rgb; }
        r /= 5.0;
        vec3 rd = normalize(vW - cameraPosition); float fr = mix(0.16, 1.0, pow(1.0 - max(-rd.y, 0.0), 3.0));
        float road = step(abs(p.x), 5.4);
        vec3 base = vec3(0.075, 0.082, 0.094) * (0.7 + 0.5 * noise(p * 8.0)) * mix(1.5, 1.0, road);
        float dash = step(abs(p.x), 0.09) * step(0.5, fract(p.y * 0.16)); base += dash * 0.16;
        base += step(abs(abs(p.x) - 5.4), 0.10) * 0.05;
        vec3 c = shade(base, r * fr * use * mix(0.62, 1.0, puddle), vW, vec3(0.0, 1.0, 0.0));
        gl_FragColor = vec4(c, 1.0); }`
  }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);


  /* ── things that move ───────────────────────────────────── */
  /* barriers that drop when a gate stops the payment */
  const stripe = new THREE.ShaderMaterial({ uniforms: U, vertexShader: `varying vec3 vW, vN, vP; void main(){ vP = position; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: LIGHT + `varying vec3 vW, vN, vP; void main(){ float s = step(0.5, fract(vP.x * 1.1 + vP.y * 0.8)); vec3 b = mix(vec3(0.62, 0.60, 0.55), vec3(0.62, 0.07, 0.05), s); gl_FragColor = vec4(shade(b, b * 0.38, vW, normalize(vN)), 1.0); }` });
  const arms = GATES.map(z => [-1, 1].map(s => { const g = new THREE.Group(), geo = new THREE.BoxGeometry(4.9, 0.26, 0.16); geo.translate(-s * 2.45, 0, 0); g.add(new THREE.Mesh(geo, stripe)); g.position.set(s * 5.0, 1.55, z + 0.75); g.userData = { s, a: 1.36 }; g.rotation.z = -s * 1.36; city.add(g); return g; }));

  /* blade signs along the last stretch of the avenue */
  const words = ['HOTEL', 'BANK', 'DINER', 'LOANS', 'CAFE', 'VAULT', 'ROOMS', 'TELLER'], sheet = makeCanvas(1024, 512), sg = sheet.getContext('2d');
  sg.fillStyle = '#000'; sg.fillRect(0, 0, 1024, 512); sg.textAlign = 'center'; sg.textBaseline = 'middle'; sg.fillStyle = '#fff'; sg.strokeStyle = '#fff';
  words.forEach((w, i) => { const step = Math.min(92, 440 / w.length); sg.font = `800 ${step * 0.98}px "Big Shoulders Display", "Arial Narrow", sans-serif`; [...w].forEach((c, k) => sg.fillText(c, i * 128 + 64, 256 + (k - (w.length - 1) / 2) * step)); sg.lineWidth = 4; sg.strokeRect(i * 128 + 14, 12, 100, 488); });
  const signTex = new THREE.CanvasTexture(sheet); signTex.minFilter = THREE.LinearFilter; signTex.generateMipmaps = false;
  const signs = [[-6.5, 7.4, -254, 0, 0xff5a36], [-6.5, 8.2, -276, 2, 0xffb45a], [6.5, 6.0, -262, 1, 0x7fd6d8], [-6.5, 7.0, -292, 5, 0x7fd6d8], [6.5, 6.0, -280, 4, 0xff5a36], [-6.5, 8.0, -308, 6, 0xffb45a], [6.5, 6.0, -298, 3, 0xffb45a], [6.5, 6.0, -324, 7, 0xff5a36], [-6.5, 7.6, -346, 0, 0xff5a36]];
  signs.forEach(([x, y, z, w, col], i) => {
    const geo = new THREE.PlaneGeometry(1.25, 5.0), uv = geo.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setX(k, (w + uv.getX(k)) / 8);
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...U, map: { value: signTex }, tint: { value: new THREE.Color(col) }, k: { value: i * 1.7 } },
      vertexShader: `varying vec2 vU; varying vec3 vW; void main(){ vU = uv; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: NOISE + LIGHT + `uniform sampler2D map; uniform vec3 tint; uniform float k; varying vec2 vU; varying vec3 vW; void main(){ float a = texture2D(map, vU).r; float buzz = 1.0 - 0.85 * step(0.90, noise(vec2(time * 1.7 + k, k))) * step(0.35, noise(vec2(time * 11.0, k))); gl_FragColor = vec4(shade(vec3(0.03), tint * (a * 1.7 + 0.035) * buzz, vW, vec3(0.0, 0.0, 1.0)), 1.0); }` }));
    m.position.set(x, y, z); city.add(m);
  });

  /* steam from the street */
  const puffs = []; for (const [x, z] of [[-3.8, -262], [3.4, -273], [-4.2, -296], [4.0, -309], [-3.0, -328]]) for (let i = 0; i < 5; i++) puffs.push([x, z, i / 5 + rnd() * 0.05, rnd()]);
  { const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv; g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(puffs.flat()), 4)); g.instanceCount = puffs.length;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false,
      vertexShader: `attribute vec4 at; uniform float time; varying vec2 vU; varying float vA, vS; void main(){ float t = fract(time * 0.13 + at.z); vU = uv; vS = at.w * 9.0 + time * 0.1; vA = smoothstep(0.0, 0.15, t) * (1.0 - t) * (1.0 - t); vec4 c = viewMatrix * vec4(at.x + sin(t * 3.0 + at.w * 6.0) * 0.5 + t * 1.1, 0.4 + t * 6.0, at.y, 1.0); c.xy += position.xy * (1.2 + t * 4.4); vA *= smoothstep(1.5, 6.0, -c.z) * exp(c.z * 0.012); gl_Position = projectionMatrix * c; }`,
      fragmentShader: NOISE + `varying vec2 vU; varying float vA, vS; uniform float alarm; void main(){ float r = length(vU - 0.5) * 2.0; float n = fbm(vU * 3.0 + vS); float a = smoothstep(1.0, 0.1, r) * smoothstep(0.25, 0.75, n) * vA * 0.55; gl_FragColor = vec4(mix(vec3(0.46, 0.40, 0.35), vec3(0.75, 0.20, 0.14), alarm * 0.7), a); }` }));
    m.frustumCulled = false; m.renderOrder = 6; scene.add(m); }

  /* other searchlights, far off, and lifts climbing the six towers */
  const far = [[-70, 50, -150, 0.21, 0], [86, 46, -210, 0.17, 2], [40, 44, -330, 0.24, 4]].map(([x, y, z, sp, ph]) => { const m = new THREE.Mesh(beamGeo, beam.material.clone()); m.material.uniforms = { ...U, power: { value: 0.34 } }; m.position.set(x, y, z); m.scale.set(15, 150, 15); m.frustumCulled = false; m.renderOrder = 4; m.userData = { sp, ph }; scene.add(m); return m; });
  const lifts = LAND.map((L, i) => { const s = sprite(0xffd9a0, 1.5); s.userData = { x: L.x - Math.sign(L.x) * (L.w / 2 + 0.5), z: L.z + 2, top: L.h * 0.5, ph: i * 1.3 }; city.add(s); return s; });

  /* bats: one flock that crosses the view and is gone */
  const N = 46, bat = new THREE.InstancedBufferGeometry(), bq = new Float32Array(N * 4);
  bat.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, -0.34, 0.52, 0, -0.10, 0.30, 0, 0.16, 0.52, 0, -0.10, 1.15, 0, 0.12, 0.62, 0, 0.13, 0.52, 0, -0.10, 0.62, 0, 0.13, 0.30, 0, 0.16, 0, 0, -0.34, 0.30, 0, 0.16, 0, 0, 0.30, 0, 0, -0.34, -0.30, 0, 0.16, -0.52, 0, -0.10, -0.52, 0, -0.10, -0.62, 0, 0.13, -1.15, 0, 0.12, -0.52, 0, -0.10, -0.30, 0, 0.16, -0.62, 0, 0.13, 0, 0, -0.34, 0, 0, 0.30, -0.30, 0, 0.16]), 3));
  for (let i = 0; i < N; i++) bq.set([rnd(), rnd(), rnd(), rnd()], i * 4);
  bat.setAttribute('k', new THREE.InstancedBufferAttribute(bq, 4)); bat.instanceCount = N;
  const flock = { from: V(0, 0, 0), dir: V(1, 0, 0), up: V(0, 1, 0), t: 9 };
  const bats = new THREE.Mesh(bat, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...U, from: { value: flock.from }, dir: { value: flock.dir }, go: { value: 9 } },
    vertexShader: `attribute vec4 k; uniform float go, time; uniform vec3 from, dir; varying float vF;
      void main(){ vec3 f = normalize(dir), side = normalize(cross(f, vec3(0.0, 1.0, 0.0))), up = cross(side, f); float t = go * (0.82 + 0.36 * k.x) - k.y * 0.55;
        vec3 c = from + f * t * 58.0 + side * ((k.z - 0.5) * 17.0 * (0.35 + t) + sin(go * 3.4 + k.w * 20.0) * 1.7) + up * ((k.w - 0.5) * 13.0 * (0.3 + t) + sin(go * 4.6 + k.z * 25.0) * 1.3 + t * t * 5.0);
        float beat = sin(go * (22.0 + 9.0 * k.x) + k.y * 30.0); float w = abs(position.x); vec3 p = position * (1.5 + 1.5 * k.z * k.z);
        float lift = beat * (w * 0.72 + w * w * 0.25); vec3 q = c + side * p.x * (1.0 - 0.28 * abs(beat)) + up * lift - f * p.z;
        vF = length(q - cameraPosition); gl_Position = t < 0.0 || t > 3.4 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(q, 1.0); }`,
    fragmentShader: `varying float vF; uniform vec3 fogColor; void main(){ gl_FragColor = vec4(mix(vec3(0.010, 0.014, 0.020), fogColor, 1.0 - exp(-vF * 0.006)), 1.0); }` }));
  bats.frustumCulled = false; bats.renderOrder = 7; scene.add(bats);
  function release() {                                                    // from below the frame, up across the clouds
    const s = rnd() < 0.5 ? -1 : 1; camera.updateMatrixWorld(); const rt = V(1, 0, 0).transformDirection(camera.matrixWorld), up = V(0, 1, 0).transformDirection(camera.matrixWorld), fw = V(0, 0, -1).transformDirection(camera.matrixWorld);
    flock.from.copy(camera.position).addScaledVector(fw, 26).addScaledVector(rt, -s * 26).addScaledVector(up, -13); flock.dir.copy(rt).multiplyScalar(s * 0.72).addScaledVector(up, 0.34).addScaledVector(fw, 0.62).normalize(); flock.t = 0;
  }

  /* ── glow and film finish ───────────────────────────────── */
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), quadScene = new THREE.Scene(); quadScene.add(quad); quad.frustumCulled = false;
  const pass = (fs, uniforms) => new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, vertexShader: `varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`, fragmentShader: `varying vec2 vU; ` + fs });
  const rt = () => new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
  const full = new THREE.WebGLRenderTarget(4, 4, { samples: opts.samples || 0 }), b1 = rt(), b2 = rt(), c1 = rt(), c2 = rt();
  const bright = pass(`uniform sampler2D t; void main(){ vec3 c = texture2D(t, vU).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(0.55, 1.05, l), 1.0); }`, { t: { value: null } });
  const blur = pass(`uniform sampler2D t; uniform vec2 dir; void main(){ vec3 c = texture2D(t, vU).rgb * 0.227; c += (texture2D(t, vU + dir * 1.385).rgb + texture2D(t, vU - dir * 1.385).rgb) * 0.316; c += (texture2D(t, vU + dir * 3.231).rgb + texture2D(t, vU - dir * 3.231).rgb) * 0.0703; gl_FragColor = vec4(c, 1.0); }`, { t: { value: null }, dir: { value: new THREE.Vector2() } });
  const finish = pass(NOISE + `uniform sampler2D t, g1, g2; uniform float time, veil, warm; uniform vec2 texel;
    void main(){ vec3 c = texture2D(t, vU).rgb;
      vec3 e = (texture2D(t, vU + vec2(texel.x, 0.0)).rgb + texture2D(t, vU - vec2(texel.x, 0.0)).rgb + texture2D(t, vU + vec2(0.0, texel.y)).rgb + texture2D(t, vU - vec2(0.0, texel.y)).rgb) * 0.25;
      c = mix(c, e, 0.22);
      c += texture2D(g1, vU).rgb * 0.55 + texture2D(g2, vU).rgb * 0.75;
      c = max(c - 0.006, 0.0); c *= 1.75; c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
      c = pow(max(c, 0.0), vec3(0.90));
      vec2 q = vU - 0.5; c *= 1.0 - dot(q, q) * 0.85;
      c += (hash(vU * 900.0 + fract(time) * 31.0) - 0.5) * ${(0.028 * (opts.grain ?? 1)).toFixed(4)};
      gl_FragColor = vec4(c * (1.0 - veil), 1.0); }`, { t: { value: null }, g1: { value: null }, g2: { value: null }, time: U.time, veil: { value: 0 }, texel: { value: new THREE.Vector2() } });
  function draw(mat, target) { quad.material = mat; renderer.setRenderTarget(target); renderer.render(quadScene, quadCam); }

  let W = 1, H = 1;
  function resize(w, h, ratio) {
    renderer.setPixelRatio(1); W = Math.max(2, Math.round(w * ratio)); H = Math.max(2, Math.round(h * ratio));
    renderer.setSize(W, H, false); camera.aspect = w / h;
    full.setSize(W, H); mirror.setSize(W >> 1, H >> 1); b1.setSize(W >> 2, H >> 2); b2.setSize(W >> 2, H >> 2); c1.setSize(W >> 4, H >> 4); c2.setSize(W >> 4, H >> 4);
    ground.material.uniforms.res.value.set(W, H); finish.uniforms.texel.value.set(1 / W, 1 / H);
  }

  /* ── camera stops ───────────────────────────────────────── */
  /* shift and rise: how far the picture slides so the words have room; tall adds to rise on phones */
  const stops = {
    roof: { pos: V(1.0, 58.2, 70.5), look: V(7.6, 58.6, 40), fov: 52, shift: -0.16, sig: { from: 'A', to: V(20, 108, -120), size: 66, mark: 0 } },
    trade: { pos: V(0, 36, 26), look: V(3, 40, -40), fov: 58, shift: 0, rise: -0.10, tall: 0.12, sig: { from: 'A', to: V(34, 112, -120), size: 64, mark: 0 } },
    wire: { pos: V(-1.6, 2.7, -249), look: V(0.4, 4.3, -293), ride: true, fov: 58, shift: 0, rise: 0.19, tall: 0.06, sig: null },
    record: { pos: V(3, 52, -236), look: V(-34, 45, -300), fov: 56, shift: 0, sig: null },
    contact: { pos: V(0.6, 74.6, -416), look: V(0, 80.5, -380), fov: 56, shift: 0, rise: 0.03, tall: 0.04, sig: { from: 'B', to: V(0, 134, -250), size: 80, mark: 0 } }
  };
  LAND.forEach((L, i) => {
    const s = Math.sign(L.x), y = L.top;
    stops['case' + i] = { pos: V(-s * 9.5, y * 0.60, L.z + 42), look: V(L.x * 0.80, y * 0.90, L.z), fov: 54, shift: s * 0.19, tall: 0.20,
      sig: { from: V(L.x, y, L.z), to: V(L.x - s * 2, y + 44, L.z - 95), size: 56, mark: i + 1, tallTo: V(L.x + s * 24, y + 58, L.z - 95) } };
  });

  const cam = { pos: opts.still ? stops.roof.pos.clone() : stops.roof.pos.clone().add(V(-1.5, 7, 9)), look: stops.roof.look.clone(), fov: 52, shift: 0 };
  const want = { pos: V(), look: V(), fov: 52, shift: 0 };
  const sig = { stop: null, power: 0, lit: 0, from: V(0, 0, 0), to: V(0, 1, 0), size: 60 };
  const pointer = { x: 0.35, y: 0.25, sx: 0.35, sy: 0.25, power: 0, want: 0 };
  const state = { a: 'roof', b: 'roof', t: 0, signalOn: { roof: true, contact: false }, pkt: 0, pktShow: 0, lit: [0, 0, 0, 0, 0], alarm: 0, wake: 0, still: !!opts.still, open: opts.still ? 9 : 0 };
  const move = { ride: 0, roll: 0, kick: 0, was: V(), next: 14, flashAt: 9, trailAt: 0, trailI: 0, batsAt: 16 };
  const Y = V(0, 1, 0), tmp = V(), tmp2 = V();

  function update(dt) {
    U.time.value += state.still ? 0 : dt;
    const time = U.time.value, k = state.still ? 1 : 1 - Math.exp(-dt * (state.open < 4 ? 1.5 : 3.6)), A = stops[state.a], B = stops[state.b], t = ease(clamp01(state.t));
    want.pos.lerpVectors(A.pos, B.pos, t); want.look.lerpVectors(A.look, B.look, t);
    /* on the street the camera rides behind the payment */
    move.ride = lerp(move.ride, state.pktShow || state.alarm ? Math.max(0, state.pkt - 0.17) * 64 : 0, state.still ? 1 : 1 - Math.exp(-dt * 1.9));
    const onStreet = (A.ride ? 1 - t : 0) + (B.ride && state.a !== state.b ? t : 0); want.pos.z -= move.ride * Math.min(1, onStreet); want.look.z -= move.ride * Math.min(1, onStreet);
    /* swing out over the avenue between stops instead of cutting through a tower */
    if (state.a !== state.b) { const mid = Math.sin(t * Math.PI); want.pos.x *= 1 - mid * 0.6; }
    cam.pos.lerp(want.pos, k); cam.look.lerp(want.look, k); cam.fov = lerp(cam.fov, lerp(A.fov, B.fov, t), k);
    pointer.sx = lerp(pointer.sx, pointer.x, state.still ? 1 : 1 - Math.exp(-dt * 7)); pointer.sy = lerp(pointer.sy, pointer.y, state.still ? 1 : 1 - Math.exp(-dt * 7)); pointer.power = lerp(pointer.power, pointer.want, k);
    const portrait = camera.aspect < 1.05;
    tmp.copy(cam.pos).sub(move.was).divideScalar(Math.max(dt, 0.001)); move.was.copy(cam.pos); if (tmp.length() > 400 || state.still) tmp.set(0, 0, 0);
    const speed = Math.min(1, tmp.length() / 70); move.kick = lerp(move.kick, speed, k); move.roll = lerp(move.roll, Math.max(-0.10, Math.min(0.10, -tmp.x * 0.0035)), k); U.rush.value.copy(tmp).multiplyScalar(0.030).clampLength(0, 1.6);
    camera.fov = cam.fov * (portrait ? 1.28 : 1) * (1 + move.kick * 0.14);
    camera.position.copy(cam.pos); camera.position.x += pointer.sx * 0.55; camera.position.y += pointer.sy * 0.28 + Math.sin(time * 0.35) * 0.06;
    camera.lookAt(tmp.copy(cam.look).add(tmp2.set(pointer.sx * 1.0, pointer.sy * 0.7, 0)));
    camera.rotateZ(move.roll);
    const sx = portrait ? 0 : lerp(A.shift, B.shift, t);
    const up = lerp(A.rise || 0, B.rise || 0, t) + (portrait ? lerp(A.tall ?? 0.14, B.tall ?? 0.14, t) : 0);
    camera.setViewOffset(W, H, sx * W, up * H, W, H);
    camera.updateMatrixWorld();
    tmp.set(pointer.sx, pointer.sy, 0.5).unproject(camera).sub(camera.position).normalize(); U.torch.value.copy(tmp); U.torchPow.value = pointer.power;

    /* the city wakes: windows spread outward, then the lamp strikes */
    state.open += dt; U.dawn.value = state.still ? 900 : Math.pow(Math.max(0, state.open - 0.25) / 3.0, 2.2) * 420; const struck = state.open > 1.9;
    /* where the light has been, windows stay on for a while */
    if (time - move.trailAt > 0.16 && pointer.power > 0.2) { move.trailAt = time; move.trailI = (move.trailI + 1) % 6; const v = U.trail.value[move.trailI]; v.set(U.torch.value.x, U.torch.value.y, U.torch.value.z, 1); }
    U.trail.value.forEach(v => { v.w = Math.max(0, v.w - dt * 0.42); });
    /* lightning: one soft swell a long way off, never closer than nine seconds apart */
    if (!state.still && time > move.next && struck) { move.next = time + 11 + rnd() * 13; move.flashAt = 0; U.flashDir.value.set(cam.look.x - cam.pos.x + (rnd() - 0.5) * 60, 14 + rnd() * 12, cam.look.z - cam.pos.z + (rnd() - 0.5) * 20).normalize(); state.onThunder && state.onThunder(); }
    move.flashAt += dt; const fl = move.flashAt; U.flash.value = fl < 1.6 ? Math.min(1, fl / 0.09) * Math.exp(-fl * 2.6) * 0.85 : 0;
    /* bats */
    if (!state.still && time > move.batsAt && struck && !A.ride) { move.batsAt = time + 24 + rnd() * 16; release(); }
    flock.t += dt; bats.visible = flock.t < 4.6; bats.material.uniforms.go.value = flock.t;
    if (U.wave.value > -50) { U.wave.value += dt * 95; if (U.wave.value > 420) U.wave.value = -99; }
    for (const m of far) { const a = Math.sin(time * m.userData.sp + m.userData.ph) * 0.75; m.quaternion.setFromUnitVectors(Y, tmp.set(Math.sin(a), 1.1, -0.25 + Math.cos(time * m.userData.sp * 0.7) * 0.3).normalize()); m.material.uniforms.power.value = 0.30 * clamp01(state.open - 2); }
    for (const l of lifts) { const u = l.userData, h = 0.5 - 0.5 * Math.cos(time * 0.32 + u.ph); l.position.set(u.x, 5 + h * u.top, u.z); }

    /* the signal: swing off one tower and onto the next */
    const name = t < 0.5 ? state.a : state.b, S = stops[name].sig, on = S && state.signalOn[name] !== false && struck;
    if (sig.stop !== name) { sig.power = lerp(sig.power, 0, state.still ? 1 : 1 - Math.exp(-dt * 9)); if (sig.power < 0.03 || !sig.stop) { sig.stop = name; if (S) { sig.size = S.size; sig.to.copy(S.to).add(tmp2.set(S.to.x > 0 ? 60 : -60, -26, 30)); sig.lit = 0; } } }
    else sig.power = lerp(sig.power, on ? 1 : 0, state.still ? 1 : 1 - Math.exp(-dt * (on ? 3.2 : 6)));
    sig.lit = (sig.lit || 0) + (on ? dt : -sig.lit);
    const cur = sig.stop && stops[sig.stop].sig, L = cur && (cur.from === 'A' ? lampA : cur.from === 'B' ? lampB : null);
    if (cur) {
      tmp.copy(portrait && cur.tallTo || cur.to); if (L) { tmp.x += pointer.sx * 26 * (cur.from === 'B' ? -1 : 1); tmp.y += pointer.sy * 9; } sig.to.lerp(tmp, state.still ? 1 : k * 0.7);
      if (L) { sig.from.copy(L.g.position); tmp2.copy(sig.to).sub(sig.from).normalize(); L.tilt.rotation.set(Math.asin(tmp2.y), 0, 0); L.g.rotation.y = Math.atan2(-tmp2.x, -tmp2.z); sig.from.addScaledVector(tmp2, 1.1); } else sig.from.copy(cur.from);
    }
    for (const l of [lampA, lampB]) l.glass.material.uniforms.em.value = L === l ? sig.power * 2.2 : 0;
    signal.position.copy(sig.to); signal.scale.setScalar(sig.size); signal.quaternion.copy(camera.quaternion);
    engrave(cur ? cur.mark : 0, time, sig.power); const strike = state.still || sig.lit > 1 ? 1 : 1 - 0.55 * Math.exp(-Math.pow((sig.lit - 0.30) / 0.07, 2)) - 0.35 * Math.exp(-Math.pow((sig.lit - 0.62) / 0.06, 2));
    signal.material.uniforms.power.value = sig.power * strike * (state.still ? 1 : 0.95 + 0.05 * Math.sin(time * 9) * Math.sin(time * 2.3));
    tmp.copy(sig.to).sub(sig.from); const len = tmp.length(); beam.position.copy(sig.from); beam.quaternion.setFromUnitVectors(Y, tmp.normalize()); beam.scale.set(sig.size * 0.40, len, sig.size * 0.40);
    U.beamFrom.value.copy(sig.from); U.beamTo.value.copy(sig.to); U.beamPow.value = sig.power;

    U.wake.value = lerp(U.wake.value, state.wake, k * 0.4); U.alarm.value = lerp(U.alarm.value, state.alarm, k);
    const p = state.pkt, pz = p < 0 ? GATES[0] + 14 : lerp(GATES[0] + 14, GATES[4] - 10, p); U.alarmZ.value = pz;
    packet.position.z = pz; packet.position.y = 1.7 + Math.sin(time * 5) * 0.06;
    arms.forEach((pair, i) => pair.forEach(g => { const u = g.userData; u.a = lerp(u.a, state.lit[i] < 0 ? 0 : 1.36, state.still ? 1 : 1 - Math.exp(-dt * 7)); g.rotation.z = -u.s * u.a; })); packet.material.uniforms.power.value = lerp(packet.material.uniforms.power.value, state.pktShow, k);
    packet.material.uniforms.tint.value.setRGB(1, lerp(0.90, 0.16, U.alarm.value), lerp(0.70, 0.08, U.alarm.value));
    tail.forEach((s, i) => { s.position.set(0, 1.7, pz + 0.8 + i * 0.75); s.material.uniforms.power.value = packet.material.uniforms.power.value * (1 - i / 14) * 0.6 * clamp01(p * 12); });
    gateLights.forEach((g, i) => g.forEach((s, j) => { const v = state.lit[i]; s.material.uniforms.tint.value.setRGB(1, v < 0 ? 0.12 : 0.72, v < 0 ? 0.07 : 0.38); s.material.uniforms.power.value = lerp(s.material.uniforms.power.value, v ? 1.15 : 0.10, k); }));
    ship.position.set(((time * 2.1 + 110) % 340) - 170, 92 + Math.sin(time * 0.3) * 1.2, -330); ship.rotation.y = 0.12;
    train.position.z = 90 - ((time * 26) % 620);
  }

  function render(dt) {
    update(Math.min(dt, 0.1));
    const low = camera.position.y < 60; ground.material.uniforms.use.value = low ? 1 : 0.0;
    if (low) {                                                            // the city upside down is the reflection
      city.scale.y = -1; city.updateMatrixWorld(true);
      const hide = [ground, rain, beam, signal, ship, lampA.g, lampB.g]; hide.forEach(o => o.visible = false);
      renderer.setRenderTarget(mirror); renderer.setClearColor(0x0f161e, 1); renderer.clear(); renderer.render(scene, camera);
      hide.forEach(o => o.visible = true); city.scale.y = 1; city.updateMatrixWorld(true);
    }
    renderer.setRenderTarget(full); renderer.setClearColor(0x0f161e, 1); renderer.clear(); renderer.render(scene, camera);
    bright.uniforms.t.value = full.texture; draw(bright, b1);
    const bl = (a, b, px) => { blur.uniforms.t.value = a.texture; blur.uniforms.dir.value.set(px / a.width, 0); draw(blur, b); blur.uniforms.t.value = b.texture; blur.uniforms.dir.value.set(0, px / a.height); draw(blur, a); };
    bl(b1, b2, 1); bl(b1, b2, 1.6); blur.uniforms.t.value = b1.texture; blur.uniforms.dir.value.set(1 / b1.width, 1 / b1.height); draw(blur, c1); bl(c1, c2, 1); bl(c1, c2, 2);
    finish.uniforms.t.value = full.texture; finish.uniforms.g1.value = b1.texture; finish.uniforms.g2.value = c1.texture; draw(finish, null);
  }
  /* where a landmark sits on screen, from -1 to 1 */
  const project = i => { const L = LAND[i]; tmp.set(L.x, L.top, L.z).project(camera); return { x: tmp.x, y: tmp.y, seen: tmp.z < 1 }; };
  const pulse = z => { U.waveZ.value = z ?? GATES[4]; U.wave.value = 1; };
  return { render, resize, state, pointer, release, pulse, quiet: update, stops, project, renderer, veil: finish.uniforms.veil, U };
}
if (typeof module !== 'undefined') module.exports = { createCity };
