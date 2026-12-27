/*
 * ハッピーニューイヤー2027（月面でキョンシー10体を撃退する正月ゲーム）
 * 流れ：title（タイトル）→ play（10体を撃退）→ clear（達成音、視点の移動）→ finale（歩く、タップで花火、5秒後にネオン。「おわる」でタイトルへ）
 */
const $ = (id) => document.getElementById(id);

// ---- 調整する数字 ----
const WAVES = [3, 3, 4];          // キョンシーの出てくる数（合計10体）
const TOTAL = WAVES.reduce((a, b) => a + b);
const VIEW_MOVE_TIME = 3;         // 倒し終わってから、花火の視点へ移る時間 (秒)
const HINT_IDLE = 2;              // 花火の画面で、この秒数操作がなければ詳しい操作説明と「おわる」ボタンを出す
const NEON_DELAY = 5;             // 花火の視点になってからネオンが出るまで (秒)
const OMIKUJI_DELAY = 2;          // ネオンが出てから、おみくじボタンが出るまで (秒)
const OMIKUJI_SHOW = 5;           // 結果を出しておく時間 (秒)。画面をタップすればすぐ消える
const OMIKUJI_BACK = 5;           // 引いたあと、この秒数操作がなければボタンが戻る (秒)
const OMIKUJI = [['超吉', 15], ['巨吉', 15], ['大吉', 20], ['中吉', 20], ['小吉', 20], ['末吉', 10]]; // 結果と確率 (%)
const WALK_SPEED = 3.4, BACK_RATE = 0.7, TURN_RATE = 2.0;
const FIRE_INTERVAL = 0.22, BEAM_RANGE = 45;
const HOLD_TO_REPEAT = 0.35;      // 銃ボタンをこれだけ押し続けると連射 (秒)
const GUN_DOWN_TIME = 5;          // 銃ボタンをこれだけ押さないと銃を下ろす (秒)
const FIELD_RADIUS = 42;          // 歩ける範囲 (m)

// ---- モデルの寸法（Robo2032 と同じ） ----
const VOXEL = 1.75 / 66, PIVOT = { x: 16, y: 30.5 }, STRIDE = 52.6 * VOXEL;
const MUZZLE = new THREE.Vector3(-6.8 * VOXEL, 48 * VOXEL, 28.5 * VOXEL);
const PLAYER_RADIUS = 0.3;

// ---- 画面 ----
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);
const canvas = renderer.domElement;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 2000);

const moon = buildMoon(scene);
const stars = buildStars(scene);
const earth = buildEarth(scene);
const fireworkSky = buildFireworkSky(scene, FireworkScreen.canvas);
FireworkScreen.screen = canvas;   // 特大花火のとき揺らす画面

const sun = new THREE.DirectionalLight(0xfff6e8, 1.25);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 110 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target, new THREE.HemisphereLight(0x9fc4ff, 0x4a4a50, 0.32));
// 花火の光。月面とキャラクターを花火の色で照らす
const skyLight = new THREE.DirectionalLight(0xffffff, 0);
scene.add(skyLight, skyLight.target);

// ---- ロボット ----
const player = new THREE.Group();
scene.add(player);
const robotMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
const frames = {};
for (const [anim, count] of [['stand', 1], ['walk', 12], ['aim', 1], ['aimwalk', 12]]) {
  frames[anim] = loadFrames(`android_${anim}`, count, { scale: VOXEL, pivot: PIVOT, unshaded: ['35E0FF'] }).map((geo) => {
    const mesh = new THREE.Mesh(geo, robotMaterial);
    mesh.castShadow = true;
    mesh.visible = false;
    player.add(mesh);
    return mesh;
  });
}
let shownFrame = null;
function showFrame(anim, i) {
  if (shownFrame) shownFrame.visible = false;
  shownFrame = frames[anim][i];
  shownFrame.visible = true;
}
const jiangshiFrames = loadFrames('jiangshi_hop', 6, { scale: VOXEL, pivot: PIVOT });

