"use strict";

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const LEVELS = [
  { name: "Gentle Breeze", moves: 22, time: 75, leafCount: 3, wind: null,
    leaves: [[210,110],[440,80],[690,125]], target: {x:450,y:510,r:42}, obstacles: [] },
  { name: "Twisted Branches", moves: 24, time: 80, leafCount: 3, wind: null,
    leaves: [[150,90],[450,75],[760,110]], target: {x:450,y:520,r:42},
    obstacles: [{type:"rect",x:260,y:210,w:380,h:28},{type:"circle",x:180,y:390,r:38},{type:"circle",x:720,y:390,r:38}] },
  { name: "Strong Winds", moves: 22, time: 70, leafCount: 4, wind: ["left","right","up"],
    leaves: [[150,100],[350,70],[560,90],[780,130]], target: {x:450,y:515,r:44},
    obstacles: [{type:"rect",x:100,y:280,w:220,h:26},{type:"rect",x:580,y:280,w:220,h:26},{type:"circle",x:450,y:360,r:42}] },
  { name: "Narrow Passage", moves: 24, time: 85, leafCount: 4, wind: ["right","left","down","up"],
    leaves: [[90,90],[220,90],[680,90],[810,90]], target: {x:450,y:520,r:42},
    obstacles: [{type:"rect",x:320,y:180,w:260,h:26},{type:"rect",x:320,y:300,w:260,h:26},{type:"rect",x:320,y:420,w:260,h:26},{type:"circle",x:150,y:380,r:34},{type:"circle",x:750,y:380,r:34}] },
  { name: "Bonsai Master", moves: 26, time: 90, leafCount: 5, wind: ["left","down","right","up","left"],
    leaves: [[100,80],[260,70],[450,75],[650,70],[810,90]], target: {x:450,y:525,r:46},
    obstacles: [{type:"rect",x:220,y:185,w:460,h:24},{type:"rect",x:330,y:300,w:240,h:24},{type:"circle",x:120,y:410,r:38},{type:"circle",x:780,y:410,r:38},{type:"circle",x:450,y:430,r:32}] }
];

const state = {
  screen: "menuScreen", level: 0, unlocked: loadUnlockedLevel(),
  running: false, paused: false, moves: 0, time: 0, score: 0, totalScore: 0,
  leaves: [], obstacles: [], target: null, playerWind: {x:0,y:0}, ambientWind: {x:0,y:0},
  lastTime: 0, timerAccumulator: 0, windIndex: 0, windAccumulator: 0, loopVersion: 0, lastCollisionSound: 0, muted: localStorage.getItem("bonsaiMuted") === "true",
  audio: null, swipeStart: null
};

const screens = [...document.querySelectorAll(".screen")];
function showScreen(id) {
  screens.forEach(s => s.classList.toggle("active", s.id === id));
  state.screen = id;
}

function vibrate(pattern = 20) { if (navigator.vibrate) navigator.vibrate(pattern); }
function initAudio() {
  if (!state.audio) state.audio = new (window.AudioContext || window.webkitAudioContext)();
  if (state.audio.state === "suspended") state.audio.resume();
}
function tone(freq = 440, duration = .08, type = "sine", volume = .025) {
  if (state.muted || !state.audio) return;
  const o = state.audio.createOscillator(), g = state.audio.createGain();
  o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(volume, state.audio.currentTime);
  g.gain.exponentialRampToValueAtTime(.001, state.audio.currentTime + duration);
  o.connect(g); g.connect(state.audio.destination); o.start(); o.stop(state.audio.currentTime + duration);
}

function loadUnlockedLevel() {
  const saved = Number(localStorage.getItem("bonsaiUnlocked"));
  return Number.isInteger(saved) ? Math.min(5, Math.max(1, saved)) : 1;
}

function readScore(key) {
  const score = Number(localStorage.getItem(key));
  return Number.isSafeInteger(score) && score >= 0 ? score : 0;
}

