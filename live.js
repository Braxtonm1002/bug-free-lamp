'use strict';
/* Live mode: two phones, same question, same moment.
   PeerJS introduces the phones, then they talk directly. The host is player 0 and deals the questions.
   Messages: hi, full, start, lock, ready, again, ping, bye. */
const LIVE_ID='mindthegap-v1-',HURRY=10,ABC='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
let L=null; // the current connection

const other=()=>1-L.me;
const cleanCode=s=>String(s??'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5);
const roomLink=c=>location.href.split('#')[0]+'#live='+c;
const newCode=()=>[...crypto.getRandomValues(new Uint8Array(5))].map(x=>ABC[x%ABC.length]).join('');
const PEER_JS=['https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js','https://unpkg.com/peerjs@1.5.5/dist/peerjs.min.js'];
const addScript=src=>new Promise((ok,no)=>{
  const s=document.createElement('script'),end=e=>{clearTimeout(t);e?(s.remove(),no(e)):ok()},t=setTimeout(()=>end(Error('slow')),8000);
  s.src=src;s.onload=()=>end(window.Peer?null:Error('empty'));s.onerror=()=>end(Error('blocked'));document.body.append(s);
});
// Only fetched when someone opens a live room. The second address is a backup.
async function loadPeer(){for(const u of PEER_JS){if(window.Peer)return;try{return await addScript(u)}catch{}}throw Error('peerjs')}
function hangup(){
  leaveParty();
  if(!L)return;const l=L;L=null;clearInterval(l.beat);clearTimeout(l.tryer);
  try{l.wake?.release()}catch{}
  if(l.c?.open)try{l.c.send({t:'bye'})}catch{}
  setTimeout(()=>{try{l.peer?.destroy()}catch{}},300);
}
const say=m=>{if(L?.c?.open)L.c.send({...m,m:L.match})};

function liveHome(msg='',code=''){
  hangup();G=null;
  screen(`<div class="pane full t1"><div class="bar"><span>Live match</span><button class="x" id="back" aria-label="Back">×</button></div>
  <div class="mid"><h1 class="huge">${code?'Join the duel':'Two phones, one duel'}</h1><p class="lead">You both get the question at the same moment. Once one of you locks in, the other has ${HURRY} seconds.</p>${msg?`<p role="alert"><b>${esc(msg)}</b></p>`:''}</div>
  <form id="f"><input class="nm" id="me" maxlength="12" placeholder="Your name" aria-label="Your name" autocomplete="off" value="${esc(store.get('me','')||'')}">
  ${code?`<div class="gap"></div><button class="btn" style="margin-top:8px">Join room ${esc(code)}</button>`:`<button class="btn" style="margin-top:20px">Start a room</button>
  <div class="joinrow"><input class="nm" id="code" maxlength="5" placeholder="Room code" aria-label="Room code" autocomplete="off" autocapitalize="characters" spellcheck="false"><button type="button" class="btn alt" id="join">Join</button></div>`}</form></div>`,1);
  $('back').onclick=()=>home();
  const me=()=>{store.set('me',$('me').value);return cleanName($('me').value,'')};
  $('f').onsubmit=e=>{e.preventDefault();
    if(code)joinRoom(code,me()||'Player 2');
    else if(cleanCode($('code').value).length===5)joinRoom(cleanCode($('code').value),me()||'Player 2');
    else hostRoom(me()||'Player 1')};
  if($('join'))$('join').onclick=()=>{const c=cleanCode($('code').value);c.length===5?joinRoom(c,me()||'Player 2'):$('code').focus()};
}
function waiting(title,text,extra='',tone=0){
  screen(`<div class="pane full t${tone}"><div class="bar"><span>Live match</span><button class="x" id="back" aria-label="Leave">×</button></div><div class="mid"><h1 class="huge">${title}</h1><p class="lead" id="wait" role="status">${text}</p></div>${extra}</div>`,tone);
  $('back').onclick=()=>liveHome();
}
const trouble='Couldn\'t reach the matchmaking service. Check your connection, or use a link challenge instead. An ad blocker can also cause this.';

async function hostRoom(name,tries=0){
  hangup();const l=L={me:0,name,match:0,beat:0},code=l.code=newCode();
  waiting('Opening a room','One moment.');
  try{await loadPeer()}catch{if(L===l)liveHome(trouble);return}
  if(L!==l)return;
  const p=l.peer=new Peer(LIVE_ID+code,{debug:0});
  p.on('open',()=>{
    if(L!==l||l.c||l.shown)return;l.shown=true;
    waiting(`<span class="code">${code}</span>`,'Send your friend the link, or read them this code. The match starts when they join.',`<button class="btn" id="share">Send the invite</button><p id="copied" role="status" style="min-height:1.4em;margin:8px 0"></p>`);
    $('share').onclick=async()=>{
      const url=roomLink(code),text=`Play me live in Mind the Gap. Room ${code}:`;
      if(navigator.share&&matchMedia('(pointer:coarse)').matches)try{await navigator.share({text,url});return}catch(e){if(e.name==='AbortError')return}
      try{await navigator.clipboard.writeText(url);$('copied').textContent='Link copied. Paste it to your friend.'}catch{$('copied').textContent=url}
    };
  });
  p.on('connection',c=>{
    c.on('data',d=>{
      if(L!==l)return;
      if(l.c&&l.c!==c){if(d?.t==='hi'){try{c.send({t:'full'})}catch{}setTimeout(()=>c.close(),400)}return}
      if(!l.c){
        if(d?.t!=='hi')return;
        l.c=c;l.rival=cleanName(d.name,'Player 2');watch(l);deal1();return;
      }
      hear(d);
    });
    c.on('close',()=>{if(L===l&&l.c===c)lost()});
  });
  p.on('error',e=>{
    if(L!==l||l.c)return;
    if(e.type==='unavailable-id'&&!l.shown&&tries<3)return hostRoom(name,tries+1);
    if(!l.shown)liveHome(e.type==='browser-incompatible'?'This browser can\'t play live. Try a link challenge instead.':trouble);
    else setTimeout(()=>{if(L===l&&!l.c&&p.destroyed)liveHome('Your room closed. Start a new one and send that link.')},0);
  });
  keepListed(l);
}
// Phones drop the matchmaking line when you switch apps to send the invite, so pick it back up.
function keepListed(l){
  const again=()=>{if(L===l&&!l.c&&l.peer.disconnected&&!l.peer.destroyed)try{l.peer.reconnect()}catch{}};
  l.peer.on('disconnected',()=>setTimeout(again,1500));l.again=again;
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){L?.again?.();if(L?.c)stayAwake(L)}});