// ---- ゲームの状態 ----
let mode = 'title', modeTime = 0;
let heading = 0, pitch = 0, camYaw = 0, phase = 0;
let armed = false, idle = 0, holdTime = 0, cooldown = 0; // 銃：構えているか、最後に押してからの時間、押し続けた時間
let killed = 0, wave = 0, waveTimer = 0;
const enemies = [], burns = [], effects = [], timers = [];
const later = (seconds, fn) => timers.push({ seconds, fn });

function setMode(next) {
  mode = next;
  modeTime = 0;
  $('title').hidden = next !== 'title';
  $('count').hidden = $('fire').hidden = next !== 'play';
  $('controls').hidden = next !== 'play' && next !== 'finale';
  if (next !== 'play') $('arrow-l').hidden = $('arrow-r').hidden = true;
}

function reset() {
  while (enemies.length) enemies.pop().dispose();
  timers.length = 0;
  heading = pitch = phase = idle = holdTime = cooldown = killed = wave = 0;
  armed = false;
  FireworkScreen.clear();
  resetOmikuji();
  $('sky').hidden = true;
  waveTimer = 0.8;
  player.position.set(0, groundHeight(0, 0), 0);
  viewFrom = null;
  camYaw = 0;
  $('count').querySelector('b').textContent = TOTAL;
  $('neon').hidden = $('menu').hidden = $('end').hidden = $('tip').hidden = $('hint').hidden = true;
  placeEarth();
}

function startGame() {
  unlockAudio();
  reset();
  setMode('play');
  playMusic();
}

// ---- 入力 ----
const keys = new Set();
const pad = { id: null, x: 0, y: 0 };   // 左下の十字：-1..1
const gunHolders = new Set();           // 銃ボタンを押しているもの（指、マウス、スペースキー）
const touchDevice = window.matchMedia('(any-pointer: coarse)').matches;
if (touchDevice) document.body.classList.add('touch');
if (!touchDevice) $('hint').innerHTML = 'クリック：花火　長押し：大きい花火<br>上へドラッグ：打ち上げ花火　下へドラッグ：ナイアガラ<br>W A S D / 矢印キー：歩く';
if (!touchDevice) $('howto').textContent = '移動：W A S D / 矢印キー　光線銃：スペース / クリック　視点：ドラッグ';
const held = (...codes) => codes.some((c) => keys.has(c));

// 1回目で構え、構えていれば撃つ
function pressGun(id) {
  if (mode !== 'play' || gunHolders.has(id)) return;
  gunHolders.add(id);
  holdTime = idle = 0;
  if (!armed) { armed = true; playArm(); } else shoot();
}
function releaseAll() {
  keys.clear();
  gunHolders.clear();
  drags.clear();
  pad.id = null;
  movePad(0, 0);
  $('fire').classList.remove('on');
}
window.addEventListener('keydown', (e) => {
  unlockAudio();
  if ((mode !== 'play' && mode !== 'finale') || !$('menu').hidden) return;
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  keys.add(e.code);
  if (e.code === 'Space' && !e.repeat) pressGun('key');
});
window.addEventListener('keyup', (e) => { keys.delete(e.code); if (e.code === 'Space') gunHolders.delete('key'); });
window.addEventListener('blur', releaseAll);
document.addEventListener('contextmenu', (e) => e.preventDefault());

// 誤タップで画面が拡大しないようにする。iPhone は上の設定（viewport）を無視するので、ここでも止める
const noZoom = { passive: false };
document.addEventListener('touchstart', (e) => { if (!e.target.closest?.('button, a, #menu')) e.preventDefault(); }, noZoom); // ダブルタップ、長押しの虫めがね
document.addEventListener('touchmove', (e) => e.preventDefault(), noZoom);                                         // 2本指で広げる、画面のずれ
for (const type of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(type, (e) => e.preventDefault(), noZoom);
window.addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, noZoom);                            // PC のタッチパッド