function makeLevel(levelIndex) {
  const level = LEVELS[levelIndex];
  state.level = levelIndex; state.moves = level.moves; state.time = level.time;
  state.score = 0; state.totalScore = 0; state.running = true; state.paused = false;
  state.timerAccumulator = 0;
  state.obstacles = level.obstacles.map(o => ({...o}));
  state.target = {...level.target}; state.windIndex = 0; state.windAccumulator = 0;
  state.ambientWind = {x:0,y:0};
  state.leaves = level.leaves.map((p,i) => ({x:p[0],y:p[1],vx:0,vy:0,r:13,delivered:false,id:i,phase:Math.random()*6}));
  document.getElementById("levelText").textContent = String(levelIndex + 1);
  document.getElementById("movesText").textContent = state.moves;
  document.getElementById("scoreText").textContent = `0/${level.leafCount}`;
  document.getElementById("timerText").textContent = state.time;
  document.getElementById("pauseOverlay").hidden = true;
  document.getElementById("windText").textContent = level.wind ? "Changing" : "Calm";
  showScreen("gameScreen");
  resizeCanvas();
  state.lastTime = performance.now();
  const loopVersion = ++state.loopVersion;
  requestAnimationFrame(now => gameLoop(now, loopVersion));
}

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(rect.width * dpr); canvas.height = Math.round(rect.height * dpr);
  ctx.setTransform(canvas.width / 900, 0, 0, canvas.height / 600, 0, 0);
}

function windVector(direction) {
  return {left:{x:-1,y:0},right:{x:1,y:0},up:{x:0,y:-1},down:{x:0,y:1}}[direction] || {x:0,y:0};
}

function applyWind(direction) {
  if (!state.running || state.paused || state.moves <= 0) return;
  initAudio();
  state.moves--;
  document.getElementById("movesText").textContent = state.moves;
  const v = windVector(direction);
  state.playerWind = v;
  state.leaves.forEach(l => {
    if (l.delivered) return;
    l.vx += v.x * 155; l.vy += v.y * 155;
  });
  document.getElementById("windText").textContent = ({left:"Left",right:"Right",up:"Up",down:"Down"})[direction];
  document.querySelector(".wind-arrow").style.transform = `rotate(${{left:180,right:0,up:-90,down:90}[direction]}deg)`;
  tone(direction === "up" ? 520 : 360, .09, "triangle", .018);
  vibrate(12);
  const loopVersion = state.loopVersion;
  setTimeout(() => { if (state.running && state.loopVersion === loopVersion) state.playerWind = {x:0,y:0}; }, 650);
  if (state.moves === 0) setTimeout(() => {
    if (state.loopVersion === loopVersion) checkMoveLoss();
  }, 1200);
}

function circleRectCollision(c, r) {
  const x = Math.max(r.x, Math.min(c.x, r.x + r.w));
  const y = Math.max(r.y, Math.min(c.y, r.y + r.h));
  const dx = c.x-x, dy=c.y-y;
  return dx*dx+dy*dy < c.r*c.r;
}

function playCollisionSound() {
  const now=performance.now();
  if(now-state.lastCollisionSound<120)return;
  state.lastCollisionSound=now;
  tone(180,.04,"square",.012);
}

function collideLeaf(l) {
  for (const o of state.obstacles) {
    if (o.type === "circle") {
      const dx=l.x-o.x, dy=l.y-o.y, dist=Math.hypot(dx,dy)||1, min=l.r+o.r;
      if (dist<min) { const nx=dx/dist,ny=dy/dist;l.x=o.x+nx*min;l.y=o.y+ny*min; const dot=l.vx*nx+l.vy*ny; l.vx-=1.7*dot*nx;l.vy-=1.7*dot*ny; playCollisionSound(); }
    } else if (circleRectCollision(l,o)) {
      const left=Math.abs(l.x-(o.x-l.r)),right=Math.abs(l.x-(o.x+o.w+l.r));
      const top=Math.abs(l.y-(o.y-l.r)),bottom=Math.abs(l.y-(o.y+o.h+l.r));
      const min=Math.min(left,right,top,bottom);
      if (min===left){l.x=o.x-l.r;l.vx=Math.abs(l.vx)*-.8}else if(min===right){l.x=o.x+o.w+l.r;l.vx=Math.abs(l.vx)*.8}else if(min===top){l.y=o.y-l.r;l.vy=Math.abs(l.vy)*-.8}else{l.y=o.y+o.h+l.r;l.vy=Math.abs(l.vy)*.8}
    }
  }
  if (l.x-l.r<12){l.x=l.r+12;l.vx=Math.abs(l.vx)*.55}
  if (l.x+l.r>888){l.x=888-l.r;l.vx=-Math.abs(l.vx)*.55}
  if (l.y-l.r<12){l.y=l.r+12;l.vy=Math.abs(l.vy)*.55}
  if (l.y+l.r>588){l.y=588-l.r;l.vy=-Math.abs(l.vy)*.55}
}

