/*
 * 効果音。音声ファイルは使わず、Web Audio でその場で合成する。
 * ブラウザは操作があるまで音を出せないので、最初の入力で unlockAudio() を呼ぶ。
 */
let ctx = null, master = null, fireworkGain = null, fanfareBuffer = null, musicBuffer = null, noiseBuffer = null;

function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.6;
    // 花火が重なっても音が割れないように抑える
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 8;
    master.connect(limiter).connect(ctx.destination);
    fireworkGain = ctx.createGain();
    fireworkGain.gain.value = 0.8;
    fireworkGain.connect(limiter);
const decode = (text, done) => ctx.decodeAudioData(Uint8Array.from(atob(text), (ch) => ch.charCodeAt(0)).buffer, done, (err) => console.error('音を読めませんでした', err));
    decode(ASSETS.fanfare, (buffer) => { fanfareBuffer = buffer; });
    decode(ASSETS.music, (buffer) => { musicBuffer = buffer; if (musicWanted) playMusic(); });
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
}

// fireworks.js が使う
const ctxOf = () => ctx, fireworkOut = () => fireworkGain;

const ready = () => ctx && ctx.state === 'running';

// 音量が peak まで立ち上がってから dur 秒で消えるゲイン
function envelope(t, peak, dur, attack = 0.004) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(master);
  return g;
}

function tone(type, t, f0, f1, dur, peak) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t);
  osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
  osc.connect(envelope(t, peak, dur));
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noise(t, filterType, freq, q, dur, peak) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.value = freq;
  filter.Q.value = q;
  src.connect(filter).connect(envelope(t, peak, dur, 0.002));
  src.start(t, Math.random() * 0.3);
  src.stop(t + dur + 0.02);
}

// 光線銃：高い音から一気に下がる「ピュン」
function playLaser() {
  if (!ready()) return;
  const t = ctx.currentTime;
  const k = 0.94 + Math.random() * 0.12; // 1発ごとに少しだけ高さを変える
  tone('square', t, 2400 * k, 320 * k, 0.17, 0.16);
  tone('sawtooth', t, 1200 * k, 160 * k, 0.2, 0.14);
  noise(t, 'bandpass', 3200, 1.5, 0.05, 0.12);
}

// 足音：硬い床を金属の足で踏む「コツ」
function playStep() {
  if (!ready()) return;
  const t = ctx.currentTime;
  const k = 0.9 + Math.random() * 0.2;
  tone('sine', t, 120 * k, 55, 0.09, 0.35);
  noise(t, 'bandpass', 700 * k, 0.9, 0.07, 0.28);
  tone('triangle', t, 1500 * k, 1300 * k, 0.05, 0.05);
}

// キョンシーの着地：重い「ドン」。volume は 0..1（遠いほど小さく）
function playThump(volume = 1) {
  if (!ready() || volume <= 0.02) return;
  const t = ctx.currentTime;
  tone('sine', t, 95, 38, 0.16, 0.5 * volume);
  noise(t, 'lowpass', 300, 0.7, 0.1, 0.3 * volume);
}

// キョンシーが燃え尽きる：一気に吹き上がる「シュッ」
function playBurn() {
  if (!ready()) return;
  const t = ctx.currentTime, dur = 0.34;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.2;
  filter.frequency.setValueAtTime(700, t);
  filter.frequency.exponentialRampToValueAtTime(7000, t + dur);
  src.connect(filter).connect(envelope(t, 0.55, dur, 0.02));
  src.start(t);
  src.stop(t + dur + 0.02);
  tone('sawtooth', t, 180, 60, 0.2, 0.12);
}

// 文字が出るときの「ぶちゅぶちゅ」。1回分は、低くつぶれる「ぶ」＋吸いつくような「ちゅ」＋小さな泡
function squish(t, volume) {
  const k = 0.8 + Math.random() * 0.45;                       // 1回ごとに高さを変える
  // ぶ：低い音を、ぬめっとこもらせる
  const osc = ctx.createOscillator(), low = ctx.createBiquadFilter();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(75 * k, t);
  osc.frequency.exponentialRampToValueAtTime(170 * k, t + 0.09);
  low.type = 'lowpass';
  low.Q.value = 9;
  low.frequency.setValueAtTime(220 * k, t);
  low.frequency.exponentialRampToValueAtTime(900 * k, t + 0.09);
  osc.connect(low).connect(envelope(t, 0.7 * volume, 0.12, 0.012));
  osc.start(t);
  osc.stop(t + 0.14);
  // ちゅ：水っぽい雑音の高さを、一気に上げて少し戻す
  const at = t + 0.06, src = ctx.createBufferSource(), wet = ctx.createBiquadFilter();
  src.buffer = noiseBuffer;
  wet.type = 'bandpass';
  wet.Q.value = 7;
  wet.frequency.setValueAtTime(500 * k, at);
  wet.frequency.exponentialRampToValueAtTime(2700 * k, at + 0.08);
  wet.frequency.exponentialRampToValueAtTime(1500 * k, at + 0.13);
  src.connect(wet).connect(envelope(at, 3.4 * volume, 0.14, 0.03));
  src.start(at, Math.random() * 2);
  src.stop(at + 0.16);
  // 泡：ぷちっと上がる短い音
  for (let i = 0; i < 4; i++) {
    const f = (350 + Math.random() * 700) * k;
    tone('sine', t + 0.03 + Math.random() * 0.14, f, f * 2.1, 0.035, 0.32 * volume);
  }
}
// 文字の点滅（index.html の neon）に合わせて鳴らす
function playSquish() {
  if (!ready()) return;
  const t = ctx.currentTime;
  for (const [at, volume] of [[0.1, 0.7], [0.36, 0.8], [0.6, 0.6], [0.8, 1], [1.06, 0.8], [1.28, 0.7], [1.5, 1], [1.7, 0.8]]) squish(t + at, volume);
}