// 視点：画面のどこでもスワイプ（銃ボタンを押したままずらしてもよい）
const drags = new Map();
function look(e) {
  const prev = drags.get(e.pointerId);
  if (!prev || mode !== 'play') return;
  heading -= (e.clientX - prev.x) * 0.0055;
  pitch = Math.min(0.75, Math.max(-0.3, pitch + (e.clientY - prev.y) * -0.004));
  drags.set(e.pointerId, { x: e.clientX, y: e.clientY });
}
function bindLook(el, onDown, onUp) {
  el.addEventListener('pointerdown', (e) => {
    unlockAudio();
    if (mode !== 'play') return;
    e.preventDefault();
    drags.set(e.pointerId, { x: e.clientX, y: e.clientY });
    el.setPointerCapture(e.pointerId);
    onDown?.(e);
  });
  el.addEventListener('pointermove', look);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, (e) => { drags.delete(e.pointerId); onUp?.(e); });
}
bindLook(canvas, (e) => { if (e.pointerType === 'mouse') pressGun(e.pointerId); }, (e) => gunHolders.delete(e.pointerId));
bindLook($('fire'), (e) => { $('fire').classList.add('on'); pressGun(e.pointerId); }, (e) => { $('fire').classList.remove('on'); gunHolders.delete(e.pointerId); });

// 十字：丸の中のどこを押しているかで動く。上下で前進・後退、左右で向きを変える
function movePad(x, y) {
  pad.x = Math.abs(x) < 0.25 ? 0 : x;
  pad.y = Math.abs(y) < 0.25 ? 0 : y;
  $('knob').style.transform = `translate(${x * 42}px, ${y * -42}px)`;
}
function readPad(e) {
  const r = $('move').getBoundingClientRect();
  const x = (e.clientX - r.left - r.width / 2) / (r.width * 0.38), y = -(e.clientY - r.top - r.height / 2) / (r.height * 0.38);
  const d = Math.max(1, Math.hypot(x, y));
  movePad(x / d, y / d);
}
$('move').addEventListener('pointerdown', (e) => { e.preventDefault(); unlockAudio(); pad.id = e.pointerId; $('move').setPointerCapture(e.pointerId); readPad(e); });
$('move').addEventListener('pointermove', (e) => { if (e.pointerId === pad.id) readPad(e); });
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) $('move').addEventListener(type, (e) => { if (e.pointerId === pad.id) { pad.id = null; movePad(0, 0); } });
$('start').addEventListener('click', startGame);
// 「おわる」：選択を出す。まわりの暗いところを押すと花火の画面に戻る
$('end').addEventListener('click', () => { releaseAll(); $('menu').hidden = false; });
$('menu').addEventListener('click', (e) => { if (e.target === $('menu')) $('menu').hidden = true; });
$('to-title').addEventListener('click', () => { releaseAll(); reset(); setMode('title'); });