function update(dt) {
  if (!state.running || state.paused) return;
  state.timerAccumulator += dt;
  if (state.timerAccumulator >= 1) {
    const ticks = Math.floor(state.timerAccumulator); state.timerAccumulator -= ticks;
    state.time = Math.max(0,state.time-ticks); document.getElementById("timerText").textContent=state.time;
    if (state.time <= 0) endGame(false);
  }

  const level=LEVELS[state.level];
  if (level.wind) {
    state.windAccumulator += dt;
    if (state.windAccumulator >= 7) {
      state.windAccumulator=0;
      const dir=level.wind[state.windIndex++%level.wind.length];
      const v=windVector(dir); state.ambientWind=v;
      document.getElementById("windText").textContent="Wind "+({left:"←",right:"→",up:"↑",down:"↓"})[dir];
    }
  } else state.ambientWind={x:0,y:0};

  state.leaves.forEach(l => {
    if (l.delivered) return;
    l.vx += (state.ambientWind.x*12 - l.vx*.035) * dt;
    l.vy += (state.ambientWind.y*12 - l.vy*.035 + 18) * dt;
    l.vx *= Math.pow(.985,dt*60); l.vy *= Math.pow(.985,dt*60);
    l.x += l.vx*dt; l.y += l.vy*dt;
    collideLeaf(l);
    const dx=l.x-state.target.x, dy=l.y-state.target.y;
    if (Math.hypot(dx,dy)<state.target.r-l.r*.25) {
      l.delivered=true; l.vx=0;l.vy=0; state.score++;
      document.getElementById("scoreText").textContent=`${state.score}/${level.leafCount}`;
      tone(660,.16,"sine",.035); vibrate([15,30,15]);
      state.totalScore += 100 + state.moves*5 + state.time;
      if (state.score===level.leafCount) {
        const loopVersion = state.loopVersion;
        setTimeout(() => {
          if (state.loopVersion === loopVersion) endLevel(true);
        },500);
      }
    }
  });
}

function checkMoveLoss() {
  if (state.running && state.score < LEVELS[state.level].leafCount) endGame(false);
}

