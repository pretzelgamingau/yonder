#!/usr/bin/env python3
"""Build the web version of Yonder.

src/app.html  the app, exactly as it runs on claude.ai
src/web.js    supplies window.claude.use() with Firebase behind it
-> index.html the page GitHub Pages serves

Each change below must match the app exactly the stated number of times,
so a change to the app that breaks one stops the build instead of slipping through.
"""
import datetime
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
app = (ROOT / 'src' / 'app.html').read_text(encoding='utf-8')
web = (ROOT / 'src' / 'web.js').read_text(encoding='utf-8')

CHANGES = [
    # Saving: send every part of the trip at once. The app saves one part at a time, which is
    # fine on claude.ai but means 70+ round trips in a row to Firebase on a first save.
    ("async writeBak(data){const col=this.db.collection('t').doc(this.code).collection('b');for(const k of SHARED){const ref=col.doc(k);const sn=await tmo(ref.get(),8000);if(!sn.exists)await tmo(ref.set({j:JSON.stringify(data[k]),at:Date.now()}),10000)}}",
     "async writeBak(data){const col=this.db.collection('t').doc(this.code).collection('b');await Promise.all(SHARED.map(async k=>{const ref=col.doc(k);const sn=await tmo(ref.get(),8000);if(!sn.exists)await tmo(ref.set({j:JSON.stringify(data[k]),at:Date.now()}),10000)}))}", 1),
    ("try{for(const k of Object.keys(this.dirty)){if(this.code!==code)break;const ref=col.doc(k);",
     "try{const rs=await Promise.allSettled(Object.keys(this.dirty).map(async k=>{if(this.code!==code)return;const ref=col.doc(k);", 1),
    ("this.last[k]=lj;if(JSON.stringify(G[k])===lj)delete this.dirty[k];this.hadData=true}}\n   catch(e){failed=e||{}}",
     "this.last[k]=lj;if(JSON.stringify(G[k])===lj)delete this.dirty[k];this.hadData=true}));const bad=rs.find(r=>r.status==='rejected');if(bad)throw bad.reason}\n   catch(e){failed=e||{}}\n   if(this.bak&&!failed){try{await this.writeBak(this.bak);this.bak=null}catch(e){}}", 1),
    # The safety copy of what was on this phone is written after the trip itself, so friends can join sooner.
    ("   if(this.bak){try{await this.writeBak(this.bak);this.bak=null}catch(e){}}\n   if(Object.keys(this.dirty).length)this.set('saving');",
     "   if(Object.keys(this.dirty).length)this.set('saving');", 1),

    # Links the app makes (family pages, trip copies) point at this site.
    ("const APP_URL='https://claude.ai/artifact/1k6roeStoRCpvLXBTmUffJ';",
     "const APP_URL=window.YONDER_WEB?location.origin+location.pathname:'https://claude.ai/artifact/1k6roeStoRCpvLXBTmUffJ';", 1),

    # The family page records which phones may change it (see firestore.rules).
    ("const k=JSON.stringify(Object.assign({},d,{at:0}));if(!force&&k===this.famLast)return;this.famLast=k;"
     "this.db.collection('f').doc(fam).set({j:JSON.stringify(d),at:Date.now()})",
     "const w=[...new Set([this.uid].concat(this.members||[]))].filter(x=>typeof x==='string'&&x).slice(0,40);"
     "const k=JSON.stringify(Object.assign({},d,{at:0}))+w.join();if(!force&&k===this.famLast)return;this.famLast=k;"
     "this.db.collection('f').doc(fam).set({j:JSON.stringify(d),at:Date.now(),w})", 1),

    # Wording: on this site nobody needs a Claude account.
    ("Private to you and kept in your Claude account, so it is there on a new phone: ",
     "Private to you and saved for this phone: ", 1),
    ("No Claude account? Ask for a copy of the trip instead, then open it here.",
     "Were you sent a copy of a trip instead of a code? Open it here.", 1),
    ("Claude answering inside Yonder needs a Claude account. Without one, any AI assistant can answer instead, "
     "such as ChatGPT, Gemini, Copilot, Meta AI or Claude. It takes about a minute.",
     "The AI built into Yonder cannot answer right now. Any AI assistant can answer instead, "
     "such as ChatGPT, Gemini, Copilot, Meta AI or Claude. It takes about a minute.", 1),
    ('<div class="card"><div class="eyebrow">Without a Claude account</div>',
     '<div class="card"><div class="eyebrow">Trip copies</div>', 1),
    ("Send the whole trip to someone who has no Claude account. They open it on their own phone with no sign-in.",
     "Send the whole trip as a copy, for someone who only needs to look. They open it on their own phone.", 1),
    ('<button class="btn sm ghost" data-a="noacct">What works without an account</button>', '', 1),
    ("An invite code connects to the live shared trip, which is kept on Claude. That needs a Claude account, signed in.",
     "An invite code connects to the live shared trip, which needs an internet connection. Try again when you are online.", 1),
    ('<div class="eyebrow">No account? Ask for a copy</div>', '<div class="eyebrow">Offline? Ask for a copy</div>', 1),
    ("I do not have a Claude account, so the invite code does not work for me.",
     "The invite code is not working for me.", 1),
    ("'Invite codes need a Claude account'", "'Invite codes need a connection'", 2),

    # Inviting people: no claude.ai sharing step on this site.
    ("<li><b>Give them edit access.</b> Open this app on claude.ai, use its <b>Share</b> option and invite each person "
     "by email with permission to edit. Ticking things off counts as editing, so everyone who ticks needs this.</li>", '', 1),
    ("<li><b>They open the link</b> and sign in to Claude (a free account works). If the trip does not open by itself,",
     "<li><b>They open the link.</b> If the trip does not open by itself,", 1),
    (r"\n\nSign in to Claude if it asks (a free account works). If the trip does not open by itself,",
     r"\n\nIf the trip does not open by itself,", 1),
    ("Family signed in to Claude see your changes straight away. Others see the plan as it was when you copied the link.",
     "Family see your changes straight away while they are online.", 1),
    ("Then it opens with one tap, like an app. Use the browser you are signed in to Claude with.",
     "Then it opens with one tap, like an app, and works with no signal.", 1),
    ("'Joining a trip needs the app open on claude.ai while signed in'",
     "'Joining a trip needs an internet connection'", 1),

    # An invite link opened in a tab where Yonder is already open joins too.
    ("window.addEventListener('hashchange',()=>{if(famParse())famBoot();else cpBoot()});",
     "window.addEventListener('hashchange',()=>{const jm=/^#join-([a-z0-9-]{20,40})$/i.exec(location.hash||'');"
     "if(jm){try{history.replaceState(null,'',location.pathname+location.search)}catch(e){}joinTrip(jm[1]);return}"
     "if(famParse())famBoot();else cpBoot()});", 1),

    # Once an invite link has done its job, clear it so the join box does not show a trip already joined.
    ("if(K.joinPrefill&&S.db&&!H.trips.some(t=>t.code===K.joinPrefill)){const c=K.joinPrefill;K.joinPrefill='';joinTrip(c)}",
     "if(K.joinPrefill){const c=K.joinPrefill,have=H.trips.some(t=>t.code===c);"
     "if(S.db&&!have){K.joinPrefill='';joinTrip(c)}else if(have){K.joinPrefill='';render()}"
     "if(S.db||have){try{history.replaceState(null,'',location.pathname+location.search)}catch(e){}}}", 1),

    # Messages shown only if AI is unavailable (the copy-and-paste route normally takes over).
    ("which works when the page is open on claude.ai and you are signed in.",
     "which could not be reached just now. Try again in a moment.", 5),
    ("Trip ideas need Claude, which works when this page is open on claude.ai and you are signed in.",
     "Trip ideas need AI, which could not be reached just now. Try again in a moment.", 1),
    ("Planning with Claude needs this page open on claude.ai while signed in.",
     "AI help could not be reached just now. Try again in a moment.", 1),
    ("Suggestions need this page open on claude.ai while signed in.",
     "Suggestions could not be reached just now. Try again in a moment.", 1),
]

