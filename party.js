'use strict';
/* Party mode: 2 to 8 phones. Everyone connects to the host's phone, which runs the match.
   The host sends the whole match state at each step, so a phone that drops out can rejoin and carry on.
   Guests send: hi, lock, ping, bye. The host sends: lobby, state, locked, full, ping, bye. */
const PARTY_ID='mindthegap-p1-',MAX=8,QUIET=12000;
let P=null; // this phone's party

const partyLink=c=>location.href.split('#')[0]+'#party='+c;
// An answer of null means the player was away: no points either way.
const partyPoints=(k,i)=>{const r=G.r[k][i];return r?worth(i)*(landed(G.q[i],r)?CALLS[r[1]][1]:-1):0};
const partyTotal=(k,n)=>{let t=0;for(let i=0;i<n;i++)t+=partyPoints(k,i);return t};
const send=(c,m)=>{if(c?.open)try{c.send(m)}catch{}};
const stripes=(names,you=-1)=>`<ul class="stripes">${names.map((n,k)=>`<li class="t${k}"><span><b>${esc(n)}</b>${k===you?' (you)':''}</span></li>`).join('')}</ul>`;

function leaveParty(){
  if(!P)return;const p=P;P=null;clearInterval(p.beat);clearTimeout(p.tryer);clearTimeout(p.go);
  try{p.wake?.release()}catch{}
  if(p.host)p.members.forEach(m=>send(m.c,{t:'bye'}));else send(p.c,{t:'bye'});
  setTimeout(()=>{try{p.peer?.destroy()}catch{}},300);
}
function partyHome(msg='',code=''){
  hangup();G=null;
  screen(`<div class="pane full t2"><div class="bar"><span>Party</span><button class="x" id="back" aria-label="Back">×</button></div>
  <div class="mid"><h1 class="huge">${code?'Join the party':'Everyone grab a phone'}</h1><p class="lead">Up to ${MAX} players, one question at a time. A miss costs you a point. Once half of you lock in, the rest have ${HURRY} seconds.</p>${msg?`<p role="alert"><b>${esc(msg)}</b></p>`:''}</div>
  <form id="f"><input class="nm" id="me" maxlength="12" placeholder="Your name" aria-label="Your name" autocomplete="off" value="${esc(store.get('me','')||'')}">
  ${code?`<button class="btn" style="margin-top:20px">Join party ${esc(code)}</button>`:`<button class="btn" style="margin-top:20px">Host a party</button>
  <div class="joinrow"><input class="nm" id="code" maxlength="5" placeholder="Party code" aria-label="Party code" autocomplete="off" autocapitalize="characters" spellcheck="false"><button type="button" class="btn alt" id="join">Join</button></div>`}</form></div>`,2);
  $('back').onclick=()=>home();
  const me=d=>{store.set('me',$('me').value);return cleanName($('me').value,d)};
  const join=()=>{const c=code||cleanCode($('code').value);c.length===5?joinParty(c,me('Player')):$('code').focus()};
  $('f').onsubmit=e=>{e.preventDefault();code||cleanCode($('code').value)?join():hostParty(me('Host'))};
  if($('join'))$('join').onclick=join;
}
function partyNote(title,text,tone=2,buttons=''){
  screen(`<div class="pane full t${tone}"><div class="bar"><span>Party</span><button class="x" id="back" aria-label="Leave">×</button></div><div class="mid"><h1 class="huge">${title}</h1><p class="lead" id="wait" role="status">${text}</p></div>${buttons}</div>`,tone);
  $('back').onclick=()=>partyHome();
}

