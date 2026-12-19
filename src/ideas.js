/* ================= Ideas & help (web build) =================
   A message for the person who makes Yonder: an idea, a problem or a question.
   It goes to a private inbox (inbox.html). No trip details are sent, only what the
   person types, an optional way to reply, and the kind of device. */
I.bulb='<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z"/>';
SUBS.push(['devmsg','Ideas & help','Suggest a feature, report a problem','bulb']);
FORMS.push('devmsg');
const DM_KINDS=[['idea','Idea','What would make Yonder better for your trip?'],['problem','Something\'s wrong','What happened, and what did you expect to happen?'],['question','Question','What would you like to know?']];
SH.devmsg=s=>{
  if(s.sent)return '<div class="card a"><div class="eyebrow a">Sent</div><p style="margin:6px 0 0">Thank you. Your message is in the inbox of the person who makes Yonder, and only they can read it.'+(s.contact?' If they need to reply, they will use the contact you gave.':'')+'</p></div><div class="stack" style="gap:8px"><button class="btn pri" data-a="close">Done</button><button class="btn" data-a="dmagain">Send another message</button></div>';
  const k=DM_KINDS.find(x=>x[0]===s.kind)||DM_KINDS[0];
  return '<p style="margin:0">Suggest a feature, tell us what isn\'t working, or ask a question. Your message goes straight to the person who makes Yonder, and only they can read it.</p>'
   +'<div class="seg" role="group" aria-label="What is it about?">'+DM_KINDS.map(x=>'<button data-a="dmkind" data-v="'+x[0]+'" aria-pressed="'+(x[0]===k[0])+'">'+esc(x[1])+'</button>').join('')+'</div>'
   +'<label class="f">Your message<textarea id="dm-msg" class="autosize" rows="5" maxlength="3000" placeholder="'+esc(k[2])+'">'+esc(s.msg||'')+'</textarea></label>'
   +'<label class="f">Email or phone, if you would like a reply (optional)<input type="text" id="dm-contact" maxlength="200" autocomplete="email" inputmode="email" value="'+esc(s.contact||'')+'"></label>'
   +'<p class="small muted" style="margin:0">Your trip is not sent. Only what you type here and the kind of device you are using, so problems can be looked into.</p>'
   +(s.err?'<div class="note a" role="alert">'+esc(s.err)+'</div>':'')
   +'<button class="btn pri" data-a="dmsend"'+(s.busy?' disabled':'')+'>'+(s.busy?'Sending…':'Send message')+'</button>'};
function dmKeep(){const s=K.sheet;if(!s||s.type!=='devmsg')return;if(document.getElementById('dm-msg'))s.msg=document.getElementById('dm-msg').value;if(document.getElementById('dm-contact'))s.contact=document.getElementById('dm-contact').value}
A.devmsg=()=>openSheet({type:'devmsg',title:'Ideas & help',kind:'idea'});
A.dmkind=v=>{dmKeep();K.sheet.kind=v;K.sheet.err='';renderLayer()};
A.dmagain=()=>{K.sheet={type:'devmsg',title:'Ideas & help',kind:'idea'};K.dirty=false;renderLayer()};
A.dmsend=async()=>{dmKeep();const s=K.sheet;if(!s||s.busy)return;const msg=String(s.msg||'').trim(),contact=String(s.contact||'').trim();
  if(!msg){s.err='Write your message first.';renderLayer();const t=document.getElementById('dm-msg');t&&t.focus();return}
  if(!window.YONDER_FB){s.err='Messages can only be sent from the Yonder website.';renderLayer();return}
  s.busy=true;s.err='';renderLayer();
  try{await window.YONDER_FB.send({kind:s.kind||'idea',msg,contact});if(K.sheet!==s)return;s.busy=false;s.sent=true;s.contact=contact;K.dirty=false;renderLayer();toast('Message sent')}
  catch(e){if(K.sheet!==s)return;s.busy=false;const c=e&&e.code;
    s.err=c==='offline'?'You are offline. Your message is still here, so send it when you are back online.'
      :c==='permission-denied'?'You sent a message a moment ago. Wait half a minute, then send this one.'
      :'The message could not be sent. Check your connection and try again. Your message is still here.';
    renderLayer()}};
/* on the trips screen too, under Text size and display */
{const _vp=vPicker;vPicker=function(){return _vp().replace('Text size and display</button>','Text size and display</button><button class="btn ghost full" data-a="devmsg">'+ic('bulb')+'Ideas &amp; help</button>')}}
if(H.cur&&!K.ob&&G.ui&&G.ui.tab==='more')render();
