/*
 * 舞台：月面、星空、地球、花火を貼る空。
 */
const SUN_DIR = new THREE.Vector3(0.75, 0.42, -0.5).normalize(); // 太陽の方向（左うしろから）

// ---- 月面 ----
// 決まった乱数（毎回同じ地形にする）
function seeded(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise2(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const CRATERS = (() => {
  const rnd = seeded(2027), list = [];
  for (let i = 0; i < 90; i++) {
    const a = rnd() * Math.PI * 2, d = 7 + Math.sqrt(rnd()) * 110;
    const r = (0.9 + rnd() ** 3 * 9) * (d > 45 ? 1.6 : 1);
    if (d - r > 3) list.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, r });
  }
  return list;
})();

// 地面の高さ。見た目の地面とキャラクターの足もとの両方で使う
function groundHeight(x, z) {
  const d = Math.hypot(x, z);
  let h = (noise2(x * 0.07, z * 0.07) - 0.5) * 1.3 + (noise2(x * 0.31 + 9, z * 0.31) - 0.5) * 0.22;
  for (const c of CRATERS) {
    const k = Math.hypot(x - c.x, z - c.z) / c.r;
    if (k > 1.7) continue;
    const rim = c.r * 0.09;
    h += k < 1 ? (k * k * (rim + c.r * 0.17) - c.r * 0.17) : rim * (1 - smooth(1, 1.7, k));
  }
  h += smooth(80, 190, d) * (8 + 20 * noise2(x * 0.02 + 5, z * 0.02 + 3)); // 遠くの山
  return h - (d * d) / 1300;                                                  // 月の丸み
}

function buildMoon(scene) {
  const moon = new THREE.Group();
  // 中心ほど細かい、円形の網目
  const SEG = 240, radii = [];
  for (let i = 0; i <= 105; i++) radii.push(i * 0.55);
  while (radii[radii.length - 1] < 330) radii.push(radii[radii.length - 1] * 1.03);
  const pos = [], uv = [], color = [], index = [];
  radii.forEach((r, i) => {
    for (let j = 0; j < SEG; j++) {
      const a = (j / SEG) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r;
      pos.push(x, groundHeight(x, z), z);
      uv.push(x / 7, z / 7);
      const s = 0.75 + 0.35 * noise2(x * 0.045 + 40, z * 0.045);
      color.push(s, s * 0.985, s * 0.96);
      if (i === 0) continue;
      const k = (j + 1) % SEG, p = (i - 1) * SEG, q = i * SEG;
      index.push(p + j, p + k, q + j, p + k, q + k, q + j);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, ...dustTextures() }));
  ground.receiveShadow = true;
  moon.add(ground);

  // 石ころ
  const rnd = seeded(77), COUNT = 260;
  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0x8f8d89, flatShading: true }), COUNT);
  const m = new THREE.Object3D();
  for (let i = 0; i < COUNT; i++) {
    const a = rnd() * Math.PI * 2, d = 4 + rnd() * 80;
    const s = d > 46 ? 0.2 + rnd() ** 3 * 2.2 : 0.04 + rnd() ** 3 * 0.24; // 歩ける範囲は小石だけ
    m.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
    m.position.y = groundHeight(m.position.x, m.position.z) + s * 0.25;
    m.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6);
    m.scale.set(s, s * (0.6 + rnd() * 0.4), s * (0.7 + rnd() * 0.5));
    m.updateMatrix();
    rocks.setMatrixAt(i, m.matrix);
  }
  rocks.castShadow = rocks.receiveShadow = true;
  rocks.frustumCulled = false;
  moon.add(rocks);
  scene.add(moon);
  return moon;
}