/* ---------- host ---------- */
async function hostParty(name,tries=0){
  hangup();const p=P={host:true,code:newCode(),members:[{name,c:null,key:'host'}],M:null,match:0};
  partyNote('Opening the party','One moment.');
  try{await loadPeer()}catch{if(P===p)partyHome(trouble);return}
  if(P!==p)return;
  const peer=p.peer=new Peer(PARTY_ID+p.code,{debug:0});
  peer.on('open',()=>{if(P===p&&!p.up){p.up=true;stayAwake(p);lobby()}});
  peer.on('connection',c=>{
    let m=null;
    c.on('data',d=>{
      if(P!==p||!d||typeof d!=='object')return;
      if(!m){
        if(d.t!=='hi')return;
        const key=String(d.key??'').slice(0,40);if(!key||key==='host')return;
        m=p.members.find(x=>x.key===key);
        if(m){const old=m.c;m.c=c;if(old&&old!==c)try{old.close()}catch{}}
        else{
          if(p.members.filter(isHere).length>=MAX){send(c,{t:'full'});setTimeout(()=>c.close(),400);return}
          m={key,c,name:freeName(cleanName(d.name,'Player'))};p.members.push(m);
        }
        m.heard=Date.now();
        if(p.M&&p.M.phase!=='end')send(c,stateFor(m));else{if(p.M&&p.M.seats.includes(m))send(c,stateFor(m));lobby()}
        return;
      }
      if(m.c!==c)return;m.heard=Date.now();
      if(d.t==='bye'){gone(m)}
      else if(d.t==='lock'&&p.M&&d.m===p.M.m)takeLock(p.M.seats.indexOf(m),d.i,d.r);
    });
    c.on('close',()=>{if(P===p&&m&&m.c===c)gone(m)});
  });
  peer.on('error',e=>{
    if(P!==p)return;
    if(e.type==='unavailable-id'&&!p.up&&tries<3)return hostParty(name,tries+1);
    if(!p.up)partyHome(e.type==='browser-incompatible'?'This browser can\'t host a party.':trouble);
  });
  p.again=()=>{if(P===p&&peer.disconnected&&!peer.destroyed)try{peer.reconnect()}catch{}};
  peer.on('disconnected',()=>setTimeout(p.again,1500));
  let last=Date.now();
  p.beat=setInterval(()=>{
    const now=Date.now(),slept=now-last>5000;last=now;
    p.members.forEach(m=>{if(!m.c)return;if(slept)m.heard=now;if(now-m.heard>15000){const c=m.c;gone(m);try{c.close()}catch{}}});
    if(now-(p.pinged||0)>2500){p.pinged=now;tell({t:'ping'})}
    if(p.M?.phase==='turn'&&now>p.M.deadline)endRound();
  },500);
}
const isHere=m=>m.key==='host'||!!m.c;
const tell=msg=>P.members.forEach(m=>send(m.c,msg));
function freeName(n){const used=P.members.map(m=>m.name);let out=n,i=2;while(used.includes(out))out=n+' '+i++;return out}
function gone(m){
  m.c=null;const M=P.M;
  // People keep their seat during a match, so they can come back to it.
  if(!M||!M.seats.includes(m))P.members=P.members.filter(x=>x!==m);
  if(!M||M.phase==='end')lobby();else if(M.phase==='turn')checkRound();
}
// The waiting list: before the first match, and again after each one.
function lobby(){
  const p=P,here=p.members.filter(isHere),names=here.map(m=>m.name);
  here.forEach((m,k)=>send(m.c,{t:'lobby',names,you:k}));
  if(p.M?.phase==='end'){if($('again'))$('again').textContent=here.length>1?`Play again with ${here.length}`:'Everyone else left';if($('again'))$('again').disabled=here.length<2;return}
  if(!$('crowd')){
    screen(`<div class="pane full t0"><div class="bar"><span>Party code</span><button class="x" id="back" aria-label="Close party">×</button></div><h1 class="huge code">${p.code}</h1>
    <button class="btn alt" id="share" style="margin-top:16px">Send the invite</button><p id="copied" role="status" style="min-height:1.4em;margin:6px 0"></p><div id="crowd" class="bleed" aria-live="polite"></div><div class="gap"></div><button class="btn push" id="go"></button></div>`);
    $('back').onclick=()=>{if(P.members.length<2||confirm('Close the party for everyone?'))partyHome()};$('go').onclick=startParty;
    $('share').onclick=async()=>{
      const url=partyLink(p.code),text=`Join my Mind the Gap party. Code ${p.code}:`;
      if(navigator.share&&matchMedia('(pointer:coarse)').matches)try{await navigator.share({text,url});return}catch(e){if(e.name==='AbortError')return}
      try{await navigator.clipboard.writeText(url);$('copied').textContent='Link copied. Paste it in the group chat.'}catch{$('copied').textContent=url}
    };
  }
  $('crowd').innerHTML=stripes(names,0);
  $('go').disabled=here.length<2;$('go').textContent=here.length<2?'Waiting for players':`Start with ${here.length} players`;
}
function startParty(){
  const p=P,seats=p.members.filter(isHere);if(seats.length<2)return;
  p.members=seats.slice();
  const M=p.M={m:++p.match,q:deal(ROUNDS),seats,r:seats.map(()=>[]),i:0,phase:'count'};
  publish();p.go=setTimeout(()=>{if(P===p&&p.M===M)openRound()},3000);
}
function openRound(){
  const M=P.M;M.phase='turn';M.hurry=false;M.opened=Date.now();M.deadline=M.opened+(SECONDS+3)*1000;publish();
}
function stateFor(m){
  const M=P.M,you=M.seats.indexOf(m),done=M.phase==='turn'||M.phase==='count'?M.i:M.i+1;
  return{t:'state',m:M.m,names:M.seats.map(s=>s.name),q:M.q,i:M.i,phase:you<0?'wait':M.phase,you,r:M.r.map(x=>x.slice(0,done)),
    mine:you>=0&&M.phase==='turn'?M.r[you][M.i]||null:null,left:M.phase==='turn'?Math.max(1,Math.min(SECONDS,Math.round((M.deadline-Date.now())/1000)-3)):SECONDS};
}
function publish(){P.members.forEach(m=>send(m.c,stateFor(m)));showState(stateFor(P.members[0]))}
function takeLock(k,i,r){
  const M=P.M;if(k<0||M.phase!=='turn'||i!==M.i||M.r[k][i]||!okAnswer(r))return;
  M.r[k][i]=r;checkRound();
}
function checkRound(){
  const M=P.M,i=M.i,active=M.seats.filter((s,k)=>isHere(s)||M.r[k][i]).length,n=M.r.filter(x=>x[i]).length;
  if(n>=active)return endRound();
  const first=!M.hurry&&n>=Math.ceil(active/2);
  if(first){M.hurry=true;M.deadline=Math.min(M.deadline,Date.now()+(HURRY+3)*1000)}
  const msg={t:'locked',m:M.m,i,n,of:active,hurry:first};tell(msg);showLocked(msg);
}
function endRound(){
  const M=P.M;M.r.forEach(x=>{x[M.i]??=null});M.phase='reveal';publish();
}
function hostNext(){
  const M=P.M;if(M.phase!=='reveal')return;
  if(M.i===ROUNDS-1){M.phase='end';publish();P.members=P.members.filter(isHere);lobby();return}
  M.i++;openRound();
}

