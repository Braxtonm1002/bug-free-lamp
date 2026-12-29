'use strict';
const ROUNDS=7,SECONDS=30,app=document.getElementById('app');
const CALLS=[['Ballpark',1],['Close',2],['Dead on',3]];
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const $=id=>document.getElementById(id);
const store={get(k,d){try{return JSON.parse(localStorage.getItem('gap-'+k))??d}catch{return d}},set(k,v){try{localStorage.setItem('gap-'+k,JSON.stringify(v))}catch{}}};
const cleanName=(s,d)=>String(s??'').trim().slice(0,12)||d;
let G=null,timer=0,counter=0,keys=null;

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

/* ---------- rules ---------- */
// How far a call reaches around a guess. Years go by plain distance, everything else by proportion.
function reach(id,g,c){
  if(QUESTIONS[id][3]==='year'){const d=[25,10,3][c];return[g-d,g+d]}
  const [a,b]=[[.5,2],[.75,1.25],[.9,1.1]][c],u=g>=100?1:100; // round outward, so what is shown is what is judged
  return[Math.floor(+(g*a*u).toPrecision(12))/u,Math.ceil(+(g*b*u).toPrecision(12))/u];
}
const reachText=(id,g,c)=>{const [a,b]=reach(id,g,c),u=QUESTIONS[id][3];return (u==='$'?show(a,u):num(a,u==='year'))+' to '+show(b,u)};
const worth=i=>i===ROUNDS-1?2:1;
function landed(id,[g,c]){if(g===null)return false;const [a,b]=reach(id,g,c),x=QUESTIONS[id][2];return a<=x&&x<=b}
function points(i){
  const t=[0,0];
  for(const k of [0,1]){const r=G.r[k][i];landed(G.q[i],r)?t[k]+=CALLS[r[1]][1]*worth(i):t[1-k]+=worth(i)}
  return t;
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
  const both=G.r[1].length,d={v:2,q:G.q,n:both?G.names:[G.names[0]],r:both?G.r:[G.r[0]]};
  return btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(d)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function decode(s){
  try{
    const d=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))));
    const okQ=Array.isArray(d.q)&&d.q.length===ROUNDS&&new Set(d.q).size===ROUNDS&&d.q.every(i=>Number.isInteger(i)&&i>=0&&i<QUESTIONS.length);
    const okR=Array.isArray(d.r)&&[1,2].includes(d.r.length)&&d.r.every(p=>Array.isArray(p)&&p.length===ROUNDS&&p.every(x=>
      Array.isArray(x)&&x.length===2&&(x[0]===null||Number.isFinite(x[0])&&x[0]>0&&x[0]<1e12)&&[0,1,2].includes(x[1])));
    if(d.v!==2||!okQ||!okR||!Array.isArray(d.n))return null;
    return{q:d.q,r:[d.r[0],d.r[1]||[]],names:[cleanName(d.n[0],'Player 1'),cleanName(d.n[1],'Player 2')]};
  }catch{return null}
}
const linkFor=()=>location.href.split('#')[0]+'#c='+encode();

/* ---------- screens ---------- */
function screen(html,tone=0){
  clearInterval(timer);cancelAnimationFrame(counter);keys=null;
  app.innerHTML=html;scrollTo(0,0);
  document.querySelector('meta[name=theme-color]').content=tone?'#d6f24b':'#b9a5ff';
  const h=app.querySelector('h1,h2');if(h){h.tabIndex=-1;h.focus({preventScroll:true})}
  if($('quit'))$('quit').onclick=()=>{if(confirm('Quit this match?'))home()};
}
const nm=k=>esc(G.names[k]);
function head(n){
  const t=G.mode==='send'?null:totals(n);
  return `<div class="bar">${t?`<span>${nm(0)} ${t[0]}</span><span>${nm(1)} ${t[1]}</span>`:`<span>Round ${G.i+1} of ${ROUNDS}</span>`}<button class="x" id="quit" aria-label="Quit match">×</button></div>`;
}