function draw() {
  ctx.clearRect(0,0,900,600);
  const g=ctx.createLinearGradient(0,0,0,600);g.addColorStop(0,"#edf0da");g.addColorStop(1,"#bdcaa3");ctx.fillStyle=g;ctx.fillRect(0,0,900,600);
  ctx.fillStyle="rgba(255,255,255,.28)";ctx.beginPath();ctx.arc(760,95,58,0,Math.PI*2);ctx.fill();
  ctx.fillStyle="#aebc94";ctx.beginPath();ctx.moveTo(0,600);ctx.lineTo(0,430);ctx.quadraticCurveTo(130,360,260,430);ctx.quadraticCurveTo(430,300,610,430);ctx.quadraticCurveTo(760,350,900,420);ctx.lineTo(900,600);ctx.fill();
  ctx.strokeStyle="rgba(74,91,65,.12)";ctx.lineWidth=2;
  for(let i=0;i<12;i++){ctx.beginPath();ctx.moveTo(i*85,-20);ctx.bezierCurveTo(i*85+80,120,i*70-50,230,i*85+30,420);ctx.stroke();}

  // Bonsai silhouette
  ctx.strokeStyle="#6b5038";ctx.lineWidth=19;ctx.lineCap="round";
  ctx.beginPath();ctx.moveTo(450,540);ctx.quadraticCurveTo(430,430,470,350);ctx.stroke();
  ctx.lineWidth=11;ctx.beginPath();ctx.moveTo(466,390);ctx.quadraticCurveTo(570,330,625,270);ctx.moveTo(450,420);ctx.quadraticCurveTo(340,350,270,290);ctx.stroke();
  ctx.fillStyle="#476b4b";
  [[350,260,90],[520,245,105],[625,270,72],[275,290,74],[450,330,95]].forEach(c=>{ctx.beginPath();ctx.ellipse(c[0],c[1],c[2]*.8,c[2]*.42,0,0,Math.PI*2);ctx.fill();});

  // Target vessel
  ctx.save();ctx.shadowColor="#f1d78a";ctx.shadowBlur=24;ctx.fillStyle="rgba(233,202,119,.38)";ctx.beginPath();ctx.arc(state.target.x,state.target.y,state.target.r,0,Math.PI*2);ctx.fill();ctx.restore();
  ctx.strokeStyle="#d4ae63";ctx.lineWidth=3;ctx.setLineDash([7,7]);ctx.beginPath();ctx.arc(state.target.x,state.target.y,state.target.r,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
  ctx.fillStyle="#8a6248";ctx.fillRect(state.target.x-42,state.target.y+18,84,46);ctx.fillStyle="#a47a5d";ctx.fillRect(state.target.x-50,state.target.y+12,100,16);

  state.obstacles.forEach(o=>{
    ctx.fillStyle="#7d6047";ctx.strokeStyle="#5d4837";ctx.lineWidth=3;
    if(o.type==="circle"){
      ctx.beginPath();ctx.arc(o.x,o.y,o.r,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.fillStyle="#5f7a50";ctx.beginPath();ctx.arc(o.x-5,o.y-8,o.r*.65,0,Math.PI*2);ctx.fill();
    }else{ctx.beginPath();ctx.roundRect(o.x,o.y,o.w,o.h,10);ctx.fill();ctx.stroke();
      ctx.fillStyle="#526f49";ctx.beginPath();ctx.ellipse(o.x+o.w*.5,o.y-4,o.w*.48,12,0,0,Math.PI*2);ctx.fill();}
  });

  state.leaves.forEach(l=>{
    if(l.delivered)return;
    ctx.save();ctx.translate(l.x,l.y);ctx.rotate(l.phase+Math.atan2(l.vy,l.vx)*.25);
    ctx.fillStyle="#b85f43";ctx.beginPath();ctx.moveTo(0,-l.r);ctx.bezierCurveTo(13,-8,13,10,0,l.r);ctx.bezierCurveTo(-13,9,-13,-8,0,-l.r);ctx.fill();
    ctx.strokeStyle="#80533b";ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(0,-11);ctx.lineTo(0,11);ctx.stroke();ctx.restore();
  });
}

function gameLoop(now, loopVersion) {
  if (loopVersion !== state.loopVersion || state.screen !== "gameScreen") return;
  const dt=Math.min((now-state.lastTime)/1000,.032);state.lastTime=now;
  update(dt);draw();
  if(state.running&&!state.paused)requestAnimationFrame(nextNow=>gameLoop(nextNow,loopVersion));
}

function endLevel(completed) {
  if (!completed || !state.running) return;
  state.running=false;
  const bonus=state.moves*10+state.time*2;
  state.totalScore+=bonus;
  const saveKey=`bonsaiScore${state.level+1}`;
  const old=readScore(saveKey);
  if(state.totalScore>old)localStorage.setItem(saveKey,state.totalScore);
  state.unlocked=Math.max(state.unlocked,state.level+2);
  localStorage.setItem("bonsaiUnlocked",String(Math.min(state.unlocked,5)));
  document.getElementById("finalScore").textContent=state.totalScore;
  document.getElementById("bestScore").textContent=Math.max(old,state.totalScore);
  document.getElementById("completeMessage").textContent=LEVELS[state.level].name+" — the breeze found its way.";
  document.getElementById("nextLevelButton").textContent=state.level===4?"See Final Result":"Next Level →";
  showScreen("completeScreen");
}

function endGame(won) {
  if (!state.running) return;
  state.running=false;
  if(won)return;
  showScreen("gameOverScreen");tone(150,.35,"sawtooth",.018);
}

function buildLevels() {
  const grid=document.getElementById("levelGrid");grid.innerHTML="";
  LEVELS.forEach((level,i)=>{
    const unlocked=i+1<=state.unlocked;
    const button=document.createElement("button");button.type="button";button.className="level-button"+(unlocked?"":" locked");
    button.innerHTML=`<strong>${i+1}</strong><span>${level.name}</span><small>${unlocked?(readScore(`bonsaiScore${i+1}`)+" pts"):"Locked"}</small>`;
    button.disabled=!unlocked;button.addEventListener("click",()=>makeLevel(i));grid.appendChild(button);
  });
}

function togglePause() {
  if(!state.running)return;
  state.paused=!state.paused;
  document.getElementById("pauseOverlay").hidden=!state.paused;
  document.getElementById("pauseButton").setAttribute("aria-pressed",String(state.paused));
  if(!document.hidden)document.getElementById(state.paused?"resumeButton":"pauseButton").focus();
  if(!state.paused){state.lastTime=performance.now();requestAnimationFrame(now=>gameLoop(now,state.loopVersion));}
}

// Screen navigation
document.getElementById("startButton").addEventListener("click",()=>makeLevel(0));
 document.getElementById("howStartButton").addEventListener("click",()=>makeLevel(0));
document.getElementById("howButton").addEventListener("click",()=>showScreen("howScreen"));
document.getElementById("levelsButton").addEventListener("click",()=>{buildLevels();showScreen("levelsScreen")});
document.getElementById("brandButton").addEventListener("click",()=>{state.running=false;showScreen("menuScreen")});
document.querySelectorAll("[data-back]").forEach(b=>b.addEventListener("click",()=>{
  if(b.dataset.back=== "menuScreen")state.running=false;
  if(b.dataset.back=== "levelsScreen")buildLevels();showScreen(b.dataset.back);
}));

document.querySelectorAll("[data-direction]").forEach(b=>b.addEventListener("pointerdown",e=>{e.preventDefault();applyWind(b.dataset.direction)}));
document.getElementById("restartButton").addEventListener("click",()=>makeLevel(state.level));
document.getElementById("pauseButton").addEventListener("click",togglePause);
document.getElementById("resumeButton").addEventListener("click",togglePause);
document.getElementById("pauseRestartButton").addEventListener("click",()=>makeLevel(state.level));
document.getElementById("retryButton").addEventListener("click",()=>makeLevel(state.level));
document.getElementById("nextLevelButton").addEventListener("click",()=>{
  if(state.level<4)makeLevel(state.level+1);else{
    const total=[1,2,3,4,5].reduce((sum,n)=>sum+readScore(`bonsaiScore${n}`),0);
    const high=readScore("bonsaiHighScore");if(total>high)localStorage.setItem("bonsaiHighScore",total);
    document.getElementById("totalScore").textContent=total;document.getElementById("highScore").textContent=Math.max(total,high);showScreen("victoryScreen");
  }
});
document.getElementById("victoryMenuButton").addEventListener("click",()=>showScreen("menuScreen"));
function updateSoundButton(button) {
  button.textContent=state.muted?"♪̸":"♪";
  button.setAttribute("aria-label","Mute sound");
  button.setAttribute("aria-pressed",String(state.muted));
}
const soundButton=document.getElementById("soundButton");
soundButton.addEventListener("click",e=>{
  state.muted=!state.muted;
  localStorage.setItem("bonsaiMuted",String(state.muted));
  if(!state.muted)initAudio();
  updateSoundButton(e.currentTarget);
});
updateSoundButton(soundButton);

// Touch and pointer swipe controls
canvas.addEventListener("pointerdown",e=>{state.swipeStart={x:e.clientX,y:e.clientY};canvas.setPointerCapture?.(e.pointerId)});
canvas.addEventListener("pointerup",e=>{
  if(!state.swipeStart)return;const dx=e.clientX-state.swipeStart.x,dy=e.clientY-state.swipeStart.y;state.swipeStart=null;
  if(Math.hypot(dx,dy)<28)return;
  applyWind(Math.abs(dx)>Math.abs(dy)?(dx>0?"right":"left"):(dy>0?"down":"up"));
});
canvas.addEventListener("pointercancel",()=>{state.swipeStart=null});

window.addEventListener("resize",()=>{if(state.screen=== "gameScreen")resizeCanvas()});
window.addEventListener("keydown",e=>{
  if(e.repeat)return;
  const map={ArrowLeft:"left",ArrowRight:"right",ArrowUp:"up",ArrowDown:"down",a:"left",d:"right",w:"up",s:"down"};
  const direction=map[e.key]||map[e.key.toLowerCase()];
  if(direction){e.preventDefault();applyWind(direction)}
  if(e.key.toLowerCase()==="p"||e.key==="Escape")togglePause();
});
document.addEventListener("visibilitychange",()=>{if(document.hidden&&state.running&&!state.paused)togglePause()});

buildLevels();