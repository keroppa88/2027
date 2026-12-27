/*
 * 最後の花火画面。「夜空の花火.html」の花火・音・操作を、背景を透明にしたもの。
 * ここで描いた絵を space.js の buildFireworkSky が、地球の手前・月面とロボットの奥に貼る。
 * タップ：花火 ／ 1秒長押し：特大
 */
const FireworkScreen = (() => {
const cv=document.getElementById('sky'), ctx=cv.getContext('2d');
let W,H,S;
const rnd=(a,b)=>a+Math.random()*(b-a);
const off=n=>{const c=document.createElement('canvas');c.width=c.height=n;return c;};

/* ---------- 色 ---------- */
const COLORS={
  赤:[255,60,60], 青:[60,140,255], 緑:[60,230,110], 黄:[255,220,60],
  紫:[185,95,255], 橙:[255,140,45], 水色:[80,225,255], 桃:[255,110,190], 白:[255,246,228],
  金:[255,190,90], 銀:[205,215,235], 黄緑:[170,255,70], 赤紫:[255,60,170], 珊瑚:[255,120,100],
  藤:[170,150,255], 青緑:[40,220,190], 群青:[70,80,255], 若草:[120,220,90], 朱:[255,85,35]
};
const NAMES=Object.keys(COLORS);
const SPR={};
for(const k of NAMES){
  const c=off(64),g=c.getContext('2d'),[r,gg,b]=COLORS[k];
  const gr=g.createRadialGradient(32,32,0,32,32,32);
  gr.addColorStop(0,'rgba(255,255,255,1)');
  gr.addColorStop(.18,`rgba(${r},${gg},${b},1)`);
  gr.addColorStop(.5,`rgba(${r},${gg},${b},.35)`);
  gr.addColorStop(1,`rgba(${r},${gg},${b},0)`);
  g.fillStyle=gr; g.fillRect(0,0,64,64); SPR[k]=c;
}
const GOLD=(()=>{const c=off(32),g=c.getContext('2d'),gr=g.createRadialGradient(16,16,0,16,16,16);
  gr.addColorStop(0,'rgba(255,240,200,1)');gr.addColorStop(.4,'rgba(255,170,60,.6)');gr.addColorStop(1,'rgba(255,120,30,0)');
  g.fillStyle=gr;g.fillRect(0,0,32,32);return c;})();

let lastCombo='';
function pickColors(n){
  let combo;
  do{
    const pool=[...NAMES]; combo=[];
    for(let i=0;i<n;i++) combo.push(pool.splice(Math.random()*pool.length|0,1)[0]);
  }while(combo.join()===lastCombo);
  lastCombo=combo.join();
  return combo;
}

function resize(){
  const d=Math.min(devicePixelRatio||1,1.5);
  W=innerWidth;H=innerHeight;S=Math.min(W,H)/700;
  cv.width=W*d;cv.height=H*d;ctx.setTransform(d,0,0,d,0,0);
}
resize();addEventListener('resize',resize);

/* ---------- 音 ---------- */
let ac=null, out=null;
function audio(){ unlockAudio(); ac=ctxOf(); out=fireworkOut(); return ac; }   // 音の出口は sound.js と共通
function noise(sec){ const len=ac.sampleRate*sec|0,b=ac.createBuffer(1,len,ac.sampleRate),d=b.getChannelData(0); for(let i=0;i<len;i++)d[i]=Math.random()*2-1; const s=ac.createBufferSource(); s.buffer=b; return s; }
function bang(n){
  if(!audio()) return;
  const t=ac.currentTime;
  // 3重:パン 4重:バン 5重:ドーン
  const cfg={3:{f:'highpass',f0:1800,f1:900,dec:.18,sub:0,len:.4,vol:.8},
             4:{f:'bandpass',f0:1100,f1:300,dec:.55,sub:140,len:.9,vol:.95},
             5:{f:'lowpass', f0:900, f1:70, dec:2.6,sub:55, len:3.2,vol:1}}[n];
  const src=noise(cfg.len), fl=ac.createBiquadFilter(), g=ac.createGain();
  fl.type=cfg.f; fl.frequency.setValueAtTime(cfg.f0,t); fl.frequency.exponentialRampToValueAtTime(cfg.f1,t+cfg.dec);
  g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(cfg.vol,t+.004); g.gain.exponentialRampToValueAtTime(.001,t+cfg.dec);
  src.connect(fl).connect(g).connect(out); src.start(t); src.stop(t+cfg.len);
  if(cfg.sub){
    const o=ac.createOscillator(),og=ac.createGain();
    o.frequency.setValueAtTime(cfg.sub,t); o.frequency.exponentialRampToValueAtTime(cfg.sub*.45,t+cfg.dec*.8);
    og.gain.setValueAtTime(n===5?1:.6,t); og.gain.exponentialRampToValueAtTime(.001,t+cfg.dec*.9);
    o.connect(og).connect(out); o.start(t); o.stop(t+cfg.dec);
  }
}
function bigBang(){
  if(!audio()) return;
  const t=ac.currentTime;
  // 一撃目
  const src=noise(6),fl=ac.createBiquadFilter(),g=ac.createGain();
  fl.type='lowpass'; fl.frequency.setValueAtTime(1400,t); fl.frequency.exponentialRampToValueAtTime(45,t+4.5);
  g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(1.3,t+.006); g.gain.setValueAtTime(1.1,t+.25); g.gain.exponentialRampToValueAtTime(.001,t+5.5);
  src.connect(fl).connect(g).connect(out); src.start(t); src.stop(t+6);
  // 腹に響く低音
  const o=ac.createOscillator(),og=ac.createGain();
  o.frequency.setValueAtTime(48,t); o.frequency.exponentialRampToValueAtTime(22,t+3);
  og.gain.setValueAtTime(1.4,t); og.gain.exponentialRampToValueAtTime(.001,t+3.5);
  o.connect(og).connect(out); o.start(t); o.stop(t+3.6);
  // 遅れて届く残響
  const e=noise(4),ef=ac.createBiquadFilter(),eg=ac.createGain(),te=t+.45;
  ef.type='lowpass'; ef.frequency.value=220;
  eg.gain.setValueAtTime(0,t); eg.gain.linearRampToValueAtTime(.5,te); eg.gain.exponentialRampToValueAtTime(.001,te+3.2);
  e.connect(ef).connect(eg).connect(out); e.start(t); e.stop(te+3.4);
}
/* ---------- 花火 ---------- */
let stars=[], glows=[];
let flash=0, shake=0;
function burst(x,y,sound=true,big=false){
  const n=big?6+(Math.random()*2|0):3+(Math.random()*3|0);   // 通常3〜5重、特大6〜7重
  const cols=pickColors(n*2);                // 輪ごとに主色＋副色
  const base=rnd(250,320)*S*(1+(n-3)*.18)*(big?1.9:1);
  const life=rnd(1.7,2.3)+(n-3)*.2+(big?1.3:0);
  if(big){ flash=1; shake=14*S; }
  for(let i=0;i<n;i++){
    const v=base*(i+1)/n, cnt=Math.round((28+i*10)*(big?1.6:1)), off=Math.random()*6.28;
    const c1=cols[i], c2=cols[n+i];
    const style=['単色','単色','交互','変色','変色'][Math.random()*5|0];
    const changeAt=rnd(.35,.6);
    for(let j=0;j<cnt;j++){
      const a=off+j/cnt*6.2832+rnd(-.03,.03);
      const col = style==='交互' && j%2 ? c2 : c1;
      const col2= style==='変色' ? c2 : col;
      stars.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,age:0,life:life*rnd(.92,1.05),col,col2,changeAt,sz:(4+i*.6)*S*(big?1.5:1)});
    }
  }
  const [r,g,b]=COLORS[cols[n-1]];
  api.onBurst?.(x,y,`rgb(${r},${g},${b})`,big);   // 月面を花火の色で照らす（game.js）
  glows.push({x,y,r:base*1.6,col:`${r},${g},${b}`,v:1});
  if(sound) big?bigBang():bang(5);            // 音はすべてドーン（特大はどーーン）
}
function step(dt){
  for(const s of stars){
    s.age+=dt; const k=Math.exp(-dt*1.7);
    s.vx*=k; s.vy=s.vy*k+70*S*dt;
    s.x+=s.vx*dt; s.y+=s.vy*dt;
  }
  stars=stars.filter(s=>s.age<s.life);
  // 1秒押し続けたら自動で特大花火
  if(down && !down.fired && performance.now()-down.t>=1000){
    down.fired=true; burst(down.x,down.y,true,true);
  }
  flash*=Math.exp(-dt*7); shake*=Math.exp(-dt*4);
  api.screen.style.transform = shake>.3 ? `translate(${rnd(-shake,shake)}px,${rnd(-shake,shake)}px)` : '';
  for(const g of glows) g.v*=Math.exp(-dt*3.5);
  glows=glows.filter(g=>g.v>.02);
}