out = app
bad = []
for old, new, n in CHANGES:
    got = out.count(old)
    if got != n:
        bad.append(f'expected {n}, found {got}: {old[:80]}')
        continue
    out = out.replace(old, new)
if bad:
    sys.exit('Build stopped. The app changed where the web build edits it:\n  ' + '\n  '.join(bad))

if out.count('<script>') != 1 or out.count('</script>') != 1:
    sys.exit('Build stopped: expected exactly one <script> in the app.')

# Web-only additions run at the end of the app's own script, where they can reach its parts.
extra = ''.join('\n' + (ROOT / 'src' / f).read_text(encoding='utf-8') for f in ('ideas.js', 'gate.js'))
out = out.replace('</script>', extra + '</script>')

VER = datetime.date.today().isoformat()
web = web.replace("window.YONDER_WEB = true;", "window.YONDER_WEB = true;\n  window.YONDER_VER = 'web " + VER + "';", 1)

HEAD = '''<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Yonder</title>
<meta name="description" content="A trip companion for a small group of friends and family.">
<meta name="theme-color" content="#ecf0ec" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#111613" media="(prefers-color-scheme: dark)">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icons/icon-192.png" sizes="192x192">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Yonder">
<style>:root{color-scheme:light;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}html{scroll-padding-top:env(safe-area-inset-top,0px)}body{margin:0;padding:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif;background:#fff;color:#000}img{max-width:100%}[hidden]:not([hidden=until-found i]){display:none!important}</style>
<script>
''' + web + '''</script>
</head><body>
'''

page = HEAD + out + '\n</body></html>\n'

# Stop if either script would not run (for example, an apostrophe inside a quoted string).
import re, shutil, subprocess, tempfile
if shutil.which('node'):
    for k, js in enumerate(re.findall(r'<script>(.*?)</script>', page, re.S)):
        with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False, encoding='utf-8') as t:
            t.write(js)
        r = subprocess.run(['node', '--check', t.name], capture_output=True, text=True)
        if r.returncode:
            sys.exit(f'Build stopped: script {k + 1} has an error.\n' + r.stderr[-1500:])
(ROOT / 'index.html').write_text(page, encoding='utf-8')
print(f'index.html written, {len(page.encode()):,} bytes')
