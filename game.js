'use strict';
const ROUNDS=7,SECONDS=25,MAXGAP=.5,app=document.getElementById('app');
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const $=id=>document.getElementById(id);
const store={get(k,d){try{return JSON.parse(localStorage.getItem('gap-'+k))??d}catch{return d}},set(k,v){try{localStorage.setItem('gap-'+k,JSON.stringify(v))}catch{}}};
const cleanName=(s,d)=>String(s??'').trim().slice(0,14)||d;
let G=null,timer=0;

/* ---------- the line each question sits on ---------- */
function lineFor(id){
  const [, ,a,unit]=QUESTIONS[id];
  if(unit==='year')return{year:true,lo:1850,hi:2025,pos:v=>(v-1850)/175,val:p=>Math.round(1850+p*175)};
  // Three powers of ten, with the answer at a scattered (but repeatable) spot.
  const h=Math.abs(Math.sin((id+1)*127.1)*43758.5453)%1,f=.15+h*.7;
  let lo=Math.max(unit==='$'?.1:1,a/10**(3*f));
  lo=+lo.toPrecision(1);
  return{lo,hi:lo*1000,pos:v=>Math.log10(v/lo)/3,val:p=>+(lo*10**(3*p)).toPrecision(3)};
}
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
function num(v,year){
  if(year)return String(v);
  for(const [n,w] of [[1e9,'billion'],[1e6,'million']])if(v>=n)return +(v/n).toFixed(2)+' '+w;
  return v.toLocaleString('en-US',{maximumFractionDigits:v<100?2:0});
}
function show(v,unit){
  if(unit==='year')return String(v);
  if(unit==='$')return '$'+(v<100&&v%1?v.toFixed(2):num(v));
  return num(v)+(unit==='°F'?'':' ')+unit;
}
function parse(s){
  const m=String(s).toLowerCase().replace(/[$,\s]/g,'').match(/^(\d*\.?\d+)(k|thousand|m|million|b|billion)?$/);
  return m?+m[1]*({k:1e3,t:1e3,m:1e6,b:1e9}[m[2]?.[0]]||1):NaN;
}
const short=v=>v>=1e9?v/1e9+'B':v>=1e6?v/1e6+'M':v>=1e3?v/1e3+'K':String(+v.toPrecision(3));
function tape(L){
  let t='';
  const tick=(v,major)=>{const p=L.pos(v);if(p<-1e-9||p>1+1e-9)return;
    t+=`<span class="tick${major?' m':''}" style="left:calc(14px + (100% - 28px)*${p})">${major&&p>.03&&p<.97?`<b>${L.year?v:short(v)}</b>`:''}</span>`};
  if(L.year)for(let y=1850;y<=2025;y+=5)tick(y,y%25===0);
  else for(let e=Math.floor(Math.log10(L.lo));e<=Math.ceil(Math.log10(L.hi));e++)for(let d=1;d<10;d++)tick(+(d*10**e).toPrecision(1),d===1);
  return `<div class="tape">${t}</div>`;
}

/* ---------- rules ---------- */
const worth=i=>i===ROUNDS-1?2:1;
function caught(id,r){const a=QUESTIONS[id][2];return !!r&&r[0]<=a&&a<=r[1]}
function gap(id,r){const L=lineFor(id);return L.pos(r[1])-L.pos(r[0])}
function points(i){
  const id=G.q[i],r=[G.r[0][i],G.r[1][i]],c=r.map(x=>caught(id,x));
  if(c[0]&&c[1]){const d=gap(id,r[0])-gap(id,r[1]);if(Math.abs(d)>1e-9)c[d>0?0:1]=false}
  return c.map(x=>x?worth(i):0);
}
function totals(n=ROUNDS){const t=[0,0];for(let i=0;i<n;i++)points(i).forEach((p,k)=>t[k]+=p);return t}