// ---- キョンシー ----
function keepInside(pos) {
  const d = Math.hypot(pos.x, pos.z);
  if (d > FIELD_RADIUS) { pos.x *= FIELD_RADIUS / d; pos.z *= FIELD_RADIUS / d; }
}
const enemyWorld = {
  target: player.position,
  collide: keepInside,
  groundHeight,
  onLand(enemy) {
    playThump(Math.max(0, 1 - enemy.position.distanceTo(player.position) / 30));
    for (let i = 0; i < 8; i++) {       // 着地の砂ぼこり
      const a = Math.random() * Math.PI * 2;
      const dust = addEffect(emberGeo, 0.7, 0x8b8985, new THREE.Vector3(Math.cos(a) * 1.3, 0.9 + Math.random(), Math.sin(a) * 1.3), 1.7);
      dust.position.copy(enemy.position);
    }
  },
};
// 正面の、少し離れた所に出す。月面の端なら角度を広げて探す
function spawnWave(count) {
  for (let i = 0; i < count; i++) {
    let x, z;
    for (let n = 0; n < 40; n++) {
      const a = heading + ((i + 0.5) / count - 0.5) * 1.1 + (Math.random() - 0.5) * (0.2 + n * 0.16);
      const d = 17 + Math.random() * 8;
      x = player.position.x + Math.sin(a) * d;
      z = player.position.z + Math.cos(a) * d;
      if (Math.hypot(x, z) < FIELD_RADIUS) break;
    }
    const enemy = new Jiangshi(jiangshiFrames, x, z, Math.atan2(player.position.x - x, player.position.z - z));
    enemy.position.y = groundHeight(x, z);
    enemy.group.rotation.y = enemy.heading;
    scene.add(enemy.group);
    enemies.push(enemy);
  }
}
function separate(a, b, minDist) {
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
  if (d >= minDist || d === 0) return;
  b.x += (dx / d) * (minDist - d);
  b.z += (dz / d) * (minDist - d);
}
function updateEnemies(dt) {
  for (let i = enemies.length - 1; i >= 0; i--) {
    enemies[i].update(dt, enemyWorld);
    if (enemies[i].dead) enemies.splice(i, 1)[0].dispose();
  }
  for (let i = 0; i < enemies.length; i++) {
    for (let j = i + 1; j < enemies.length; j++) separate(enemies[i].position, enemies[j].position, JIANGSHI_RADIUS * 2);
    separate(enemies[i].position, player.position, JIANGSHI_RADIUS + PLAYER_RADIUS);
  }
  if (mode === 'play' && enemies.length === 0 && wave < WAVES.length) {
    waveTimer -= dt;
    if (waveTimer <= 0) { spawnWave(WAVES[wave++]); waveTimer = 1.2; }
  }
}

// ---- 光線銃 ----
const beamGeo = new THREE.BoxGeometry(0.06, 0.06, 1);
const flashGeo = new THREE.SphereGeometry(0.12, 10, 8);
const emberGeo = new THREE.BoxGeometry(0.05, 0.05, 0.05);
function addEffect(geo, life, color = 0x8ff2ff, velocity = null, gravity = 0, grow = 0) {
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true }));
  scene.add(mesh);
  effects.push({ mesh, life, max: life, velocity, gravity, grow });
  return mesh;
}
// 正面にいるキョンシーに狙いを合わせる（遠いと当てにくいので少し幅を持たせる）
const lockRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.48, 40), new THREE.MeshBasicMaterial({ color: 0x35e0ff, transparent: true, opacity: 0.9, depthTest: false }));
lockRing.renderOrder = 4;
scene.add(lockRing);
function findTarget() {
  let best = null, bestDist = BEAM_RANGE;
  for (const e of enemies) {
    if (e.dead) continue;
    const dx = e.position.x - player.position.x, dz = e.position.z - player.position.z;
    const along = dx * Math.sin(heading) + dz * Math.cos(heading);
    const side = Math.abs(dx * Math.cos(heading) - dz * Math.sin(heading));
    if (along > 0 && side < 0.45 + along * 0.1 && along < bestDist) { best = e; bestDist = along; }
  }
  return best;
}
const chestOf = (e) => new THREE.Vector3(e.position.x, e.position.y + 1.2, e.position.z);
function fire(target) {
  player.updateMatrixWorld();
  const from = player.localToWorld(MUZZLE.clone());
  const to = target ? chestOf(target) : from.clone().add(new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading)).multiplyScalar(BEAM_RANGE));
  playLaser();
  const beam = addEffect(beamGeo, 0.18);
  beam.position.copy(from).lerp(to, 0.5);
  beam.lookAt(to);
  beam.scale.z = from.distanceTo(to);
  addEffect(flashGeo, 0.18).position.copy(from);
  if (!target) return;
  addEffect(flashGeo, 0.3, 0x8ff2ff, null, 0, 5).position.copy(to);
  if (target.onHit()) defeat(target, to);
}
function shoot() {
  if (cooldown > 0) return;
  cooldown = FIRE_INTERVAL;
  fire(findTarget());
}
function defeat(enemy, hitPoint) {
  playBurn();
  enemy.group.updateMatrixWorld();
  burns.push(new VoxelBurn(scene, enemy.voxels, enemy.group.matrixWorld, hitPoint));
  killed++;
  $('count').querySelector('b').textContent = TOTAL - killed;
  if (killed === TOTAL) allClear();
}

