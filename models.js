/*
 * MagicaVoxel (.vox) の単一モデルを読み、three.js のジオメトリにする。
 * アニメのコマを差し替えて使うので、境界ボックスではなく固定の原点で揃える。
 * vox は z が上・-y が正面。three.js では y が上・+z が正面になる。
 */

function parse(buffer) {
  const dv = new DataView(buffer);
  const id = (p) => String.fromCharCode(dv.getUint8(p), dv.getUint8(p + 1), dv.getUint8(p + 2), dv.getUint8(p + 3));
  if (id(0) !== 'VOX ') throw new Error('Not a VOX file');
  let size = null, voxels = null, count = 0, palette = null;
  let pos = 20; // "VOX " + version + MAIN ヘッダ
  while (pos + 12 <= buffer.byteLength) {
    const chunk = id(pos);
    const contentLen = dv.getInt32(pos + 4, true);
    const childLen = dv.getInt32(pos + 8, true);
    const p = pos + 12;
    if (chunk === 'SIZE' && !size) {
      size = { x: dv.getInt32(p, true), y: dv.getInt32(p + 4, true), z: dv.getInt32(p + 8, true) };
    } else if (chunk === 'XYZI' && !voxels) {
      count = dv.getInt32(p, true);
      voxels = new Uint8Array(buffer, p + 4, count * 4);
    } else if (chunk === 'RGBA') {
      palette = new Uint8Array(buffer, p, 256 * 4);
    }
    pos += 12 + contentLen + childLen;
  }
  if (!voxels) throw new Error('VOX file has no model');
  return { size, voxels, count, palette };
}

// 面の表（vox 空間）。s は焼き込みの陰影
const FACES = [
  { n: [1, 0, 0], c: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], s: 0.80 },
  { n: [-1, 0, 0], c: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], s: 0.80 },
  { n: [0, 1, 0], c: [[1, 1, 0], [0, 1, 0], [0, 1, 1], [1, 1, 1]], s: 0.88 },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], s: 0.88 },
  { n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], s: 1.00 },
  { n: [0, 0, -1], c: [[0, 1, 0], [1, 1, 0], [1, 0, 0], [0, 0, 0]], s: 0.55 },
];

const key = (x, y, z) => x | (y << 8) | (z << 16);

/*
 * opts.scale: 1ボクセルの大きさ
 * opts.pivot: 原点にする vox 座標 {x, y}（高さは z=0 が地面）
 * opts.unshaded: 陰影を付けない色（発光部分）の "RRGGBB" 一覧
 */