function draw(){
  // 残像を残しながら少しずつ透明に戻す
  ctx.globalCompositeOperation='destination-out';
  ctx.globalAlpha=.24; ctx.fillStyle='#000'; ctx.fillRect(0,0,W,H); ctx.globalAlpha=1;
  ctx.globalCompositeOperation='lighter';
  for(const g of glows){
    const gr=ctx.createRadialGradient(g.x,g.y,0,g.x,g.y,g.r);
    gr.addColorStop(0,`rgba(255,255,255,${.25*g.v})`); gr.addColorStop(.3,`rgba(${g.col},${.12*g.v})`); gr.addColorStop(1,`rgba(${g.col},0)`);
    ctx.fillStyle=gr; ctx.fillRect(g.x-g.r,g.y-g.r,g.r*2,g.r*2);
  }
  for(const s of stars){
    const k=s.age/s.life;
    let a=k<.6?1:1-(k-.6)/.4;
    if(k>.7 && Math.random()<.35) a*=.2;        // 消え際のきらめき
    ctx.globalAlpha=a;
    const z=s.sz*(1.2-k*.5);
    ctx.drawImage(SPR[k<s.changeAt?s.col:s.col2],s.x-z,s.y-z,z*2,z*2);
  }
  // 長押し中のため表示
  if(down && !down.fired){
    const k=Math.min(1,(performance.now()-down.t)/1000);
    if(k>.08){
      const full=k>=1, R=(14+k*26)*S;
      ctx.globalAlpha=full?.9+Math.sin(performance.now()/80)*.1:.5;
      ctx.strokeStyle=full?'rgba(255,215,90,1)':'rgba(200,215,255,1)'; ctx.lineWidth=2.5*S;
      ctx.beginPath(); ctx.arc(down.x,down.y,R,-Math.PI/2,-Math.PI/2+k*6.2832); ctx.stroke();
      if(full){ ctx.globalAlpha=.6; ctx.drawImage(GOLD,down.x-R,down.y-R,R*2,R*2); }
    }
  }
  if(flash>.01){ ctx.globalAlpha=flash*.55; ctx.fillStyle='rgba(255,245,225,1)'; ctx.fillRect(0,0,W,H); }
  ctx.globalAlpha=1; ctx.globalCompositeOperation='source-over';
}


/* ---------- 操作 ---------- */
let down=null;
cv.addEventListener('pointerdown',e=>{ audio(); down={x:e.clientX,y:e.clientY,t:performance.now()}; });
cv.addEventListener('pointerup',e=>{
  if(!down) return;
  if(!down.fired) burst(down.x,down.y);         // 特大花火が出たあとは何もしない
  down=null;
});
cv.addEventListener('pointercancel',()=>{ down=null; });
cv.addEventListener('contextmenu',e=>e.preventDefault());

function clear(){
  stars=[]; glows=[]; flash=shake=0; down=null; api.screen.style.transform=''; ctx.clearRect(0,0,W,H);
}
const api={ update(dt){ step(dt); draw(); }, clear, canvas:cv, screen:cv, onBurst:null };
return api;
})();
