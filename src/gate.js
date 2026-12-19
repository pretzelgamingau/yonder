/* ================= Invite-only welcome (web build) =================
   While Yonder is invite-only, a phone without a guest code sees only this page: Yonder's
   drawn scene, one line saying it is invite-only, and a box for the code. The owner makes
   codes on inbox.html. The real lock is in the database rules and the AI relay; this page
   is what a phone sees until it is let in (web.js decides that, as window.YONDER_GATE).
   A link ending in #guest-ABCD2345 fills the code in and tries it straight away. */
const GATE_CSS='#gate{position:fixed;inset:0;z-index:1000}'
 +'#gate form{display:flex;flex-direction:column;gap:10px;max-width:420px}'
 +'#gate label{font-weight:600;font-size:.95rem}'
 +'#gate .row{display:flex;gap:10px;flex-wrap:wrap}'
 +'#gate input{flex:1 1 200px;min-width:0;min-height:52px;padding:10px 16px;border-radius:14px;border:1.5px solid var(--line);background:color-mix(in srgb,var(--card) 92%,transparent);'
 +'font-family:var(--display);font-weight:700;font-size:1.3rem;letter-spacing:.14em;text-transform:uppercase;color:var(--ink)}'
 +'#gate input::placeholder{color:var(--muted);opacity:.55;letter-spacing:.14em}'
 +'#gate input:focus{border-color:var(--b);outline:2px solid transparent;box-shadow:0 0 0 3px var(--b-soft)}'
 +'#gate .btn.pri{flex:0 0 auto}'
 +'#gate .gmsg{margin:0;font-size:.92rem;min-height:1.4em}'
 +'#gate .gmsg.err{color:var(--a);font-weight:600;background:color-mix(in srgb,var(--card) 90%,transparent);padding:6px 10px;border-radius:10px;justify-self:start}';
function vGate(){const up=t=>'<span class="up" style="--t:'+t+'s;display:block">';
  return heroWrap('Yonder','',up(.35)+'<span class="kick">Invite-only, for now</span></span>'
   +hLines(['Yonder is opening','to a few people first.'])
   +up(.9)+'<p class="lede">If someone sent you a guest code, type it here. You only need to do this once on each phone.</p></span>'
   +up(1.05)+'<form id="gate-form" novalidate><label for="gate-code">Guest code</label><div class="row">'
   +'<input id="gate-code" name="code" placeholder="ABCD-2345" maxlength="12" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="go" aria-describedby="gate-note">'
   +'<button class="btn pri" type="submit" id="gate-go">Come in</button></div>'
   +'<p class="gmsg" id="gate-note" role="status"></p></form></span>')}
const GATE_MSG={bad:"That code didn\u2019t work. Check it with the person who sent it, then try again.",
  empty:'Type the code you were sent.',
  offline:"You\u2019re offline. Connect to the internet, then try again.",
  timeout:'Yonder could not check the code just now. Try again in a moment.',
  error:'Yonder could not check the code just now. Try again in a moment.'};
function gateNote(t,err){const n=document.getElementById('gate-note');if(!n)return;n.textContent=t||'';n.classList.toggle('err',!!err);n.setAttribute('role',err?'alert':'status')}
function gateTry(code){const G=window.YONDER_GATE,inp=document.getElementById('gate-code'),go=document.getElementById('gate-go');
  if(!G||!inp||go.disabled)return;
  const c=G.norm(code!=null?code:inp.value);
  if(!c){gateNote(GATE_MSG.empty,true);inp.focus();return}
  go.disabled=true;go.textContent='Checking\u2026';gateNote('');
  G.redeem(c).then(()=>{gateNote('Welcome. Opening Yonder\u2026');
    if(/^#guest-/i.test(location.hash||''))try{history.replaceState(null,'',location.pathname+location.search)}catch(e){}
    location.reload()},
   e=>{go.disabled=false;go.textContent='Come in';gateNote(GATE_MSG[e&&e.code]||GATE_MSG.error,true);inp.focus();inp.select()})}
function gateSync(){const G=window.YONDER_GATE;if(!G)return;let el=document.getElementById('gate');
  if(G.ok()){if(el){el.remove();app.inert=false;layer.inert=false}
    if(/^#guest-/i.test(location.hash||''))try{history.replaceState(null,'',location.pathname+location.search)}catch(e){}
    return}
  if(!el){if(!document.getElementById('gate-css')){const st=document.createElement('style');st.id='gate-css';st.textContent=GATE_CSS;document.head.appendChild(st)}
    el=document.createElement('div');el.id='gate';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','Welcome to Yonder');
    el.innerHTML=vGate();document.body.appendChild(el);app.inert=true;layer.inert=true;
    const f=el.querySelector('#gate-form'),inp=el.querySelector('#gate-code');
    f.addEventListener('submit',e=>{e.preventDefault();e.stopPropagation();gateTry()});
    el.addEventListener('click',e=>e.stopPropagation());
    inp.addEventListener('input',()=>{const n=document.getElementById('gate-note');if(n&&n.classList.contains('err'))gateNote('')});
    const m=/^#guest-([A-Za-z0-9-]{8,12})$/.exec(location.hash||'');
    if(m){inp.value=G.norm(m[1]).replace(/^(.{4})(.+)$/,'$1-$2');setTimeout(()=>gateTry(),300)}}
  if(G.offline()&&!document.getElementById('gate-go').disabled&&!document.getElementById('gate-note').textContent)
    gateNote('Yonder could not connect. Check your internet connection, then type your code.',true)}
if(window.YONDER_GATE){window.addEventListener('yonder-gate',gateSync);window.addEventListener('hashchange',gateSync);gateSync()}