// ---- 花火 ----
let flashPower = 0;
FireworkScreen.onBurst = (x, y, color, big) => {
  skyLight.color.setStyle(color).lerp(new THREE.Color(1, 1, 1), 0.3);
  skyLight.position.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2, 0.5).unproject(camera).sub(camera.position).setLength(100).add(player.position);
  skyLight.position.y = Math.max(skyLight.position.y, 40);
  skyLight.target.position.copy(player.position);
  flashPower = big ? 1.5 : 0.8;
};

// ---- 達成 → 花火の視点 ----
let viewFrom = null, viewTime = 0;     // 視点の移動：始まりのカメラと経過時間
function allClear() {
  setMode('clear');
  releaseAll();
  stopMusic();
  later(1.1, () => {
    playFanfare();
    armed = false;
    heading = Math.atan2(Math.sin(heading), Math.cos(heading));
    viewTime = 0;
    viewFrom = { position: camera.position.clone(), quaternion: camera.quaternion.clone(), heading, earth: earthOffset.clone(), scale: earth.scale.x };
  });
  later(1.1 + VIEW_MOVE_TIME, startFinale);
}
// クリア直後は「画面タップで花火」だけ。画面をタップすると消える。しばらく操作がなければ詳しい説明を出す
let restTime = 0, touched = false;
for (const type of ['pointerdown', 'pointerup', 'keydown']) window.addEventListener(type, (e) => {
  if (e.target !== $('end')) restTime = 0;     // 「おわる」を押した瞬間にボタンが消えないように
}, true);
$('sky').addEventListener('pointerdown', () => { touched = true; });
function updateHint(dt) {
  restTime = keys.size || pad.id !== null || !$('menu').hidden ? 0 : restTime + dt;
  $('hint').classList.toggle('show', restTime >= HINT_IDLE);
  $('end').hidden = restTime < HINT_IDLE;
  $('tip').classList.toggle('show', !touched && restTime < HINT_IDLE);
}
// ---- おみくじ ----
// 文字のドラムを3秒回す。2.2秒までは同じ速さ、そこから減速してぴたりと止まり、チーンで結果
const SPIN_TIME = 3, SPIN_BRAKE = 2.2, SPIN_FACES = 39;
const SPIN_SPEED = SPIN_FACES / ((SPIN_BRAKE + SPIN_TIME) / 2);   // 1秒に回る文字の数
let spin = null;                                                  // 回っている間だけ { time, result }
let drawn = false, hitTime = 0;                                   // 一度でも引いたか、結果が出てからの時間
function drawOmikuji() {
  let r = Math.random() * OMIKUJI.reduce((sum, [, percent]) => sum + percent, 0);
  for (const [name, percent] of OMIKUJI) if ((r -= percent) < 0) return name;
  return OMIKUJI[0][0];
}
// ドラムに文字を縦に並べ、pos 番目を窓に出す
function setReel(words) {
  $('reel').replaceChildren(...words.map((word) => {
    const el = document.createElement('div');
    el.textContent = word;
    return el;
  }));
  moveReel(0);
}
const moveReel = (pos) => { $('reel').style.transform = `translateY(${-pos * 1.5}em)`; };
function showOmikujiButton() {
  $('omikuji').className = '';
  setReel(['おみくじ']);
  $('omikuji').hidden = false;
}
function resetOmikuji() {
  spin = null;
  drawn = false;
  stopSlot();
  showOmikujiButton();
  $('omikuji').hidden = true;
}
// 一度引いたあとは、画面をタップすると結果もボタンも消す（回っている間は消さない）
function hideOmikuji() {
  if (!drawn || spin) return;
  $('omikuji').hidden = true;
  $('omikuji').className = '';
}
$('sky').addEventListener('pointerdown', hideOmikuji);
function startOmikuji() {
  if (spin || $('omikuji').className) return;
  drawn = true;
  const result = drawOmikuji(), names = OMIKUJI.map(([name]) => name), first = $('reel').lastChild.textContent;
  // 6種類を順に回し、最後が結果になるように並べる
  const end = names.indexOf(result);
  setReel([first, ...Array.from({ length: SPIN_FACES }, (_, i) => names[(end - (SPIN_FACES - 1 - i) % names.length + names.length) % names.length])]);
  $('omikuji').className = 'spin';
  spin = { time: 0, result };
  playSlot(SPIN_SPEED, SPIN_BRAKE, SPIN_TIME);
}
function updateOmikuji(dt) {
  if (!spin) {
    if ($('omikuji').className === 'hit') {                       // 結果は時間がきたら消す
      hitTime += dt;
      if (hitTime < OMIKUJI_SHOW) return;
      hideOmikuji();
    }
    if (drawn && $('omikuji').hidden && restTime >= OMIKUJI_BACK) showOmikujiButton(); // 操作がなければボタンを戻す
    return;
  }
  restTime = 0;
  spin.time += dt;
  const t = Math.min(spin.time, SPIN_TIME), slow = Math.max(0, t - SPIN_BRAKE);
  moveReel(t === SPIN_TIME ? SPIN_FACES : SPIN_SPEED * (t - slow * slow / (2 * (SPIN_TIME - SPIN_BRAKE))));
  if (t < SPIN_TIME) return;
  setReel([spin.result]);
  $('omikuji').className = 'hit';
  playChime();
  hitTime = 0;
  spin = null;
}
$('omikuji').addEventListener('click', () => { $('omikuji').blur(); $('omikuji').className === 'hit' ? hideOmikuji() : startOmikuji(); });