async function joinRoom(code,name){
  hangup();const l=L={me:1,name,match:0,beat:0,code},until=Date.now()+60000;
  waiting('Joining',`Looking for room ${code}.`,'',1);
  try{await loadPeer()}catch{if(L===l)liveHome(trouble,code);return}
  if(L!==l)return;
  const p=l.peer=new Peer({debug:0});
  let c=null;
  const retry=()=>{
    if(L!==l||l.c)return;clearTimeout(l.tryer);
    if(Date.now()>until)return liveHome(`Couldn't connect to room ${code}. Check the code, and ask your friend to keep the game open. If you're both there, try the same Wi-Fi or a link challenge.`,code);
    if($('wait'))$('wait').textContent=`Still looking for room ${code}. Your friend needs the game open on their screen.`;
    l.tryer=setTimeout(dial,2000);
  };
  const dial=()=>{
    if(L!==l||l.c)return;try{c?.close()}catch{}
    if(p.disconnected){try{p.reconnect()}catch{}return retry()}
    const mine=c=p.connect(LIVE_ID+code,{reliable:true,serialization:'json'});if(!mine)return retry();
    clearTimeout(l.tryer);l.tryer=setTimeout(retry,12000);
    mine.on('open',()=>{if(L===l&&c===mine)mine.send({t:'hi',name})});
    mine.on('data',d=>{
      if(L!==l||c!==mine)return;
      if(!l.c){
        if(d?.t==='full')return liveHome('That room already has two players.');
        if(d?.t!=='start')return;
        clearTimeout(l.tryer);l.c=mine;watch(l);
      }
      hear(d);
    });
    mine.on('close',()=>{if(L===l&&l.c===mine)lost()});
  };
  p.on('open',()=>{if(!l.c&&!c)dial()});
  p.on('error',e=>{
    if(L!==l||l.c)return;
    if(e.type==='peer-unavailable')return retry();
    liveHome(e.type==='browser-incompatible'?'This browser can\'t play live. Ask your friend for a link challenge instead.':trouble,code);
  });
}