function buildGeometry(data, opts) {
  const { scale, pivot } = opts;
  const unshaded = new Set((opts.unshaded || []).map((h) => parseInt(h, 16)));
  const v = data.voxels;
  const filled = new Set();
  for (let i = 0; i < data.count; i++) filled.add(key(v[i * 4], v[i * 4 + 1], v[i * 4 + 2]));

  const positions = [], normals = [], colors = [], indices = [];
  const surfacePos = [], surfaceColor = []; // 表面ボクセルの中心と色（燃える演出などに使う）
  const c = new THREE.Color();
  for (let i = 0; i < data.count; i++) {
    const x = v[i * 4], y = v[i * 4 + 1], z = v[i * 4 + 2];
    const pi = (v[i * 4 + 3] - 1) & 255;
    const r8 = data.palette[pi * 4], g8 = data.palette[pi * 4 + 1], b8 = data.palette[pi * 4 + 2];
    const flat = unshaded.has((r8 << 16) | (g8 << 8) | b8);
    c.setRGB(r8 / 255, g8 / 255, b8 / 255).convertSRGBToLinear();
    let exposed = false;
    for (const f of FACES) {
      const nx = x + f.n[0], ny = y + f.n[1], nz = z + f.n[2];
      if (nx >= 0 && ny >= 0 && nz >= 0 && nx < 256 && ny < 256 && nz < 256 && filled.has(key(nx, ny, nz))) continue;
      exposed = true;
      const base = positions.length / 3;
      const s = flat ? 1.6 : f.s;
      for (const corner of f.c) {
        positions.push((x + corner[0] - pivot.x) * scale, (z + corner[2]) * scale, -(y + corner[1] - pivot.y) * scale);
        normals.push(f.n[0], f.n[2], -f.n[1]);
        colors.push(c.r * s, c.g * s, c.b * s);
      }
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    if (exposed) {
      surfacePos.push((x + 0.5 - pivot.x) * scale, (z + 0.5) * scale, -(y + 0.5 - pivot.y) * scale);
      surfaceColor.push(c.r, c.g, c.b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  geo.userData.voxels = { positions: new Float32Array(surfacePos), colors: new Float32Array(surfaceColor), count: surfacePos.length / 3, size: scale };
  return geo;
}

// assets.js に入っている .vox を読む
function loadModel(name, opts) {
  const text = atob(ASSETS.vox[name]);
  const bytes = Uint8Array.from(text, (ch) => ch.charCodeAt(0));
  return buildGeometry(parse(bytes.buffer), opts);
}
function loadFrames(anim, count, opts) {
  return Array.from({ length: count }, (_, i) => loadModel(`${anim}_${String(i + 1).padStart(2, '0')}`, opts));
}

/*
 * 敵キャラ：キョンシー。
 * 前へのジャンプでしか進めない。向きを変えるときは止まって、その場でジャンプしながら回る。
 */

// コマ: 直立, 沈む, 深く沈む, 空中, 着地, 戻る
const PREP = 0.2, AIR = 0.95, LAND = 0.2, REST = 0.25; // 秒（月の重力なので滞空が長い）
const HOP_DIST = 2.3, HOP_HEIGHT = 1.1;                // 前へ跳ぶ距離と高さ (m)
const TURN_STEP = Math.PI / 4, TURN_HEIGHT = 0.4;     // その場ジャンプ1回で回る角度と高さ
const FACE_TOLERANCE = 0.26;          // これ以上ずれていたら先に向きを直す (rad)
const STOP_DIST = 1.2;                // プレイヤーにここまで近づいたら止まる (m)
const HIT_FLASH = 0.12, HIT_STUN = 0.6;
const HIT_POINTS = 3;                 // この回数だけ光線が当たると燃えて消える

const JIANGSHI_RADIUS = 0.35;

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

class Jiangshi {
  constructor(geometries, x, z, heading) {
    this.group = new THREE.Group();
    this.material = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.meshes = geometries.map((geo) => {
      const mesh = new THREE.Mesh(geo, this.material);
      mesh.castShadow = true;
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    });
    this.group.position.set(x, 0, z);
    this.heading = heading;
    this.phase = 'rest';
    this.t = Math.random() * REST;    // 何体かいても跳ぶタイミングがそろわないようにずらす
    this.hop = null;                  // { turn, dist, height }
    this.progress = 0;                // 空中にいる間の進み具合 0..1
    this.stun = 0;
    this.flash = 0;
    this.hp = HIT_POINTS;
    this.dead = false;                // 倒されたら true。呼び出し側が取り除く
    this.detour = 0;                  // 障害物を避ける残り手数
    this.detourSide = Math.random() < 0.5 ? 1 : -1;
    this.show(0);
  }

  get position() { return this.group.position; }

  show(index) {
    if (this.shown === index) return;
    if (this.shown !== undefined) this.meshes[this.shown].visible = false;
    this.meshes[index].visible = true;
    this.shown = index;
  }

  // 次のジャンプを決める。跳ぶ必要がなければ null
  plan(target) {
    if (this.detour === 2) return { turn: this.detourSide * TURN_STEP * 1.5, dist: 0, height: TURN_HEIGHT };
    if (this.detour === 1) return { turn: 0, dist: HOP_DIST, height: HOP_HEIGHT };
    const dx = target.x - this.position.x, dz = target.z - this.position.z;
    const diff = wrapAngle(Math.atan2(dx, dz) - this.heading);
    if (Math.abs(diff) > FACE_TOLERANCE) {
      return { turn: Math.sign(diff) * Math.min(Math.abs(diff), TURN_STEP), dist: 0, height: TURN_HEIGHT };
    }
    const dist = Math.hypot(dx, dz);
    if (dist > STOP_DIST) return { turn: 0, dist: Math.min(HOP_DIST, dist - STOP_DIST + 0.05), height: HOP_HEIGHT };
    return null;
  }

  // world = { target: プレイヤーの位置, collide(pos, radius), groundHeight(x, z), onLand(enemy) }
  update(dt, world) {
    this.t += dt;

    if (this.flash > 0) {
      this.flash -= dt;
      this.material.color.setScalar(this.flash > 0 ? 3 : 1);
    }
    if (this.phase === 'rest') {
      this.show(0);
      this.position.y = world.groundHeight(this.position.x, this.position.z);
      if (this.t < REST + this.stun) return;
      this.stun = 0;
      this.hop = this.plan(this.goal ?? world.target); // goal は道案内で決めた次の点。なければプレイヤーへまっすぐ
      if (!this.hop) return;
      if (this.detour > 0) this.detour--;
      this.phase = 'prep';
      this.t = 0;
    } else if (this.phase === 'prep') {
      this.show(this.t < PREP / 2 ? 1 : 2);
      if (this.t < PREP) return;
      this.phase = 'air';
      this.t = 0;
      this.progress = 0;
      this.moved = 0;
    } else if (this.phase === 'air') {
      this.show(3);
      const k = Math.min(1, this.t / AIR), step = k - this.progress;
      this.progress = k;
      this.heading += this.hop.turn * step;
      const before = this.position.clone();
      this.position.x += Math.sin(this.heading) * this.hop.dist * step;
      this.position.z += Math.cos(this.heading) * this.hop.dist * step;
      world.collide(this.position, JIANGSHI_RADIUS);
      this.moved += Math.hypot(this.position.x - before.x, this.position.z - before.z);
      const floorY = world.groundHeight(this.position.x, this.position.z); // 歩道などの床の高さ
      this.position.y = floorY + 4 * this.hop.height * k * (1 - k);
      if (k < 1) return;
      this.position.y = floorY;
      // ほとんど進めなかったら障害物に当たっている。横を向いて一歩ずれる
      if (this.hop.dist > 0.5 && this.moved < this.hop.dist * 0.3) this.detour = 2;
      this.phase = 'land';
      this.t = 0;
      world.onLand(this);
    } else if (this.phase === 'land') {
      this.show(this.t < LAND / 2 ? 4 : 5);
      if (this.t < LAND) return;
      this.phase = 'rest';
      this.t = 0;
    }
    this.group.rotation.y = this.heading;
  }

  // 光線が当たった：白く光って、次のジャンプが少し遅れる。
  // 3発目で燃え尽きる。そのときは true を返す（燃える演出は呼び出し側が出す）
  onHit() {
    this.hp--;
    if (this.hp <= 0) {
      this.dead = true;
      return true;
    }
    this.flash = HIT_FLASH;
    this.stun = HIT_STUN;
    return false;
  }

  // いま表示しているコマの表面ボクセル
  get voxels() { return this.meshes[this.shown].geometry.userData.voxels; }

  dispose() {
    this.group.removeFromParent();
    this.material.dispose();
  }
}

/*
 * ボクセルモデルが燃え尽きる演出。
 * モデル表面のボクセル1個1個を粒にして、着弾点から炎が燃え広がり、
 * 火がついた粒から白熱 → 橙 → 暗い赤と色を変えながら舞い上がって消える。
 */

const SPREAD_SPEED = 11;      // 炎が体を伝わる速さ (m/s)。全身に回るまで約0.15秒
const LIFE_MIN = 0.22, LIFE_MAX = 0.5; // 火がついてから消えるまで (秒)
const LIFT = 9;               // 上向きの加速 (m/s^2)

// 燃える粒の色（火がついてからの進み具合 0..1）
const HEAT = [
  [0.00, 3.2, 3.0, 2.4],      // 白熱
  [0.12, 3.2, 2.4, 0.7],      // 黄
  [0.40, 3.0, 1.1, 0.15],     // 橙
  [0.75, 1.3, 0.2, 0.04],     // 赤
  [1.00, 0.15, 0.03, 0.02],   // 燃えかす
];
function heatColor(k, out) {
  for (let i = 1; i < HEAT.length; i++) {
    if (k > HEAT[i][0]) continue;
    const a = HEAT[i - 1], b = HEAT[i], t = (k - a[0]) / (b[0] - a[0]);
    return out.setRGB(a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t);
  }
  return out.setRGB(0, 0, 0);
}

const cube = new THREE.BoxGeometry(1, 1, 1);
const tmpMatrix = new THREE.Matrix4(), tmpPos = new THREE.Vector3(), tmpQuat = new THREE.Quaternion();
const tmpScale = new THREE.Vector3(), tmpColor = new THREE.Color(), tmpAxis = new THREE.Vector3();

class VoxelBurn {
  // voxels: vox.js が geometry.userData.voxels に入れた表面ボクセル
  // matrixWorld: モデルの姿勢 / origin: 着弾点（ここから燃え広がる）
  constructor(scene, voxels, matrixWorld, origin) {
    const n = voxels.count;
    this.n = n;
    this.size = voxels.size;
    this.t = 0;
    this.rest = new Float32Array(n * 3);   // 燃える前の位置（ワールド座標）
    this.base = voxels.colors;             // 元の色
    this.vel = new Float32Array(n * 3);
    this.spin = new Float32Array(n * 4);   // 回転軸 xyz と速さ
    this.delay = new Float32Array(n);      // 火がつくまでの時間
    this.life = new Float32Array(n);
    this.end = 0;
    const p = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      p.fromArray(voxels.positions, i * 3).applyMatrix4(matrixWorld);
      p.toArray(this.rest, i * 3);
      // 炎は着弾点から広がり、上へは速く回る
      const dx = p.x - origin.x, dy = p.y - origin.y, dz = p.z - origin.z;
      this.delay[i] = Math.hypot(dx, dy * (dy > 0 ? 0.7 : 1.2), dz) / SPREAD_SPEED + Math.random() * 0.03;
      this.life[i] = LIFE_MIN + Math.random() * (LIFE_MAX - LIFE_MIN);
      this.end = Math.max(this.end, this.delay[i] + this.life[i]);
      // 着弾点から外へ吹き飛びつつ、渦を巻いて上へ
      const out = Math.hypot(dx, dz) || 1, push = 0.4 + Math.random() * 1.1, swirl = 0.8 + Math.random() * 0.8;
      this.vel[i * 3] = (dx / out) * push - (dz / out) * swirl + (Math.random() - 0.5) * 0.6;
      this.vel[i * 3 + 1] = 0.6 + Math.random() * 1.8;
      this.vel[i * 3 + 2] = (dz / out) * push + (dx / out) * swirl + (Math.random() - 0.5) * 0.6;
      tmpAxis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      this.spin.set([tmpAxis.x, tmpAxis.y, tmpAxis.z, 6 + Math.random() * 14], i * 4);
    }
    this.mesh = new THREE.InstancedMesh(cube, new THREE.MeshBasicMaterial({ fog: false }), n);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, tmpColor.setRGB(1, 1, 1)); // instanceColor を確保
    this.baseQuat = new THREE.Quaternion().setFromRotationMatrix(matrixWorld);
    this.write();
    scene.add(this.mesh);
  }

  write() {
    const { rest, vel, spin, delay, life, base, size, t } = this;
    for (let i = 0; i < this.n; i++) {
      const age = t - delay[i];
      if (age <= 0) {
        // まだ火がついていない：元の位置と色。直前に赤熱し始める
        const glow = Math.max(0, 1 + age / 0.04);
        tmpPos.fromArray(rest, i * 3);
        tmpQuat.copy(this.baseQuat);
        tmpScale.setScalar(size);
        tmpColor.setRGB(base[i * 3] + 2.5 * glow, base[i * 3 + 1] + 1.2 * glow, base[i * 3 + 2] + 0.2 * glow);
      } else {
        const k = age / life[i];
        if (k >= 1) {
          tmpScale.setScalar(0);
          tmpPos.set(0, -10, 0);
        } else {
          tmpPos.set(
            rest[i * 3] + vel[i * 3] * age,
            rest[i * 3 + 1] + vel[i * 3 + 1] * age + 0.5 * LIFT * age * age,
            rest[i * 3 + 2] + vel[i * 3 + 2] * age,
          );
          tmpAxis.fromArray(spin, i * 4);
          tmpQuat.setFromAxisAngle(tmpAxis, spin[i * 4 + 3] * age).multiply(this.baseQuat);
          // 火がついた瞬間に少しふくらみ、あとは細って消える
          tmpScale.setScalar(size * (k < 0.15 ? 1 + k * 4 : 1.6 * (1 - k) ** 0.8));
        }
        heatColor(k, tmpColor);
      }
      this.mesh.setMatrixAt(i, tmpMatrix.compose(tmpPos, tmpQuat, tmpScale));
      this.mesh.setColorAt(i, tmpColor);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
  }

  // 燃え尽きたら false を返す
  update(dt) {
    this.t += dt;
    if (this.t >= this.end) {
      this.mesh.removeFromParent();
      this.mesh.material.dispose();
      this.mesh.dispose();
      return false;
    }
    this.write();
    return true;
  }
}