// 月の砂の模様と凹凸
function dustTextures() {
  const N = 512, rnd = seeded(5);
  const height = new Float32Array(N * N).fill(0.5);
  const at = (x, y) => ((y + N) % N) * N + ((x + N) % N);
  for (let i = 0; i < N * N; i++) height[i] += (rnd() - 0.5) * 0.16;
  for (let n = 0; n < 420; n++) { // 小さなくぼみ
    const cx = Math.floor(rnd() * N), cy = Math.floor(rnd() * N), r = 2 + rnd() ** 4 * 26;
    for (let y = -Math.ceil(r * 1.4); y <= r * 1.4; y++) for (let x = -Math.ceil(r * 1.4); x <= r * 1.4; x++) {
      const k = Math.hypot(x, y) / r;
      if (k < 1.4) height[at(cx + x, cy + y)] += k < 1 ? (k * k - 0.8) * 0.3 : 0.06 * (1.4 - k) / 0.4;
    }
  }
  // 凹凸用はざらつきをならしておく（近くで見たときに四角い粒が目立たないように）
  let soft = height;
  for (let n = 0; n < 3; n++) {
    const next = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      next[at(x, y)] = (soft[at(x, y)] * 2 + soft[at(x - 1, y)] + soft[at(x + 1, y)] + soft[at(x, y - 1)] + soft[at(x, y + 1)]) / 6;
    }
    soft = next;
  }
  const make = (height, lo, hi, srgb) => {
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d'), img = g.createImageData(N, N);
    for (let i = 0; i < N * N; i++) {
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = lo + (hi - lo) * Math.min(1, Math.max(0, height[i]));
      img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: make(height, 125, 205, true), bumpMap: make(soft, 0, 255, false), bumpScale: 0.035 };
}