/* ---------- once connected ---------- */
async function stayAwake(l){try{l.wake=await navigator.wakeLock?.request('screen')}catch{}}
function watch(l){
  l.heard=Date.now();stayAwake(l);let last=Date.now();
  l.beat=setInterval(()=>{
    const now=Date.now();if(now-last>6000)l.heard=now; // this phone was asleep, so give the other a fresh chance
    last=now;say({t:'ping'});
    if(now-l.heard>15000)lost();
  },2500);
}
function lost(gone=false){
  const l=L;if(!l)return;const them=esc(l.rival||'Your friend');
  const over=G?.mode==='live'&&G.over;hangup();
  if(over){if($('again')){$('again').disabled=true;$('again').textContent=`${G.names[1-l.me]} left`}return}
  const done=G?.mode==='live'?G.r[0].filter((x,i)=>x&&G.r[1][i]).length:0,t=done?totals(done):null;
  screen(`<div class="pane full t${l.me}"><div class="mid"><h1 class="huge">${gone?`${them} left`:'Connection lost'}</h1><p class="lead">${gone?'':`The line to ${them} dropped. This can happen when a phone locks or switches apps. `}${t?`The score was ${nm(0)} ${t[0]}, ${nm(1)} ${t[1]}.`:''}</p></div><button class="btn" id="re">New live match</button><div class="gap"></div><button class="btn alt" id="home">Back to start</button></div>`,l.me);
  $('re').onclick=()=>liveHome();$('home').onclick=()=>home();
}
// Host deals a match and tells the guest.
function deal1(){
  L.match++;const q=deal(ROUNDS);say({t:'start',name:L.name,rival:L.rival,q});beginLive([L.name,L.rival],q);
}
function beginLive(names,q){
  G={mode:'live',names,q,r:[[],[]],i:0,sab:[true,true],by:{},ready:[-1,-1],again:[false,false]};
  screen(`<div class="home" style="flex:1;display:flex;flex-direction:column"><div class="pane t0" style="flex:1"><h1 class="huge">${nm(0)}</h1></div><div class="pane truth" style="text-align:center"><p class="lead" id="count" role="status">Starting in 3</p></div><div class="pane t1" style="flex:1"><h1 class="huge">${nm(1)}</h1></div></div>`,L.me);
  let n=3;timer=setInterval(()=>{if(--n)$('count').textContent=`Starting in ${n}`;else turn(L.me)},1000);
}
function hear(d){
  const l=L;if(!l||!d||typeof d!=='object')return;l.heard=Date.now();const o=other();
  if(d.t==='bye')return lost(true);
  if(d.t==='start'&&l.me===1&&Number.isInteger(d.m)&&d.m>l.match&&okQuestions(d.q)){
    l.match=d.m;l.rival=cleanName(d.name,'Player 1');return beginLive([l.rival,l.name],d.q);
  }
  if(G?.mode!=='live'||d.m!==l.match)return;
  if(d.t==='lock'&&d.i===G.i&&okAnswer(d.r)&&!G.r[o][G.i]){
    G.r[o][G.i]=d.r;
    if(G.r[l.me][G.i])reveal();else G.hurry?.();
  }else if(d.t==='ready'&&d.i===G.i&&G.r[l.me][G.i]){G.ready[o]=d.i;stepLive()}
  else if(d.t==='again'&&G.r[o][ROUNDS-1]){G.again[o]=true;againLive()}
}
function lockLive(){
  const i=G.i,k=L.me;G.hurry=null;say({t:'lock',i,r:G.r[k][i]});
  if(G.r[other()][i])return reveal();
  screen(`<div class="pane full t${k}">${head(i)}<div class="mid"><h1 class="huge">Locked in</h1><p class="lead" role="status">${nm(other())} has ${HURRY} seconds.</p></div></div>`,k);
}
function nextLive(){
  G.ready[L.me]=G.i;say({t:'ready',i:G.i});$('next').disabled=true;stepLive();
}
function stepLive(){
  const [a,b]=G.ready,o=G.ready[other()]===G.i,m=G.ready[L.me]===G.i;
  if(a===G.i&&b===G.i){G.i++;return turn(L.me)}
  if($('next')&&G.i<ROUNDS-1)$('next').textContent=m?`Waiting for ${G.names[other()]}`:o?`${G.names[other()]} is ready. Next round`:'Next round';
}
function askAgain(){G.again[L.me]=true;say({t:'again'});$('again').disabled=true;againLive()}
function againLive(){
  if(G.again[0]&&G.again[1]){if(L.me===0)deal1();return}
  if($('again'))$('again').textContent=G.again[L.me]?`Waiting for ${G.names[other()]}`:G.again[other()]?`${G.names[other()]} wants a rematch`:'Rematch';
}