function startFinale() {
  restTime = 0;
  touched = false;
  $('hint').classList.remove('show');
  setMode('finale');
  FireworkScreen.clear();
  $('sky').hidden = $('tip').hidden = $('hint').hidden = false;
  later(NEON_DELAY, () => { $('neon').hidden = false; playSquish(); });
  later(NEON_DELAY + OMIKUJI_DELAY, () => { $('omikuji').hidden = false; });
}
// 花火の視点：左下に小さくロボットの後ろ姿、上の真ん中に大きな地球、下に少しだけ月面
const finaleView = new THREE.PerspectiveCamera();
function finalePose() {
  const p = player.position, half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const dist = 1.95 / (2 * half * 0.15);                       // ロボットの背が画面の高さの15%になる距離
  const left = touchDevice && camera.aspect < 1 ? -0.04 : 0.36; // スマホ縦は、左下の●に隠れないよう真ん中に立たせる
  const x = p.x - left * half * camera.aspect * dist, z = p.z - dist;
  finaleView.position.set(x, Math.max(p.y + 0.9, groundHeight(x, z) + 0.7), z);
  // ロボットの足もとが、下から8%の高さに来るだけ見上げる
  const up = Math.atan(0.84 * half) - Math.atan((finaleView.position.y - p.y) / dist);
  finaleView.lookAt(x, finaleView.position.y + Math.tan(up), z + 1);
  const rise = up + Math.atan(0.56 * half);
  return {
    earth: new THREE.Vector3(0, Math.sin(rise), Math.cos(rise)).multiplyScalar(800),
    scale: 800 * Math.min(0.37 * half, 0.62 * half * camera.aspect),
  };
}
function updateFinaleView(dt) {
  viewTime += dt;
  const k = smooth(0, VIEW_MOVE_TIME, viewTime), to = finalePose();
  if (k === 1) {                                               // 移動し終わったら、歩くロボットについていく
    const f = Math.min(1, 5 * dt);
    camera.position.lerp(finaleView.position, f);
    camera.quaternion.slerp(finaleView.quaternion, f);
    earthOffset.lerp(to.earth, f).setLength(800);
    earth.scale.setScalar(earth.scale.x + (to.scale - earth.scale.x) * f);
    return;
  }
  camera.position.lerpVectors(viewFrom.position, finaleView.position, k);
  camera.position.y = Math.max(camera.position.y, groundHeight(camera.position.x, camera.position.z) + 0.6);
  camera.quaternion.slerpQuaternions(viewFrom.quaternion, finaleView.quaternion, k);
  earthOffset.lerpVectors(viewFrom.earth, to.earth, k).setLength(800);
  earth.scale.setScalar(viewFrom.scale + (to.scale - viewFrom.scale) * k);
  heading = viewFrom.heading * (1 - k);                        // ロボットも地球の方を向く
}