/* ---------- guest ---------- */
async function joinParty(code,name){
  hangup();
  // The key lets this tab reclaim its seat after a dropout or a reload.
  let key='';try{key=sessionStorage.getItem('gap-key')||'';if(!key)sessionStorage.setItem('gap-key',key=[...crypto.getRandomValues(new Uint8Array(12))].map(x=>x.toString(16)).join('-'))}catch{key=String(Math.random())}
  const p=P={host:false,code,name,key,c:null,match:0};
  history.replaceState(null,'','#party='+code);
  partyNote('Joining',`Looking for party ${esc(code)}.`);
  try{await loadPeer()}catch{if(P===p)partyHome(trouble,code);return}
  if(P===p){stayAwake(p);findHost(p)}
}
function findHost(p){
  const until=Date.now()+60000;let trying=null,failed=false;
  const later=ms=>{clearTimeout(p.tryer);p.tryer=setTimeout(dial,ms)};
  const line=()=>{
    failed=false;const peer=p.peer=new Peer({debug:0});
    peer.on('open',()=>{if(P===p&&p.peer===peer&&!p.c)dial()});
    peer.on('error',e=>{
      if(P!==p||p.peer!==peer||p.c)return;
      if(e.type==='browser-incompatible')return partyHome('This browser can\'t join a party.');
      if(e.type!=='peer-unavailable')failed=true;
      later(2000);
    });
    later(10000);
  };
  const dial=()=>{
    if(P!==p||p.c)return;
    if(Date.now()>until)return partyHome(p.met?'Lost touch with the host. The party may be over.':failed?trouble:`Couldn't find party ${p.code}. Check the code, and make sure the host has the game open.`,p.code);
    if($('wait')&&!p.met)$('wait').textContent=`Still looking for party ${p.code}. The host needs the game open.`;
    if(!p.peer||p.peer.destroyed||failed){try{p.peer?.destroy()}catch{}return line()}
    if(p.peer.disconnected){try{p.peer.reconnect()}catch{failed=true}return later(2000)}
    try{trying?.close()}catch{}
    const c=trying=p.peer.connect(PARTY_ID+p.code,{reliable:true,serialization:'json'});later(12000);if(!c)return;
    c.on('open',()=>{if(P===p&&trying===c)send(c,{t:'hi',name:p.name,key:p.key})});
    c.on('data',d=>{
      if(P!==p||trying!==c||!d||typeof d!=='object')return;
      if(d.t==='full')return partyHome(`That party is full. ${MAX} players is the limit.`,p.code);
      if(d.t==='bye'){const n=esc(p.hostName||'The host');hangup();partyNote(`${n} ended the party`,'',2,'<button class="btn" id="home">Back to start</button>');$('home').onclick=()=>home();$('back').onclick=()=>home();return}
      p.heard=Date.now();if(!p.c){if(d.t!=='lobby'&&d.t!=='state')return;clearTimeout(p.tryer);p.c=c;p.met=true}
      hearHost(p,d);
    });
    c.on('close',()=>{if(P===p&&p.c===c)dropped(p)});
  };
  clearInterval(p.beat);let last=Date.now();
  p.beat=setInterval(()=>{
    const now=Date.now();if(now-last>6000)p.heard=now-QUIET+5000;last=now; // just woke up: give the line 5 seconds
    if(!p.c)return;send(p.c,{t:'ping'});
    if(now-p.heard>QUIET){const c=p.c;dropped(p);try{c.close()}catch{}}
  },2500);
  dial();
}
function dropped(p){
  p.c=null;partyNote('Reconnecting','You dropped out for a moment. Your seat and score are saved.',G?.me??2);findHost(p);
}
function hearHost(p,d){
  if(d.t==='lobby'&&Array.isArray(d.names)&&d.names.length<=MAX){
    const names=d.names.map(n=>String(n).slice(0,16));p.hostName=names[0];
    if(G?.mode==='party'&&G.over){if($('crowdnote'))$('crowdnote').textContent=`${names[0]} can start another. ${names.length} here.`;return}
    const you=Number.isInteger(d.you)&&d.you>=0&&d.you<MAX?d.you:0;
    screen(`<div class="pane full t${you}"><div class="bar"><span>Party ${esc(p.code)}</span><button class="x" id="back" aria-label="Leave">×</button></div><div class="mid"><h1 class="huge">You're in</h1><p class="lead" role="status">${esc(names[0])} starts the game when everyone's here.</p></div><div class="bleed">${stripes(names,you)}</div></div>`,you);
    $('back').onclick=()=>partyHome();
  }else if(d.t==='state'&&okState(d))showState(d);
  else if(d.t==='locked'&&G?.mode==='party'&&d.m===G.m&&d.i===G.i&&Number.isInteger(d.n)&&Number.isInteger(d.of))showLocked(d);
}
function okState(d){
  const n=d.names?.length;
  return Array.isArray(d.names)&&n>=2&&n<=MAX&&okQuestions(d.q)&&Number.isInteger(d.m)&&Number.isInteger(d.i)&&d.i>=0&&d.i<ROUNDS&&Number.isInteger(d.you)&&d.you<n
    &&['count','turn','reveal','end','wait'].includes(d.phase)&&(d.you>=0||d.phase==='wait')&&Array.isArray(d.r)&&d.r.length===n
    &&d.r.every(x=>Array.isArray(x)&&x.length===(d.phase==='reveal'||d.phase==='end'?d.i+1:x.length)&&x.length<=ROUNDS&&x.every(a=>a===null||okAnswer(a)))&&(d.mine===null||okAnswer(d.mine))&&d.left>0&&d.left<=SECONDS;
}