function home(msg=''){
  G=null;if(location.hash)history.replaceState(null,'',location.pathname+location.search);
  let n=store.get('names',[]);if(!Array.isArray(n))n=[];
  screen(`<form id="f" class="home" style="flex:1;display:flex;flex-direction:column">
  <div class="pane t0 a"><h1>Mind<br>the Gap</h1><p class="lead" style="margin-top:20px">Name a number. Say how sure you are. Bold calls score more, but a miss gives your rival a point.</p>${msg?`<p role="alert" style="margin-top:14px"><b>${esc(msg)}</b></p>`:''}</div>
  <div class="pane t1 b"><div class="vs"><input class="nm" id="n0" maxlength="12" placeholder="Player 1" aria-label="Player 1 name" autocomplete="off" value="${esc(n[0]||'')}"><span>vs</span><input class="nm" id="n1" maxlength="12" placeholder="Player 2" aria-label="Player 2 name" autocomplete="off" value="${esc(n[1]||'')}"></div>
  <button class="btn">Play on one screen</button><div class="gap"></div><button type="button" class="btn alt" id="send">Challenge by link</button></div></form>`);
  const begin=mode=>{
    const v=[$('n0').value,$('n1').value];store.set('names',v);
    G={mode,names:v.map((x,k)=>cleanName(x,'Player '+(k+1))),q:deal(ROUNDS),r:[[],[]],i:0,sab:[false,false],by:{}};
    mode==='local'?ready(0):turn(0);
  };
  $('f').onsubmit=e=>{e.preventDefault();begin('local')};
  $('send').onclick=()=>begin('send');
}