/* ---------- choosing questions ---------- */
function deal(n,avoid=[]){
  let seen=store.get('seen',[]);if(!Array.isArray(seen))seen=[];
  let pool=QUESTIONS.map((_,i)=>i).filter(i=>!seen.includes(i)&&!avoid.includes(i));
  if(pool.length<n*3){seen=[];store.set('seen',[]);pool=QUESTIONS.map((_,i)=>i).filter(i=>!avoid.includes(i))}
  for(let i=pool.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]]}
  const out=[],count={};
  for(const cap of [n>3?2:1,99])for(const i of pool){const c=QUESTIONS[i][0];
    if(out.length<n&&!out.includes(i)&&(count[c]||0)<cap){out.push(i);count[c]=(count[c]||0)+1}}
  return out;
}
function markSeen(id){const s=store.get('seen',[]);store.set('seen',[...new Set([...(Array.isArray(s)?s:[]),id])])}

/* ---------- challenge links ---------- */
function encode(){
  const d={v:1,q:G.q,n:G.r[1].length?G.names:[G.names[0]],r:G.r[1].length?G.r:[G.r[0]]};
  return btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(d)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function decode(s){
  try{
    const d=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))));
    const okQ=Array.isArray(d.q)&&d.q.length===ROUNDS&&new Set(d.q).size===ROUNDS&&d.q.every(i=>Number.isInteger(i)&&i>=0&&i<QUESTIONS.length);
    const okR=okQ&&Array.isArray(d.r)&&[1,2].includes(d.r.length)&&d.r.every(p=>Array.isArray(p)&&p.length===ROUNDS&&p.every((x,i)=>{
      const L=lineFor(d.q[i]);return Array.isArray(x)&&x.length===2&&x.every(Number.isFinite)&&x[0]<=x[1]&&x[0]>=L.lo*.99&&x[1]<=L.hi*1.01}));
    if(d.v!==1||!okR||!Array.isArray(d.n))return null;
    return{q:d.q,r:[d.r[0],d.r[1]||[]],names:[cleanName(d.n[0],'Player 1'),cleanName(d.n[1],'Player 2')]};
  }catch{return null}
}
const linkFor=()=>location.href.split('#')[0]+'#c='+encode();

/* ---------- screens ---------- */
function screen(html,focus){clearInterval(timer);app.innerHTML=html;scrollTo(0,0);const f=focus&&$(focus);if(f)f.focus({preventScroll:true})}
const tag=k=>`<span class="c${k}">${esc(G.names[k])}</span>`;
function head(n){
  const t=G.mode==='send'?null:totals(n);
  return `<header><div class="score">${t?[0,1].map(k=>`<span class="c${k}">${esc(G.names[k])} ${t[k]}</span>`).join(''):`<span>${tag(0)}'s challenge</span>`}</div><button class="quiet" id="quit">Quit</button></header>`;
}
function wireQuit(){$('quit').onclick=()=>{if(confirm('Quit this match?'))home()}}

function home(msg=''){
  G=null;if(location.hash)history.replaceState(null,'',location.pathname+location.search);
  const n=store.get('names',['','']);
  screen(`<div class="hero"><h1>Mind the Gap</h1>
  <div class="tape" aria-hidden="true">${Array.from({length:41},(_,i)=>`<span class="tick${i%5?'':' m'}" style="left:${i*2.5}%"></span>`).join('')}<span class="fill" style="left:35%;width:22.5%"></span></div>
  <p>Same question, two secret ranges. Catch the answer inside yours to score. If you both catch it, the <b>tighter range wins</b>.</p></div>
  ${msg?`<p role="alert"><b>${esc(msg)}</b></p>`:''}
  <form class="stack" id="f"><div class="two">
  <div class="field"><label for="n0" class="c0">Player 1</label><input type="text" id="n0" maxlength="14" autocomplete="off" value="${esc(n?.[0]||'')}"></div>
  <div class="field"><label for="n1" class="c1">Player 2</label><input type="text" id="n1" maxlength="14" autocomplete="off" value="${esc(n?.[1]||'')}"></div></div>
  <button class="go wide">Play on this screen</button>
  <button type="button" class="wide" id="send">Challenge a friend by link</button></form>
  <p class="soft" style="margin-top:16px">Seven rounds, ${SECONDS} seconds a turn. The last round counts double. For a link challenge, you play first as Player 1, then your friend plays the same questions.</p>`);
  const begin=mode=>{
    const names=[cleanName($('n0').value,'Player 1'),cleanName($('n1').value,'Player 2')];
    store.set('names',[$('n0').value,$('n1').value]);
    G={mode,names,q:deal(ROUNDS),r:[[],[]],i:0,sab:[false,false],by:{}};
    mode==='local'?intro():turn(0);
  };
  $('f').onsubmit=e=>{e.preventDefault();begin('local')};
  $('send').onclick=()=>begin('send');
}