// ---- 地球の位置と大きさ ----
const earthOffset = new THREE.Vector3();
function placeEarth() {
  const v = THREE.MathUtils.degToRad(camera.fov), h = 2 * Math.atan(Math.tan(v / 2) * camera.aspect);
  if (viewFrom) return;    // 花火の視点では finalePose() が決める
  const yaw = Math.min(0.24, h * 0.16), rise = 0.385;
  earthOffset.set(Math.sin(yaw) * Math.cos(rise), Math.sin(rise), Math.cos(yaw) * Math.cos(rise)).multiplyScalar(800);
  earth.scale.setScalar(105);
}
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 1 ? 68 : 55;
  camera.updateProjectionMatrix();
  fireworkSky.map.dispose();       // 大きさが変わったので作り直させる
  placeEarth();
}
window.addEventListener('resize', resize);

// ---- 毎フレームの更新 ----
// 花火の視点での歩き：地球を見る角度は固定なので、画面の上下左右の向きへそのまま歩く
function walkFreely(dt) {
  const x = (held('KeyD', 'ArrowRight') ? 1 : 0) - (held('KeyA', 'ArrowLeft') ? 1 : 0) + pad.x;
  const y = (held('KeyW', 'ArrowUp') ? 1 : 0) - (held('KeyS', 'ArrowDown') ? 1 : 0) + pad.y;
  if (!x && !y) return 0;
  const diff = Math.atan2(-x, y) - heading;             // 画面の右は -x、奥は +z
  heading += Math.atan2(Math.sin(diff), Math.cos(diff)) * Math.min(1, 10 * dt);
  return Math.min(1, Math.hypot(x, y));
}
function updatePlayer(dt) {
  const playing = mode === 'play';
  const axis = (plus, minus) => (plus ? 1 : 0) - (minus ? 1 : 0);
  const limit = (v) => Math.max(-1, Math.min(1, v));
  const turn = playing ? limit(axis(held('KeyA', 'ArrowLeft'), held('KeyD', 'ArrowRight')) - pad.x) : 0;
  let go = playing ? limit(axis(held('KeyW', 'ArrowUp'), held('KeyS', 'ArrowDown')) + pad.y) : 0;
  if (mode === 'finale') go = walkFreely(dt);
  heading += turn * TURN_RATE * dt;
  const before = Math.floor(phase * 2);
  if (go) {
    const dist = go * (go < 0 ? BACK_RATE : 1) * WALK_SPEED * dt;
    player.position.x += Math.sin(heading) * dist;
    player.position.z += Math.cos(heading) * dist;
    phase += dist / STRIDE;
  } else if (turn) {
    phase += dt;
  }
  phase = ((phase % 1) + 1) % 1;
  if (Math.floor(phase * 2) !== before) playStep();
  keepInside(player.position);
  player.position.y = groundHeight(player.position.x, player.position.z);
  player.rotation.y = heading;
  if (go || turn) showFrame(armed ? 'aimwalk' : 'walk', Math.floor(phase * 12) % 12);
  else showFrame(armed ? 'aim' : 'stand', 0);

  const target = playing && armed ? findTarget() : null;
  lockRing.visible = !!target;
  if (target) {
    lockRing.position.copy(chestOf(target));
    lockRing.quaternion.copy(camera.quaternion);
    lockRing.scale.setScalar(Math.max(1, camera.position.distanceTo(lockRing.position) / 12));
  }
  // 銃：押し続けると連射、しばらく押さないと下ろす
  cooldown -= dt;
  if (gunHolders.size) {
    idle = 0;
    holdTime += dt;
    if (playing && armed && holdTime > HOLD_TO_REPEAT) shoot();
  } else if (armed && playing) {
    idle += dt;
    if (idle > GUN_DOWN_TIME) armed = false;
  }
}