// 銃を構える「カチャ」
function playArm() {
  if (!ready()) return;
  const t = ctx.currentTime;
  noise(t, 'bandpass', 2600, 3, 0.04, 0.4);
  noise(t + 0.07, 'bandpass', 3600, 3, 0.05, 0.45);
  tone('sine', t + 0.08, 600, 1500, 0.14, 0.12);
}

// 達成音：assets.js に入っている録音（達成音.m4a を mp3 にしたもの）をそのまま鳴らす
function playFanfare() {
  if (!ready() || !fanfareBuffer) return;
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = fanfareBuffer;
  g.gain.value = 0.8;
  src.connect(g).connect(ctx.destination);
  src.start();
}

// ゲーム中の音楽：タミネタ音.m4a をループで流す
const MUSIC_VOLUME = 0.6;
const MUSIC_LOOP = [0.1, 0.1 + 32 / 3];   // くり返す範囲 (秒)。前後 0.1 秒は継ぎ目用の余白
let music = null, musicWanted = false;
function playMusic() {
  musicWanted = true;
  if (!musicBuffer || music) return;       // まだ読み込み中なら、読み終わったときに鳴らす
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = musicBuffer;
  src.loop = true;
  [src.loopStart, src.loopEnd] = MUSIC_LOOP;
  g.gain.value = MUSIC_VOLUME;
  src.connect(g).connect(ctx.destination);
  src.start(0, MUSIC_LOOP[0]);
  music = { src, g };
}
function stopMusic(fade = 0.8) {
  musicWanted = false;
  if (!music) return;
  const t = ctx.currentTime;
  music.g.gain.setValueAtTime(MUSIC_VOLUME, t);
  music.g.gain.linearRampToValueAtTime(0, t + fade);
  music.src.stop(t + fade);
  music = null;
}
// 画面を閉じている間・別のタブを見ている間は音を止める
document.addEventListener('visibilitychange', () => {
  if (ctx) document.hidden ? ctx.suspend() : ctx.resume();
});

// おみくじの回転音：パチスロ風。レバーの「ガコッ」のあと、文字が1つ通るごとに電子音を鳴らす
// speed: 1秒に通る文字の数、brake: 減速が始まる時間、end: 止まる時間 (秒)
let slot = null;
function playSlot(speed, brake, end) {
  if (!ready()) return;
  stopSlot();
  const start = ctx.currentTime + 0.02;
  slot = ctx.createGain();
  slot.gain.value = 0.8;
  slot.connect(master);
  const beep = (type, t, f0, f1, dur, peak) => {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(slot);
    osc.start(t);
    osc.stop(t + dur);
  };
  beep('square', start, 190, 60, 0.1, 0.35);            // レバー
  beep('triangle', start, 420, 1250, 0.22, 0.3);
  const notes = [659, 784, 988, 1175, 1319, 1175, 988, 784];
  const total = speed * (brake + end) / 2, stopping = end - brake;
  for (let i = 1; i <= total; i++) {
    const linear = i / speed;                            // i 番目の文字が窓を通る時間
    const left = Math.max(0, 1 - 2 * (linear - brake) / stopping);
    const t = linear <= brake ? linear : brake + stopping * (1 - Math.sqrt(left));
    const f = notes[i % notes.length];
    beep('square', start + t, f, f, 0.06, 0.22);        // ピロピロ
    beep('triangle', start + t, 210, 90, 0.04, 0.4);     // カタカタ
  }
  // リールのうなり
  const hum = ctx.createOscillator(), low = ctx.createBiquadFilter(), g = ctx.createGain();
  hum.type = 'sawtooth';
  hum.frequency.setValueAtTime(60, start);
  hum.frequency.linearRampToValueAtTime(118, start + 0.35);
  hum.frequency.setValueAtTime(118, start + brake);
  hum.frequency.linearRampToValueAtTime(45, start + end);
  low.type = 'lowpass';
  low.frequency.value = 480;
  g.gain.setValueAtTime(0.0001, start);
  g.gain.linearRampToValueAtTime(0.11, start + 0.2);
  g.gain.setValueAtTime(0.11, start + brake);
  g.gain.linearRampToValueAtTime(0.0001, start + end);
  hum.connect(low).connect(g).connect(slot);
  hum.start(start);
  hum.stop(start + end);
}
function stopSlot() {
  slot?.disconnect();
  slot = null;
}
// 結果の「チーン」：おりんのように長く響く
function playChime() {
  if (!ready()) return;
  const t = ctx.currentTime, pitch = 2220, volume = 2 / 3;   // 音の高さ (Hz) と音量
  for (const [ratio, peak, dur] of [[1, 0.42, 3.2], [1.003, 0.25, 3.0], [2.74, 0.24, 1.7], [5.3, 0.13, 0.8], [8.6, 0.07, 0.3]]) tone('sine', t, pitch * ratio, pitch * ratio, dur, peak * volume);
  noise(t, 'highpass', 6000, 0.7, 0.03, 0.15 * volume);
}
