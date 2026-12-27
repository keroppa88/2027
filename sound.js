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

// ネオンが灯る「ジジッ」
function playNeon() {
  if (!ready()) return;
  const t = ctx.currentTime;
  for (const [at, dur] of [[0.12, 0.07], [0.38, 0.07], [0.8, 0.5], [1.5, 0.5]]) {
    tone('sawtooth', t + at, 120, 118, dur, 0.12);
    noise(t + at, 'bandpass', 4200, 3, dur * 0.5, 0.1);
  }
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