function updateEffects(dt) {
  for (let i = burns.length - 1; i >= 0; i--) if (!burns[i].update(dt)) burns.splice(i, 1);
  for (let i = effects.length - 1; i >= 0; i--) {
    const e = effects[i];
    e.life -= dt;
    if (e.life <= 0) {
      e.mesh.removeFromParent();
      e.mesh.material.dispose();
      effects.splice(i, 1);
      continue;
    }
    const k = e.life / e.max;
    e.mesh.material.opacity = k;
    if (e.velocity) { e.velocity.y -= e.gravity * dt; e.mesh.position.addScaledVector(e.velocity, dt); }
    if (e.grow) e.mesh.scale.setScalar(1 + (1 - k) * e.grow);
  }
  flashPower = Math.max(0, flashPower - dt * 1.1);
  skyLight.intensity = flashPower;
}

function updateCamera(dt) {
  if (viewFrom) { updateFinaleView(dt); return; }
  camYaw += (heading - camYaw) * Math.min(1, 10 * dt);
  // ロボットの右うしろから、空が広く見えるように少し見上げる
  const s = Math.sin(camYaw), c = Math.cos(camYaw), p = player.position, side = camera.aspect < 1 ? 0.55 : 0.9;
  camera.position.set(p.x - s * 4.6 - c * side, 0, p.z - c * 4.6 + s * side);
  camera.position.y = Math.max(p.y + 2.05, groundHeight(camera.position.x, camera.position.z) + 0.6);
  camera.lookAt(p.x + s * 10 - c * side, p.y + 3.1 + Math.tan(pitch) * 14.6, p.z + c * 10 + s * side);
}

// 画面の外にしかキョンシーがいないとき、いる方向を矢印で教える
function updateArrows() {
  let side = 0, nearest = Infinity;
  const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
  for (const e of enemies) {
    const a = Math.atan2(e.position.x - camera.position.x, e.position.z - camera.position.z) - camYaw;
    const diff = Math.atan2(Math.sin(a), Math.cos(a));
    if (Math.abs(diff) < half) { side = 0; break; }
    const d = e.position.distanceTo(player.position);
    if (d < nearest) { nearest = d; side = Math.sign(diff); }
  }
  $('arrow-l').hidden = side <= 0;
  $('arrow-r').hidden = side >= 0;
}

function update(dt) {
  modeTime += dt;
  for (const t of [...timers]) {
    t.seconds -= dt;
    if (t.seconds <= 0) { timers.splice(timers.indexOf(t), 1); t.fn(); }
  }
  updatePlayer(dt);
  updateEnemies(dt);
  updateCamera(dt);
  if (mode === 'play') updateArrows();
  fireworkSky.visible = mode === 'finale';
  if (mode === 'finale') { updateHint(dt); updateOmikuji(dt); FireworkScreen.update(dt); fireworkSky.map.needsUpdate = true; }
  updateEffects(dt);
  earth.position.copy(camera.position).add(earthOffset);
  earth.update(dt, camera);
  stars.position.copy(camera.position);
  sun.target.position.copy(player.position);
  sun.position.copy(player.position).addScaledVector(SUN_DIR, 55);
}

// タイトルとネオンの文字を1文字ずつに分けて、ばらばらのタイミングでひらひら浮かせる（動きは index.html の flutter）
for (const line of document.querySelectorAll('#title h1 span, #neon span, #neon b')) {
  line.setAttribute('aria-label', line.textContent);
  line.replaceChildren(...[...line.textContent].map((ch) => {
    const el = document.createElement('i');
    el.textContent = ch;
    el.style.animationDuration = `${3 + Math.random() * 1.6}s`;
    el.style.animationDelay = `${-Math.random() * 5}s`;
    return el;
  }));
}

reset();
setMode('title');
resize();
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  update(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