function intro(){
  const i=G.i,first=i%2;
  screen(`${head(i)}<h2>Round ${i+1} of ${ROUNDS}</h2>
  <p style="margin-top:8px">${worth(i)>1?'<b>Last round. This one is worth 2 points.</b> ':''}${tag(first)} goes first. ${tag(1-first)}, look away.</p>
  <button class="go wide" id="ok">${esc(G.names[first])} is ready</button>
  <div style="margin-top:34px"><p class="soft"><b>Sabotage:</b> once per match, choose the question you both have to answer. Pick one you know and they don't.</p>
  <div class="two">${[0,1].map(k=>`<button id="s${k}" ${G.sab[k]||i in G.by?'disabled':''}>${esc(G.names[k])}${G.sab[k]?': used':' sabotages'}</button>`).join('')}</div></div>`,'ok');
  wireQuit();$('ok').onclick=()=>turn(first);
  [0,1].forEach(k=>$('s'+k).onclick=()=>sabotage(k));
}
function sabotage(k){
  const opts=deal(3,G.q);G.sab[k]=true;G.by[G.i]=k;
  screen(`${head(G.i)}<h2>${tag(k)}, pick your weapon</h2><p style="margin-top:8px">${tag(1-k)}, look away. You'll both answer this one.</p>
  <div class="stack">${opts.map(o=>`<button class="pick" data-q="${o}">${esc(QUESTIONS[o][1])}</button>`).join('')}</div>`);
  wireQuit();
  app.querySelectorAll('[data-q]').forEach(b=>b.onclick=()=>{G.q[G.i]=+b.dataset.q;intro()});
}
function pass(k){
  screen(`${head(G.i)}<h2>Locked in.</h2><p style="margin-top:8px">Hand it to ${tag(k)}. No peeking, no hints.</p><button class="go wide" id="ok">${esc(G.names[k])} is ready</button>`,'ok');
  wireQuit();$('ok').onclick=()=>turn(k);
}

