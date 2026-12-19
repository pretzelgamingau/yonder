/* Checks firestore.rules against the Firestore emulator.
   Run: npx firebase emulators:exec --only firestore --project yonder-b82f5 "node tests/rules.test.cjs" */
const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { doc, getDoc, setDoc, deleteDoc, collection, getDocs } = require('firebase/firestore');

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

  console.log('Everything else');
  await check('other collections are closed', assertFails(setDoc(doc(A, 'x/y'), { a: 1 })));
  await check('other collections cannot be read', assertFails(getDoc(doc(A, 'x/y'))));

  await env.cleanup();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