/* ---------- screens everyone sees ---------- */
function showState(d){
  if(!P.host)P.hostName=String(d.names[0]).slice(0,16);
  if(d.phase==='wait'){G=null;return partyNote('Good timing','A match is on. You\'re in the next one.')}
  G={mode:'party',me:d.you,m:d.m,names:d.names.map(n=>String(n).slice(0,16)),q:d.q,r:d.r.map(x=>x.slice()),i:d.i,by:{},left:d.left};
  if(d.phase==='count')return countIn();
  if(d.phase==='turn'){if(d.mine){G.r[G.me][G.i]=d.mine;return partyLocked()}return turn(G.me)}
  d.phase==='reveal'?partyReveal():partyEnd();
}
function countIn(){
  screen(`<div class="bands">${G.names.map((n,k)=>`<div class="pane t${k}"><h2>${esc(n)}</h2></div>`).join('')}<div class="pane truth"><p class="lead" id="count" role="status">Starting in 3</p></div></div>`,G.me);
  let n=3;timer=setInterval(()=>{if(--n>0&&$('count'))$('count').textContent=`Starting in ${n}`},1000);
}
function lockParty(){
  const i=G.i,r=G.r[G.me][i];G.hurry=null;partyLocked();
  P.host?takeLock(0,i,r):send(P.c,{t:'lock',m:G.m,i,r});
}
function partyLocked(){
  screen(`<div class="pane full t${G.me}">${head(G.i)}<div class="mid"><h1 class="huge">Locked in</h1><p class="lead" id="wait" role="status">Waiting for the others.</p></div></div>`,G.me);
}
function showLocked(d){
  if(d.hurry)G.hurry?.('Half of you are locked in. Hurry!');
  if($('wait'))$('wait').textContent=`${d.n} of ${d.of} locked in.`;
}
function board(n,round){
  const t=G.names.map((_,k)=>partyTotal(k,n)),order=G.names.map((_,k)=>k).sort((a,b)=>t[b]-t[a]||a-b);
  return `<ol class="stripes board">${order.map(k=>{
    const r=G.r[k][n-1],id=G.q[n-1],u=QUESTIONS[id][3],p=round?partyPoints(k,n-1):0;
    return `<li class="t${k}"><span><b>${esc(G.names[k])}</b>${k===G.me?' (you)':''}${round?`<br><small>${!r?'Away':r[0]===null?'Ran out of time':`${u==='$'?show(r[0],'$'):num(r[0],u==='year')}, ${CALLS[r[1]][0].toLowerCase()}`}</small>`:''}</span>${round?`<span class="late gain">${r?signed(p):''}</span>`:''}<span class="sum ${round?'late':''}">${t[k]<0?'−'+-t[k]:t[k]}</span></li>`}).join('')}</ol>`;
}
function partyReveal(){
  const i=G.i,[,q,a,unit,note]=QUESTIONS[G.q[i]],last=i===ROUNDS-1;
  screen(`<div class="pane truth"><div class="bar"><span>Round ${i+1} of ${ROUNDS}</span><button class="x" id="quit" aria-label="Quit match">×</button></div><p>${esc(q)}</p><div class="ans" id="ans" aria-hidden="true"></div><p class="sr" role="status">The answer is ${show(a,unit)}</p><small>${esc(note)}</small></div>
  ${board(i+1,true)}<div class="pane foot t${G.me} grow">${P.host?`<button class="btn" id="next">${last?'See who won':'Next round'}</button>`:`<p class="lead" style="text-align:center">${esc(P.hostName)} ${last?'has the final result':'starts the next round'}.</p>`}</div>`,G.me);
  countUp(a,unit);if($('next'))$('next').onclick=hostNext;
}
function partyEnd(){
  G.over=true;
  const t=G.names.map((_,k)=>partyTotal(k,ROUNDS)),best=Math.max(...t),win=t.map((x,k)=>k).filter(k=>t[k]===best),w=win[0];
  const who=win.length===1?`${esc(G.names[w])} wins`:win.length===2?win.map(k=>esc(G.names[k])).join(' and ')+' tie':`${win.length}-way tie`;
  screen(`<div class="pane t${w}" style="padding-top:36px;padding-bottom:28px"><h1 class="huge">${who}</h1><p class="lead" style="margin-top:12px">with ${plural(best)}</p></div>${board(ROUNDS,false)}
  <div class="pane foot truth grow"><div class="push"></div>${P.host?'<button class="btn lite" id="again">Play again</button>':`<p class="lead" id="crowdnote" role="status" style="text-align:center">${esc(P.hostName)} can start another.</p>`}<div class="gap"></div><button class="btn line" id="home">${P.host?'End the party':'Leave the party'}</button></div>`,w);
  $('home').onclick=()=>home();if($('again'))$('again').onclick=startParty;
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&P){P.again?.();stayAwake(P)}});