function turn(k){
  const i=G.i,id=G.q[i],[cat,q,,unit]=QUESTIONS[id],L=lineFor(id);
  let lo=L.val(.25),hi=L.val(.75);
  screen(`${head(i)}<div class="card"><div class="meta"><span>${cat}, round ${i+1} of ${ROUNDS}${worth(i)>1?', double points':''}</span><span class="clock" id="clock" role="timer">${SECONDS}s</span></div>
  <h2 id="q" tabindex="-1" style="outline:none">${esc(q)}</h2></div>
  ${i in G.by?`<p>Sabotaged by ${tag(G.by[i])}.</p>`:''}
  <div class="ruler" style="--c:var(--p${k})">${tape(L)}<span class="fill" id="fill"></span>
  <input class="slide" type="range" id="a" min="0" max="1000" aria-label="Lowest it could be"><input class="slide" type="range" id="b" min="0" max="1000" aria-label="Highest it could be"><div class="pad"></div></div>
  <div class="two ends"><div class="field"><label for="ta">From${unit==='year'?'':unit==='$'?' ($)':' ('+unit+')'}</label><input type="text" id="ta" autocomplete="off"></div>
  <div class="field"><label for="tb">To</label><input type="text" id="tb" autocomplete="off"></div></div>
  <p class="hint soft" id="hint" role="status">Drag the ends, or type numbers.</p>
  <button class="go wide" id="lock">Lock it in</button>`,'q');
  wireQuit();
  const draw=()=>{
    const p=L.pos(lo),w=L.pos(hi)-p;
    $('a').value=p*1000;$('b').value=(p+w)*1000;$('a').style.zIndex=p>.5?2:1;$('b').style.zIndex=p>.5?1:2;
    $('fill').style.left=p*100+'%';$('fill').style.width=w*100+'%';
    $('ta').value=num(lo,L.year);$('tb').value=num(hi,L.year);
    $('a').setAttribute('aria-valuetext',show(lo,unit));$('b').setAttribute('aria-valuetext',show(hi,unit));
  };
  const set=(end,v)=>{
    v=clamp(v,L.lo,L.hi);if(L.year)v=Math.round(v);
    let wide=false;
    if(end==='a'){lo=v;if(hi<lo)hi=lo;if(L.pos(hi)-L.pos(lo)>MAXGAP+.003){hi=L.val(L.pos(lo)+MAXGAP);wide=true}}
    else{hi=v;if(lo>hi)lo=hi;if(L.pos(hi)-L.pos(lo)>MAXGAP+.003){lo=L.val(L.pos(hi)-MAXGAP);wide=true}}
    $('hint').textContent=wide?'A range can cover half the tape at most.':'Tighter wins, but only if you catch it.';draw();
  };
  for(const e of ['a','b']){
    $(e).oninput=()=>set(e,L.val($(e).value/1000));
    $('t'+e).onchange=()=>{const v=parse($('t'+e).value);if(v>0)set(e,v);else{draw();$('hint').textContent='Type a number, like 1,200 or 3.5 million.'}};
    $('t'+e).onfocus=()=>$('t'+e).select();
    $('t'+e).onkeydown=x=>{if(x.key==='Enter')$('t'+e).blur()};
  }
  draw();
  let done=false;
  const lock=()=>{
    if(done)return;
    // Time can run out mid-typing: count what is in the box.
    if(['ta','tb'].includes(document.activeElement?.id))document.activeElement.blur();
    done=true;clearInterval(timer);G.r[k][i]=[lo,hi];markSeen(id);
    G.mode==='local'&&G.r[1-k][i]===undefined?pass(1-k):reveal();
  };
  $('lock').onclick=lock;
  const end=Date.now()+SECONDS*1000;
  timer=setInterval(()=>{const s=Math.max(0,Math.ceil((end-Date.now())/1000));$('clock').textContent=s+'s';$('clock').classList.toggle('low',s<=5);if(!s)lock()},200);
}

function reveal(){
  const i=G.i,id=G.q[i],[,q,a,unit,note]=QUESTIONS[id],L=lineFor(id),solo=G.mode==='send';
  const ks=solo?[0]:[0,1],hit=ks.map(k=>caught(id,G.r[k][i]));
  let line;
  if(solo)line=hit[0]?'You caught it. Now they have to be tighter.':'It got away. A wide catch will beat you here.';
  else{
    const p=points(i),v=worth(i)>1?'2 points':'the point';
    line=p[0]&&p[1]?'Exactly the same gap. You both score.':p[0]||p[1]?`${tag(p[0]?0:1)} takes ${v}${hit[0]&&hit[1]?' with the tighter range':''}.`:'It slipped past both of you. No points.';
  }
  const bar=k=>{const r=G.r[k][i],p=L.pos(r[0]);
    return `<div class="who"><span class="c${k}">${esc(G.names[k])}</span><span>${unit==='$'?show(r[0],unit):num(r[0],L.year)} to ${show(r[1],unit)}<span class="late">, ${hit[k]?'caught':'missed'}</span></span></div><div class="ruler"><div class="bar b${k}"><i style="left:${p*100}%;width:${(L.pos(r[1])-p)*100}%"></i></div></div>`};
  const last=i===ROUNDS-1;
  screen(`${head(i)}<h2 style="font-size:25px;margin-bottom:22px">${esc(q)}</h2>
  ${ks.map(bar).join('')}<div class="ruler" style="margin-top:14px">${tape(L)}<span class="pin" style="left:${L.pos(a)*100}%"></span></div>
  <div class="late" role="status"><div class="big answer">${show(a,unit)}</div><p class="soft">${esc(note)}</p><p style="font-size:20px"><b>${line}</b></p></div>
  <button class="go wide" id="next">${last?'See the result':'Next round'}</button>`,'next');
  wireQuit();
  $('next').onclick=()=>{if(last)return finish();G.i++;G.mode==='local'?intro():turn(G.mode==='send'?0:1)};
}

