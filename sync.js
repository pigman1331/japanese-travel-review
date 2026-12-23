// Google 登入，並把進度存到 Firestore 的 progress/{使用者 id}。
import { initializeApp } from './vendor/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged, connectAuthEmulator, signInWithCredential } from './vendor/firebase-auth.js';
import { getFirestore, doc, runTransaction, connectFirestoreEmulator } from './vendor/firebase-firestore-lite.js';

export async function start(config, app) {
  const fb = initializeApp(config.app), auth = getAuth(fb), db = getFirestore(fb);
  auth.languageCode = 'zh-TW';
  const local = location.hostname === 'localhost' && config.emulator;
  if (local) {
    connectAuthEmulator(auth, 'http://localhost:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, 'localhost', 8080);
    window.testLogin = (sub, email) => signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub, email, email_verified: true })));
  }
  let running = null, again = false;

  // 先讀雲端、合併、再寫回，兩台裝置同時改也不會互相蓋掉。
  const once = async () => {
    const user = auth.currentUser;
    if (!user) return;
    try {
      const ref = doc(db, 'progress', user.uid);
      await runTransaction(db, async t => {
        const snap = await t.get(ref), old = snap.exists() ? snap.data().s : null;
        if (old) app.take(old, user.uid);
        if (auth.currentUser?.uid !== user.uid) return;
        const now = app.read();
        if (now !== old) t.set(ref, { s: now });
      });
      if (auth.currentUser?.uid === user.uid) app.status('進度已同步');
    } catch (e) {
      if (e.code === 'permission-denied') { app.status('這個帳號不能存進度'); await signOut(auth); denied = true; }
      else app.status('暫時連不上，進度先存在這台裝置');
    }
  };
  let denied = false;
  const sync = () => {
    if (running) { again = true; return running; }
    return running = (async () => { do { again = false; await once(); } while (again); })().finally(() => { running = null; });
  };

  onAuthStateChanged(auth, user => {
    if (user) { denied = false; app.enter(user.uid); app.button('登出', true); app.status('同步中'); sync(); }
    else { app.leave(); app.button('用 Google 登入', true); if (!denied) app.status('登入後可跨裝置同步'); }
  });
  addEventListener('visibilitychange', () => { if (auth.currentUser) sync(); });
  addEventListener('online', () => { if (auth.currentUser) sync(); });

  return {
    sync,
    async toggle() {
      try {
        if (auth.currentUser) { await sync(); await signOut(auth); }
        else await signInWithPopup(auth, new GoogleAuthProvider());
      } catch (e) {
        if (e.code === 'auth/popup-blocked') app.status('瀏覽器擋住了登入視窗，請允許彈出視窗');
        else if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') app.status('登入沒有成功，請再試一次');
      }
    }
  };
}