// ---- 星空 ----
function buildStars(scene) {
  const pos = [], color = [], c = new THREE.Color(), v = new THREE.Vector3();
  const tilt = new THREE.Euler(0.9, 0.3, 0.5);
  for (let i = 0; i < 4200; i++) {
    v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
    if (v.lengthSq() > 1 || v.lengthSq() < 0.01) { i--; continue; }
    if (i % 2) v.y *= 0.16;                    // 半分は天の川に寄せる
    v.normalize().applyEuler(tilt).multiplyScalar(900);
    pos.push(v.x, v.y, v.z);
    const b = (i % 2 ? 0.12 : 0.2) + Math.random() ** 6 * 0.9;
    c.setHSL(Math.random() < 0.3 ? 0.08 : 0.6, 0.5, 0.8).multiplyScalar(b);
    color.push(c.r, c.g, c.b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  const stars = new THREE.Points(geo, new THREE.PointsMaterial({ size: 1.8, sizeAttenuation: false, vertexColors: true, depthWrite: false }));
  stars.frustumCulled = false;
  stars.renderOrder = -2;
  scene.add(stars);
  return stars;
}

// ---- 地球（半径1で作り、scale で大きさを決める） ----
// ガラス玉の中に、青い海・緑と茶色の大陸・うねる白い雲が閉じ込められている。すべてシェーダーで描く
function noiseTexture() {
  const N = 32, data = new Uint8Array(N * N * N), rnd = seeded(12);
  for (let i = 0; i < data.length; i++) data[i] = rnd() * 256;
  const t = new THREE.Data3DTexture(data, N, N, N);
  t.format = THREE.RedFormat;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}
function buildEarth(scene) {
  const earth = new THREE.Group();
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { tex: { value: noiseTexture() }, time: { value: 0 }, right: { value: new THREE.Vector3() }, up: { value: new THREE.Vector3() }, front: { value: new THREE.Vector3() } },
    vertexShader: `
      varying vec2 q;
      void main() { q = position.xy * 1.4; gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy * 1.4, 0.0, 1.0); }`,
    fragmentShader: `
      precision highp float; precision highp sampler3D;
      uniform sampler3D tex; uniform float time; uniform vec3 right, up, front;
      varying vec2 q;
      float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return texture(tex, (i + f + 0.5) / 32.0).r; }
      float fbm(vec3 p) {
        float s = 0.0, a = 0.5;
        for (int i = 0; i < 5; i++) { s += a * n3(p); p = p.yzx * 2.03 + 7.3; a *= 0.52; }
        return s;
      }
      vec3 turn(vec3 p, vec3 axis, float a) { return p * cos(a) + cross(axis, p) * sin(a) + axis * dot(axis, p) * (1.0 - cos(a)); }
      vec3 spinY(vec3 p, float a) { float s = sin(a), c = cos(a); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
      // 低気圧の渦。中心のまわりをねじる
      vec3 swirl(vec3 p, vec3 c, float size, float power) {
        c = normalize(c);
        vec3 d = p - c;
        return turn(p, c, power * exp(-dot(d, d) / (size * size)));
      }
      // 雲の濃さ。渦とうねりで形を変え続ける
      float cloud(vec3 p) {
        float w = sin(time * 0.13) * 0.5;
        p = swirl(p, vec3(0.5, -0.62, 0.6), 0.42, 3.4 + w);
        p = swirl(p, vec3(-0.6, -0.6, 0.5), 0.40, 3.0 - w);
        p = swirl(p, vec3(0.1, -0.7, -0.7), 0.45, 3.4 + w);
        p = swirl(p, vec3(-0.8, 0.35, -0.5), 0.36, -3.0 + w);
        p = swirl(p, vec3(0.75, 0.45, 0.45), 0.34, -2.8 - w);
        vec3 a = vec3(p.x, p.y * 1.7, p.z) * 1.9;
        float t = time * 0.07;
        vec3 warp = vec3(n3(a * 1.3 + vec3(0.0, t, 3.0)), n3(a * 1.3 + vec3(5.0, 1.0, -t)), n3(a * 1.3 + vec3(t, 9.0, 2.0))) - 0.5;
        float f = fbm(a * 1.25 + warp * 2.1 + vec3(0.0, 0.0, t * 0.6));
        float fine = n3(a * 11.0 + warp * 7.0) * 0.6 + n3(a * 24.0 + warp * 9.0) * 0.4;
        float south = smoothstep(-0.25, -0.95, p.y) * 0.13;              // 写真のように南側に雲が多い
        return smoothstep(0.50, 0.70, f + south + (fine - 0.5) * 0.2);
      }
      vec3 toWorld(vec2 v, float r2) { return right * v.x + up * v.y + front * sqrt(max(0.0, r2 - dot(v, v))); }
      void main() {
        float r = length(q);
        vec3 lightDir = normalize(right * -0.45 + up * 0.5 + front * 0.85);
        // 球を包む空気のモヤ。ゆっくり流れて、濃いところと薄いところができる
        vec2 way = q / max(r, 0.001);
        float drift = n3(vec3(way * 2.4, time * 0.10)) * 0.6 + n3(vec3(way * 6.0, r * 7.0 - time * 0.16)) * 0.4;
        float sunny = 0.70 + 0.30 * smoothstep(-0.8, 0.8, dot(way, normalize(vec2(-0.45, 0.5))));
        if (r > 1.0) {
          float h = r - 1.0;
          float a = exp(-h * 34.0) * 0.36 + exp(-h * 8.0) * (0.24 + 0.72 * drift);
          a *= sunny * smoothstep(0.38, 0.16, h);
          gl_FragColor = vec4(mix(vec3(0.72, 0.87, 1.0), vec3(0.28, 0.55, 1.0), smoothstep(0.0, 0.16, h)), a);
          return;
        }
        // ガラスの屈折で、中の球は縁ほど引き伸ばされて見える
        vec2 v = q * (0.93 + 0.05 * r * r);
        vec3 n = toWorld(v, 1.0);
        float spin = time * 0.045;
        vec3 g = spinY(n, spin);                                         // 自転する地面
        // 海と大陸
        float h = fbm(g * 1.55 + vec3(3.1, 7.7, 1.3)) + (fbm(g * 5.0 + 20.0) - 0.5) * 0.22;
        float land = smoothstep(0.525, 0.54, h);
        vec3 sea = mix(vec3(0.02, 0.17, 0.50), vec3(0.06, 0.42, 0.80), smoothstep(0.36, 0.54, h));
        float dry = smoothstep(0.42, 0.60, n3(g * 2.6 + 11.0) + (fbm(g * 8.0) - 0.5) * 0.5);
        vec3 soil = mix(vec3(0.18, 0.40, 0.14), vec3(0.62, 0.38, 0.21), dry) * (0.75 + 0.6 * fbm(g * 14.0));
        vec3 c = mix(sea, soil, land);
        // 地面に落ちる雲の影
        vec3 cs = spinY(n, spin * 0.8);
        c *= 1.0 - 0.45 * cloud(normalize(cs + spinY(lightDir, spin * 0.8) * 0.05));
        // 奥から手前へ、深さの違う雲を重ねる（ガラスの中の靄）
        for (int i = 0; i < 3; i++) {
          float k = float(i), rad = 0.90 + k * 0.05;
          vec3 p = r < rad ? toWorld(v, rad * rad) / rad : normalize(toWorld(v, 1.0));
          float d = cloud(spinY(p, spin * (0.8 + k * 0.1)) + k * 0.012);
          c = mix(c, vec3(0.80 + 0.1 * k, 0.87 + 0.065 * k, 0.97 + 0.015 * k), d * (0.34 + 0.18 * k));
        }
        float mist = n3(n * 2.2 + vec3(time * 0.05, 0.0, -time * 0.04));
        c = mix(c, vec3(0.62, 0.80, 1.0), 0.05 + 0.13 * mist);
        // 光のあたり方
        vec3 glass = toWorld(q, 1.0);
        float lit = dot(glass, lightDir);
        c *= 0.30 + 0.85 * smoothstep(-0.35, 0.75, lit);
        // ガラスの縁の光と、表面の映り込み
        float rim = pow(1.0 - dot(glass, front), 2.6);
        c += vec3(0.40, 0.66, 1.0) * rim * (0.35 + 0.75 * smoothstep(-0.5, 0.6, lit));
        vec3 halfway = normalize(lightDir + front);
        float sp = max(0.0, dot(glass, halfway));
        c += vec3(1.0) * (pow(sp, 900.0) * 0.9 + pow(sp, 60.0) * 0.20);
        c += vec3(0.5, 0.75, 1.0) * 0.28 * smoothstep(0.04, 0.0, abs(length(q - vec2(-0.05, 0.05)) - 0.90)) * smoothstep(0.1, 1.0, dot(normalize(q), vec2(0.7, -0.7)));
        c = mix(c, vec3(0.70, 0.86, 1.0), smoothstep(0.78, 1.0, r) * (0.15 + 0.45 * drift) * sunny); // 縁にかかるモヤ
        c = mix(c, vec3(0.72, 0.87, 1.0) * min(1.0, (0.60 + 0.72 * drift) * sunny), smoothstep(0.955, 1.0, r)); // 外のモヤへなめらかにつなぐ
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  disc.renderOrder = -1;
  disc.frustumCulled = false;
  earth.add(disc);
  // いつもカメラの方を向けて、玉に見せる
  earth.update = (dt, camera) => {
    const u = material.uniforms, front = u.front.value.copy(camera.position).sub(earth.position).normalize();
    u.time.value += dt;
    u.right.value.set(0, 1, 0).cross(front).normalize();
    u.up.value.copy(front).cross(u.right.value);
    earth.lookAt(camera.position);
  };
  scene.add(earth);
  return earth;
}

// ---- 花火の空 ----
// fireworks.js の絵を画面いっぱいに貼る。奥行きは「いちばん奥」なので、月面とロボットの向こう側に見える
function buildFireworkSky(scene, source) {
  const map = new THREE.CanvasTexture(source);
  map.premultiplyAlpha = true;
  map.generateMipmaps = false;
  map.minFilter = THREE.LinearFilter;
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { map: { value: map } }, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.99999, 1.0); }',
    fragmentShader: 'uniform sampler2D map; varying vec2 vUv; void main() { gl_FragColor = texture2D(map, vUv); }',
  }));
  sky.frustumCulled = false;
  sky.renderOrder = 1;      // 地球（-1）のあとに描く
  sky.visible = false;
  sky.map = map;
  scene.add(sky);
  return sky;
}