function shareBox(label,text){
  return{html:`<div class="stack"><button class="go wide" id="share">${label}</button><div class="field"><label for="url">Or copy this link</label><input type="text" id="url" readonly value="${esc(linkFor())}"></div><p class="soft" id="copied" role="status"></p></div>`,
  wire(){
    $('url').onfocus=()=>$('url').select();
    $('share').onclick=async()=>{
      const url=$('url').value;
      if(navigator.share&&matchMedia('(pointer:coarse)').matches)try{await navigator.share({text,url});return}catch(e){if(e.name==='AbortError')return}
      try{await navigator.clipboard.writeText(url);$('copied').textContent='Link copied. Paste it to your friend.'}
      catch{$('url').focus();$('copied').textContent='Select the link above and copy it.'}
    };
  }};
}
function finish(){
  if(G.mode==='send'){
    const n=G.q.filter((id,i)=>caught(id,G.r[0][i])).length,s=shareBox('Send the challenge','I caught '+n+' of 7 in Mind the Gap. Beat my ranges:');
    screen(`<h2 style="margin:20px 0 8px">You caught ${n} of ${ROUNDS}.</h2><p>Send this link. Your friend gets the same questions, and sees your range after locking in each of theirs.</p>${s.html}<button class="quiet" id="home">Back to start</button>`);
    s.wire();$('home').onclick=()=>home();return;
  }
  const t=totals(),w=t[0]===t[1]?-1:t[0]>t[1]?0:1;
  const s=G.mode==='reply'?shareBox('Send back the result','Our Mind the Gap result:'):null;
  screen(`<h1 style="margin:16px 0 6px;font-size:clamp(44px,13vw,76px);overflow-wrap:anywhere">${w<0?'Dead even':tag(w)+' wins'}</h1>
  <p style="font-size:22px"><b>${tag(0)} ${t[0]}, ${tag(1)} ${t[1]}</b></p>
  <table><thead><tr><th>Question</th><th>Answer</th><th>Won by</th></tr></thead><tbody>${G.q.map((id,i)=>{const p=points(i),Q=QUESTIONS[id];
    return `<tr><td>${esc(Q[1])}</td><td>${show(Q[2],Q[3])}</td><td>${p[0]&&p[1]?'Both':p[0]?tag(0):p[1]?tag(1):'Nobody'}</td></tr>`}).join('')}</tbody></table>
  ${s?s.html:''}<div class="stack">${G.mode==='local'?'<button class="go wide" id="again">Rematch</button>':''}<button class="wide" id="home">New match</button></div>`);
  if(s)s.wire();$('home').onclick=()=>home();
  if($('again'))$('again').onclick=()=>{G={mode:'local',names:G.names,q:deal(ROUNDS),r:[[],[]],i:0,sab:[false,false],by:{}};intro()};
}

function start(){
  clearInterval(timer);
  const m=location.hash.match(/^#c=(.+)$/);if(!m)return home();
  const d=decode(m[1]);if(!d)return home('That challenge link is broken or was cut off. Ask your friend to send it again.');
  G={...d,i:0,sab:[true,true],by:{}};
  if(d.r[1].length){G.mode='result';return finish()}
  G.mode='reply';
  screen(`<h1 style="font-size:clamp(44px,13vw,76px);overflow-wrap:anywhere">${tag(0)} challenged you</h1>
  <p style="margin-top:16px">You'll get the same seven questions, with ${SECONDS} seconds for each. Set a range you think the answer is in. If you both catch it, the <b>tighter range wins</b>.</p>
  <form class="stack" id="f"><div class="field"><label for="me" class="c1">Your name</label><input type="text" id="me" maxlength="14" autocomplete="off"></div><button class="go wide">Start round 1</button></form>`);
  $('f').onsubmit=e=>{e.preventDefault();G.names[1]=cleanName($('me').value,'Player 2');turn(1)};
}
addEventListener('hashchange',start);
start();