// Hand-over screen, filled with the colour of whoever plays next.
function ready(k){
  const i=G.i,fresh=G.r[1-k][i]===undefined,can=fresh&&!(i in G.by)&&!(G.sab[0]&&G.sab[1]);
  screen(`<div class="pane full t${k}">${head(i)}<div class="mid"><h1 class="huge">${nm(k)}, you're up</h1>
  <p class="lead">${fresh?`Round ${i+1} of ${ROUNDS}.${worth(i)>1?' Everything counts double.':''}`:`${nm(1-k)} is locked in.`} ${nm(1-k)}, look away.</p></div>
  ${can?`<p><b>Sabotage</b> lets you choose this round's question. You each get one.</p><div class="sab">${[0,1].map(j=>`<button class="btn alt" id="s${j}" ${G.sab[j]?'disabled':''}>${nm(j)}</button>`).join('')}</div><div class="gap"></div>`:''}
  <button class="btn" id="ok">Show the question</button></div>`,k);
  $('ok').onclick=()=>turn(k);
  if(can)[0,1].forEach(j=>$('s'+j).onclick=()=>sabotage(j));
}
function sabotage(k){
  const opts=deal(3,G.q);G.sab[k]=true;G.by[G.i]=k;
  screen(`<div class="pane full t${k}">${head(G.i)}<div class="mid"><h2 style="font-size:46px">${nm(k)}, pick the question</h2><p class="lead">You'll both answer it, so choose one that will hurt ${nm(1-k)} more.</p></div>
  <div class="calls">${opts.map(o=>`<button class="call" data-q="${o}"><strong style="font-size:20px">${esc(QUESTIONS[o][1])}</strong></button>`).join('')}</div></div>`,k);
  app.querySelectorAll('[data-q]').forEach(b=>b.onclick=()=>{G.q[G.i]=+b.dataset.q;ready(G.i%2)});
}

function turn(k){
  const i=G.i,id=G.q[i],[,q,,unit]=QUESTIONS[id],year=unit==='year';
  let s='',done=false,picking=false;
  screen(`<div class="pane full t${k}">${head(i)}<div class="time" role="timer" aria-label="Time left"><i id="t"></i></div>
  <h2 class="q">${esc(q)}</h2><div class="entry" aria-live="polite"><b id="n"></b><span id="u"></span></div><div id="low"></div></div>`,k);
  const val=()=>s===''||!(+s>0)?null:+s;
  const paint=()=>{
    const [a,b]=s.split('.'),txt=s===''?'?':(unit==='$'?'$':'')+(year?a:(+a||0).toLocaleString('en-US'))+(b===undefined?'':'.'+b);
    $('n').textContent=txt;$('n').className=s?'':'none';
    $('n').style.fontSize=`min(${Math.min(84,Math.floor(700/txt.length))}px,${Math.floor(155/txt.length)}vw)`;
    const v=val();$('u').textContent=v>=1e6?show(v,unit):year?'year':unit==='$'?'dollars':unit;
    if($('ok'))$('ok').disabled=v===null;
  };
  const press=c=>{
    if(picking)return;
    if(c==='back')s=s.slice(0,-1);
    else if(c==='.'){if(!year&&!s.includes('.'))s=(s||'0')+'.'}
    else{
      const n=s==='0'?c:s+c,[a,b='']=n.split('.');
      if(/^0+$/.test(c)&&c.length>1&&(s===''||s.includes('.')))return;
      if(a.length<=(year?4:11)&&b.length<=2)s=n;
    }
    paint();
  };
  const pad=()=>{
    picking=false;
    const key=(c,l=c,x='',lab='')=>`<button class="key ${x}" data-c="${c}" ${lab?`aria-label="${lab}"`:''} ${year&&(c==='.'||c==='000'||c==='000000')?'disabled':''}>${l}</button>`;
    $('low').innerHTML=`<div class="pad">${key(1)+key(2)+key(3)+key('back','⌫','','Delete')+key(4)+key(5)+key(6)+key('000','000','s','Add three zeros')+key(7)+key(8)+key(9)+key('000000','million','s','Add six zeros')+key('.','.','','Decimal point')+key(0)}<button class="key ok" id="ok" style="grid-column:span 2;font-size:19px">Next</button></div>`;
    $('low').querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>press(b.dataset.c));
    $('ok').onclick=calls;paint();
  };
  const calls=()=>{
    const v=val();if(v===null)return;picking=true;
    $('low').innerHTML=`<div class="calls">${CALLS.map(([l,p],c)=>`<button class="call" data-k="${c}"><strong>${l}</strong><span>${reachText(id,v,c)}</span><em>+${p*worth(i)}</em></button>`).join('')}</div>
    <p class="note">${G.mode==='send'?'A miss gives your friend':`Miss, and ${nm(1-k)} gets`} ${worth(i)}.</p><div style="text-align:center"><button class="link" id="edit">Change my number</button></div>`;
    $('low').querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>lock(+b.dataset.k));
    $('edit').onclick=pad;$('low').querySelector('.call').focus({preventScroll:true});
  };
  const lock=c=>{
    if(done)return;done=true;G.r[k][i]=[val(),c];markSeen(id);
    G.mode==='local'&&G.r[1-k][i]===undefined?ready(1-k):reveal();
  };
  pad();
  keys=e=>{
    if(picking||e.metaKey||e.ctrlKey||e.altKey)return;
    if(/^[0-9.]$/.test(e.key))press(e.key);
    else if(e.key==='Backspace')press('back');
    else if(e.key==='Enter'&&document.activeElement?.tagName!=='BUTTON'){e.preventDefault();calls()}
  };
  const end=Date.now()+SECONDS*1000;
  timer=setInterval(()=>{const left=end-Date.now();$('t').style.transform=`scaleX(${Math.max(0,left/SECONDS/1000)})`;if(left<=0)lock(0)},250);
}
addEventListener('keydown',e=>keys&&keys(e));

function reveal(){
  const i=G.i,id=G.q[i],[,q,a,unit,note]=QUESTIONS[id],solo=G.mode==='send',last=i===ROUNDS-1;
  const p=solo?null:points(i);
  const side=k=>{
    const r=G.r[k][i],ok=landed(id,r);
    return `<div class="pane side t${k}">${solo?head(i):k===0?head(i+1).replace(/<span>.*<\/span>/,`<span>Round ${i+1} of ${ROUNDS}</span>`):''}<div class="row"><span>${nm(k)}</span></div>
    <div class="row" style="align-items:center"><div class="guess">${r[0]===null?'No guess':show(r[0],unit==='$'||unit==='year'?unit:'').trim()}</div>${p?`<div class="pts ${p[k]?'':'zero'}"><div class="late">+${p[k]}</div></div>`:''}</div>
    <p>${r[0]===null?'Ran out of time.':`${CALLS[r[1]][0]}: ${reachText(id,r[0],r[1])}`} <b class="late" style="display:inline-block">${ok?'Got it.':(r[0]===null?'':'Missed. ')+(solo?'':`${nm(1-k)} gets ${worth(i)}.`)}</b></p></div>`;
  };
  screen(`${side(0)}<div class="pane truth"><p>${esc(q)}</p><div class="ans" id="ans" aria-hidden="true"></div><p class="sr" style="position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden" role="status">The answer is ${show(a,unit)}</p><small>${esc(note)}</small></div>
  ${solo?'':side(1)}<div class="pane foot t${solo?0:1}"><button class="btn" id="next">${last?'See who won':'Next round'}</button></div>`);
  if(solo&&last)$('next').textContent='Finish';
  const t0=performance.now(),still=matchMedia('(prefers-reduced-motion:reduce)').matches;
  const count=now=>{
    const x=still?1:Math.min(1,Math.max(0,(now-t0-150)/900)),e=1-(1-x)**4;
    $('ans').textContent=x===1?show(a,unit):show(unit==='year'?Math.round(a-120*(1-e)):a<10?+(a*e).toFixed(2):Math.round(a*e),unit);
    if(x<1)counter=requestAnimationFrame(count);
  };
  count(t0);
  $('next').onclick=()=>{if(last)return finish();G.i++;G.mode==='local'?ready(G.i%2):turn(G.mode==='send'?0:1)};
}

const shareHtml=l=>`<button class="btn" id="share">${l}</button><p style="margin-top:14px"><label for="url">Or copy the link</label></p><input class="url" id="url" readonly value="${esc(linkFor())}"><p id="copied" role="status" style="min-height:1.4em;margin:6px 0"></p>`;
function wireShare(text){
  $('url').onfocus=()=>$('url').select();
  $('share').onclick=async()=>{
    const url=$('url').value;
    if(navigator.share&&matchMedia('(pointer:coarse)').matches)try{await navigator.share({text,url});return}catch(e){if(e.name==='AbortError')return}
    try{await navigator.clipboard.writeText(url);$('copied').textContent='Copied. Paste it to your friend.'}
    catch{$('url').focus();$('copied').textContent='Select the link above and copy it.'}
  };
}
function finish(){
  if(G.mode==='send'){
    const n=G.q.filter((id,i)=>landed(id,G.r[0][i])).length;
    screen(`<div class="pane full t0"><div class="mid"><h1 class="huge">You landed ${n} of ${ROUNDS}</h1><p class="lead">Now send it. Your friend gets the same questions and sees your guess after each of theirs.</p></div>${shareHtml('Send the challenge')}<button class="link" id="home">Back to start</button></div>`);
    wireShare(`I landed ${n} of 7 in Mind the Gap. Your turn:`);$('home').onclick=()=>home();return;
  }
  const t=totals(),w=t[0]===t[1]?-1:t[0]>t[1]?0:1,tone=w<0?0:w;
  screen(`<div class="pane full t${tone}"><h1 class="huge" style="margin-top:20px">${w<0?'Dead even':nm(w)+' wins'}</h1>
  <div class="final" role="img" aria-label="${nm(0)} ${t[0]}, ${nm(1)} ${t[1]}">${t[0]}<i></i>${t[1]}</div><p><b>${nm(0)} vs ${nm(1)}</b></p>
  <div style="margin-top:22px">${G.mode==='local'?'<button class="btn" id="again">Rematch</button><div class="gap"></div>':G.mode==='reply'?shareHtml('Send back the result'):''}<button class="btn alt" id="home">New match</button></div>
  <ul class="recap">${G.q.map((id,i)=>{const p=points(i),Q=QUESTIONS[id];return `<li><span>${esc(Q[1])}<br><b>${show(Q[2],Q[3])}</b></span><span>${p[0]} – ${p[1]}</span></li>`}).join('')}</ul></div>`,tone);
  if(G.mode==='reply')wireShare('Our Mind the Gap result:');
  $('home').onclick=()=>home();
  if($('again'))$('again').onclick=()=>{G={mode:'local',names:G.names,q:deal(ROUNDS),r:[[],[]],i:0,sab:[false,false],by:{}};ready(0)};
}

function start(){
  const m=location.hash.match(/^#c=(.+)$/);if(!m)return home();
  const d=decode(m[1]);if(!d)return home('That challenge link is cut off or from an older version. Ask for a new one.');
  G={...d,i:0,sab:[true,true],by:{}};
  if(d.r[1].length){G.mode='result';return finish()}
  G.mode='reply';
  screen(`<form id="f" class="pane full t1"><div class="mid"><h1 class="huge">${nm(0)} wants a duel</h1><p class="lead">Seven questions, ${SECONDS} seconds each. Name a number, then say how sure you are. Bold calls score more, but a miss gives ${nm(0)} a point.</p></div>
  <input class="nm" id="me" maxlength="12" placeholder="Your name" aria-label="Your name" autocomplete="off" style="margin-bottom:20px"><button class="btn">Start</button></form>`,1);
  $('f').onsubmit=e=>{e.preventDefault();G.names[1]=cleanName($('me').value,'Player 2');turn(1)};
}
addEventListener('hashchange',start);
start();
