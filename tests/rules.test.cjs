/* Checks firestore.rules against the Firestore emulator.
   Run: npx firebase emulators:exec --only firestore --project yonder-b82f5 "node tests/rules.test.cjs" */
const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { doc, getDoc, setDoc, deleteDoc, updateDoc, collection, getDocs, writeBatch, serverTimestamp } = require('firebase/firestore');

const CODE = 'abcde-fghij-klmno-pqrst';
const FAM = 'fam01-23456-78901';
const blob = { j: '{"x":1}', at: 1 };
let pass = 0, fail = 0;

async function check(name, p) {
  try { await p; pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + ' :: ' + (e && e.message || e)); }
}

(async () => {
  const env = await initializeTestEnvironment({
    projectId: 'yonder-b82f5',
    firestore: { rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 }
  });
  const A = env.authenticatedContext('alice').firestore();
  const B = env.authenticatedContext('bob').firestore();
  const C = env.authenticatedContext('carol').firestore();
  const N = env.unauthenticatedContext().firestore();
  const D = env.authenticatedContext('dave').firestore();   // never given a code
  await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), 'admins/owner'), { name: 'me' }); });
  const O = env.authenticatedContext('owner').firestore();
  const G1 = 'ABCD2345', G2 = 'WXYZ6789';
  const guest = (uid, code, extra) => Object.assign({ code, at: serverTimestamp(), dev: 'iPhone' }, extra || {});

  console.log('Invite-only');
  await check('the owner makes a guest code', assertSucceeds(setDoc(doc(O, 'codes/' + G1), { name: 'Mum', on: true, at: serverTimestamp() })));
  await check('the owner makes a second code', assertSucceeds(setDoc(doc(O, 'codes/' + G2), { name: 'Sam', on: true, at: serverTimestamp() })));
  await check('a code in the wrong shape is refused', assertFails(setDoc(doc(O, 'codes/abc'), { name: 'X', on: true, at: serverTimestamp() })));
  await check('a code with no name is refused', assertFails(setDoc(doc(O, 'codes/QRST2345'), { name: '', on: true, at: serverTimestamp() })));
  await check('a code with extra fields is refused', assertFails(setDoc(doc(O, 'codes/QRST2345'), { name: 'X', on: true, at: serverTimestamp(), x: 1 })));
  await check('a phone cannot make itself a code', assertFails(setDoc(doc(A, 'codes/QRST2345'), { name: 'me', on: true, at: serverTimestamp() })));
  await check('a phone cannot list the codes', assertFails(getDocs(collection(A, 'codes'))));
  await check('a phone cannot look a code up', assertFails(getDoc(doc(A, 'codes/' + G1))));
  await check('a phone without a code cannot open a trip', assertFails(getDoc(doc(A, `t/${CODE}/p/trip`))));
  await check('a phone without a code cannot save a trip', assertFails(setDoc(doc(A, `t/${CODE}/p/trip`), blob)));
  await check('a phone without a code cannot save its own data', assertFails(setDoc(doc(A, 'data/users/alice/home'), blob)));
  await check('a made-up code does not let a phone in', assertFails(setDoc(doc(A, 'guests/alice'), guest('alice', 'QRST2345'))));
  await check('a phone types a real code', assertSucceeds(setDoc(doc(A, 'guests/alice'), guest('alice', G1))));
  await check('a second phone uses the same code', assertSucceeds(setDoc(doc(B, 'guests/bob'), guest('bob', G1))));
  await check('a third phone uses another code', assertSucceeds(setDoc(doc(C, 'guests/carol'), guest('carol', G2))));
  await check('a phone cannot sign in someone else', assertFails(setDoc(doc(D, 'guests/alice'), guest('alice', G1))));
  await check('a guest entry with a made-up time is refused', assertFails(setDoc(doc(D, 'guests/dave'), guest('dave', G1, { at: new Date() }))));
  await check('a guest entry with extra fields is refused', assertFails(setDoc(doc(D, 'guests/dave'), guest('dave', G1, { name: 'Boss' }))));
  await check('a phone sees its own guest entry', assertSucceeds(getDoc(doc(A, 'guests/alice'))));
  await check('a phone cannot see another phone\'s entry', assertFails(getDoc(doc(B, 'guests/alice'))));
  await check('a phone cannot list the guests', assertFails(getDocs(collection(A, 'guests'))));
  await check('a phone cannot remove another guest', assertFails(deleteDoc(doc(A, 'guests/bob'))));
  await check('signed-out visitors cannot add themselves', assertFails(setDoc(doc(N, 'guests/x'), guest('x', G1))));

  console.log('Shared trips');
  await check('a phone writes a trip part', assertSucceeds(setDoc(doc(A, `t/${CODE}/p/trip`), blob)));
  await check('another phone with the code reads it', assertSucceeds(getDoc(doc(B, `t/${CODE}/p/trip`))));
  await check('another phone with the code edits it', assertSucceeds(setDoc(doc(B, `t/${CODE}/p/trip`), { j: '{"x":2}', at: 2 })));
  await check('a phone lists the parts of a trip it has the code for', assertSucceeds(getDocs(collection(B, `t/${CODE}/p`))));
  await check('backup part can be written', assertSucceeds(setDoc(doc(A, `t/${CODE}/b/trip`), blob)));
  await check('nobody can list all trips', assertFails(getDocs(collection(A, 't'))));
  await check('signed-out visitors cannot read a trip', assertFails(getDoc(doc(N, `t/${CODE}/p/trip`))));
  await check('extra fields are refused', assertFails(setDoc(doc(A, `t/${CODE}/p/trip`), { j: 'x', at: 1, evil: true })));
  await check('oversized parts are refused', assertFails(setDoc(doc(A, `t/${CODE}/p/trip`), { j: 'x'.repeat(950000), at: 1 })));
  await check('odd invite codes are refused', assertFails(setDoc(doc(A, 't/a b/p/trip'), blob)));
  await check('unknown trip sections are refused', assertFails(setDoc(doc(A, `t/${CODE}/zz/trip`), blob)));
  await check('a phone can delete a trip part', assertSucceeds(deleteDoc(doc(A, `t/${CODE}/b/trip`))));

  console.log('Who has joined');
  await check('a phone adds itself', assertSucceeds(setDoc(doc(A, `t/${CODE}/m/alice`), { at: 1 })));
  await check('a phone cannot add someone else', assertFails(setDoc(doc(A, `t/${CODE}/m/bob`), { at: 1 })));
  await check('people on the trip see who joined', assertSucceeds(getDocs(collection(B, `t/${CODE}/m`))));
  await check('a phone cannot remove someone else', assertFails(deleteDoc(doc(B, `t/${CODE}/m/alice`))));

  console.log('Family page');
  const fam = { j: '{"f":1}', at: 1, w: ['alice', 'bob'] };
  await check('a traveller publishes it', assertSucceeds(setDoc(doc(A, `f/${FAM}`), fam)));
  await check('anyone with the link reads it, even signed out', assertSucceeds(getDoc(doc(N, `f/${FAM}`))));
  await check('another traveller updates it', assertSucceeds(setDoc(doc(B, `f/${FAM}`), { j: '{"f":2}', at: 2, w: ['alice', 'bob'] })));
  await check('a family viewer cannot change it', assertFails(setDoc(doc(C, `f/${FAM}`), { j: '{"f":"defaced"}', at: 3, w: ['carol'] })));
  await check('a family viewer cannot delete it', assertFails(deleteDoc(doc(C, `f/${FAM}`))));
  await check('a writer must list itself', assertFails(setDoc(doc(C, 'f/other-family-1'), { j: 'x', at: 1, w: ['alice'] })));
  await check('a traveller switches it off', assertSucceeds(deleteDoc(doc(A, `f/${FAM}`))));

  console.log('Private to one phone');
  await check('a phone saves its own data', assertSucceeds(setDoc(doc(A, 'data/users/alice/home'), blob)));
  await check('it reads it back', assertSucceeds(getDoc(doc(A, 'data/users/alice/home'))));
  await check('another phone cannot read it', assertFails(getDoc(doc(B, 'data/users/alice/home'))));
  await check('another phone cannot write it', assertFails(setDoc(doc(B, 'data/users/alice/home'), blob)));

  console.log('Ideas & help');
  const msg = (uid, extra) => Object.assign({ kind: 'idea', msg: 'Add a packing list for kids', contact: '', at: serverTimestamp(), uid, dev: 'iPhone', ver: 'web' }, extra || {});
  const send = (db, uid, extra, gate = true) => { const b = writeBatch(db); const r = doc(collection(db, 'fb')); b.set(r, msg(uid, extra)); if (gate) b.set(doc(db, 'fbu/' + uid), { at: serverTimestamp() }); return b.commit().then(() => r.id); };
  let firstId = null;
  await check('a traveller sends a message', assertSucceeds(send(A, 'alice').then(id => { firstId = id; })));
  await check('a second message straight away is refused', assertFails(send(A, 'alice')));
  await check('a message without the "last sent" time is refused', assertFails(send(B, 'bob', null, false)));
  await check('a message cannot pretend to be from someone else', assertFails(send(B, 'alice')));
  await check('a phone without a code cannot send', assertFails(send(D, 'dave')));
  await check('signed-out visitors cannot send', assertFails(send(N, 'x')));
  await check('an unknown kind of message is refused', assertFails(send(B, 'bob', { kind: 'spam' })));
  await check('an empty message is refused', assertFails(send(B, 'bob', { msg: '' })));
  await check('a very long message is refused', assertFails(send(B, 'bob', { msg: 'x'.repeat(3001) })));
  await check('extra fields are refused', assertFails(send(B, 'bob', { trip: 'secret' })));
  await check('the sender cannot read messages back', assertFails(getDoc(doc(A, 'fb/' + firstId))));
  await check('other travellers cannot list messages', assertFails(getDocs(collection(B, 'fb'))));
  await check('other travellers cannot delete a message', assertFails(deleteDoc(doc(B, 'fb/' + firstId))));
  await check('nobody can make themselves an admin', assertFails(setDoc(doc(B, 'admins/bob'), { name: 'me' })));
  await check('nobody can see who the admins are', assertFails(getDoc(doc(B, 'admins/owner'))));
  await check('the owner lists messages', assertSucceeds(getDocs(collection(O, 'fb'))));
  await check('the owner marks one done', assertSucceeds(updateDoc(doc(O, 'fb/' + firstId), { done: true })));
  await check('the owner deletes one', assertSucceeds(deleteDoc(doc(O, 'fb/' + firstId))));

  console.log('Switching people off');
  await check('the owner lists the codes', assertSucceeds(getDocs(collection(O, 'codes'))));
  await check('the owner lists who has joined', assertSucceeds(getDocs(collection(O, 'guests'))));
  await check('a guest is in before being switched off', assertSucceeds(getDoc(doc(C, 'data/users/carol/home'))));
  await check('the owner switches a code off', assertSucceeds(updateDoc(doc(O, 'codes/' + G2), { on: false })));
  await check('that person can no longer open trips', assertFails(getDoc(doc(C, `t/${CODE}/p/trip`))));
  await check('that person can no longer use their own data', assertFails(getDoc(doc(C, 'data/users/carol/home'))));
  await check('a switched-off code cannot be typed again', assertFails(setDoc(doc(C, 'guests/carol'), guest('carol', G2))));
  await check('a new phone cannot use a switched-off code', assertFails(setDoc(doc(D, 'guests/dave'), guest('dave', G2))));
  await check('other people are not affected', assertSucceeds(getDoc(doc(A, `t/${CODE}/p/trip`))));
  await check('a switched-off person can be given a new code', assertSucceeds(setDoc(doc(C, 'guests/carol'), guest('carol', G1))));
  await check('the new code lets them back in', assertSucceeds(getDoc(doc(C, 'data/users/carol/home'))));
  await check('the owner switches a code back on', assertSucceeds(updateDoc(doc(O, 'codes/' + G2), { on: true })));
  await check('the owner removes one phone', assertSucceeds(deleteDoc(doc(O, 'guests/bob'))));
  await check('that phone is locked out', assertFails(getDoc(doc(B, `t/${CODE}/p/trip`))));
  await check('the owner deletes a code', assertSucceeds(deleteDoc(doc(O, 'codes/' + G1))));
  await check('phones that used a deleted code are locked out', assertFails(getDoc(doc(A, `t/${CODE}/p/trip`))));
  await check('family pages still open without a code', assertSucceeds(getDoc(doc(D, `f/${FAM}`))));

  console.log('Everything else');
  await check('other collections are closed', assertFails(setDoc(doc(A, 'x/y'), { a: 1 })));
  await check('other collections cannot be read', assertFails(getDoc(doc(A, 'x/y'))));

  await env.cleanup();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
