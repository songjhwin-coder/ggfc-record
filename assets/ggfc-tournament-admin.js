'use strict';

const GGFCTournamentAdmin = (() => {
  const appName = 'ggfc-champions-admin';
  const provider = claims => claims.firebase?.sign_in_provider === 'password';

  function create({ config, firebase, paths, leagueStatus, preview, review }) {
    let auth, database, initPromise, session, connected = false, dialog;
    let busy = false, message = '', generation = 0;
    let loginForm, actions, password, status, file, upload;
    const configured = () => !!config()?.championsAdminUid;
    const verified = () => session?.verified === true && session.user === auth?.currentUser;
    const storageEnabled = () => config()?.tournamentStorageEnabled === true;

    function updateEvent(values) {
      const keys = Object.keys(values);
      const prefix = paths.path + '/';
      const id = keys.find(key => key.startsWith(prefix))?.slice(prefix.length);
      if (!verified() || !storageEnabled() || preview() ||
          !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(id || '') ||
          keys.length !== 2 || !Object.hasOwn(values, paths.publicPath + '/' + id)) {
        throw new Error('챔스 대회 저장 권한을 확인해 주세요.');
      }
      return database.ref().update(values);
    }

    function render() {
      if (!dialog) return;
      const signedIn = !!(session && session.user === auth?.currentUser);
      loginForm.hidden = signedIn;
      actions.hidden = !signedIn;
      for (const control of dialog.querySelectorAll('button')) control.disabled = busy;
      for (const control of loginForm.elements) control.disabled = busy;
      for (const control of actions.querySelectorAll('[data-verify]')) control.hidden = verified();
      upload.hidden = !verified();
      status.textContent = message || (signedIn
        ? verified()
          ? (storageEnabled() ? '이메일 인증 완료' : '이메일 인증 완료 · 운영 저장 승인 전')
          : '메일의 인증 링크를 누른 뒤 인증 상태를 확인해 주세요.'
        : '등록된 챔스 관리자 계정으로 로그인하세요.');
    }

    function connectDatabase() {
      if (database || !verified() || !storageEnabled() || preview()) return;
      database = auth.app.database();
      database.ref('.info/connected').on('value', snapshot => {
        connected = snapshot.val() === true;
      });
    }

    async function identify(force = false) {
      const revision = ++generation;
      const user = auth.currentUser;
      if (!user || user.uid !== config().championsAdminUid) {
        session = null;
        render();
        return false;
      }
      const { claims } = await user.getIdTokenResult(force);
      if (revision !== generation || user !== auth.currentUser) return verified();
      session = provider(claims) ? { user, verified: claims.email_verified === true } : null;
      connectDatabase();
      render();
      return verified();
    }

    async function initialize() {
      if (initPromise) return initPromise;
      initPromise = (async () => {
        const sdk = firebase();
        if (!sdk?.initializeApp || !sdk?.auth || !sdk?.database) {
          throw new Error('Firebase 연결 후 다시 시도해 주세요.');
        }
        const app = sdk.apps.find(item => item.name === appName) || sdk.initializeApp(config(), appName);
        auth = app.auth();
        await auth.setPersistence(sdk.auth.Auth.Persistence.SESSION);
        auth.onIdTokenChanged(() => {
          if (!busy) identify().catch(() => {
            session = null;
            message = '로그인 상태를 확인할 수 없습니다. 다시 로그인해 주세요.';
            render();
          });
        });
      })().catch(error => {
        initPromise = null;
        throw error;
      });
      return initPromise;
    }

    async function run(action, fallback) {
      if (busy || !configured() || preview()) return;
      busy = true;
      message = '';
      render();
      try {
        await initialize();
        await action();
      } catch (error) {
        message = error.code === 'auth/too-many-requests' ? '잠시 후 다시 시도해 주세요.' : fallback;
      } finally {
        busy = false;
        render();
      }
    }

    function createDialog() {
      dialog = document.createElement('dialog');
      dialog.className = 'cl-dialog cl-admin-dialog';
      dialog.setAttribute('aria-labelledby', 'cl-admin-title');
      dialog.innerHTML = `
        <header><h2 id="cl-admin-title">챔스 관리자</h2>
          <form method="dialog"><button type="submit">닫기</button></form>
        </header>
        <form class="cl-admin-login">
          <label>이메일<input type="email" name="email" autocomplete="username" required></label>
          <label>비밀번호<input type="password" name="password" autocomplete="current-password" required></label>
          <button type="submit">로그인</button>
        </form>
        <div class="cl-admin-actions" hidden>
          <button type="button" data-verify="send">인증 메일 보내기</button>
          <button type="button" data-verify="check">인증 상태 확인</button>
          <button type="button" data-upload hidden>챔스 Excel 검토</button>
          <button type="button" data-logout>로그아웃</button>
        </div>
        <input type="file" accept=".xlsx" hidden>
        <p role="status" aria-live="polite"></p>`;
      document.body.append(dialog);
      loginForm = dialog.querySelector('.cl-admin-login');
      actions = dialog.querySelector('.cl-admin-actions');
      password = loginForm.elements.namedItem('password');
      file = dialog.querySelector('input[type=file]');
      upload = dialog.querySelector('[data-upload]');
      status = dialog.querySelector('[role=status]');
      dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
      dialog.addEventListener('close', () => { password.value = ''; });
      loginForm.addEventListener('submit', event => {
        event.preventDefault();
        const email = loginForm.elements.namedItem('email').value.trim();
        const secret = password.value;
        password.value = '';
        run(async () => {
          const credential = await auth.signInWithEmailAndPassword(email, secret);
          await identify();
          if (credential.user !== session?.user) {
            await auth.signOut();
            session = null;
            message = '챔스 관리자 계정을 확인해 주세요.';
          }
        }, '로그인에 실패했습니다. 이메일과 비밀번호를 확인해 주세요.');
      });
      dialog.querySelector('[data-verify=send]').addEventListener('click', () => run(async () => {
        await identify(true);
        if (!session || verified() || session.user !== auth.currentUser) return;
        await session.user.sendEmailVerification();
        message = '인증 메일을 보냈습니다. 링크를 누른 뒤 인증 상태를 확인해 주세요.';
      }, '인증 메일을 보내지 못했습니다. 잠시 후 다시 시도해 주세요.'));
      dialog.querySelector('[data-verify=check]').addEventListener('click', () => run(async () => {
        await auth.currentUser?.reload();
        await identify(true);
      }, '인증 상태를 확인할 수 없습니다. 다시 시도해 주세요.'));
      dialog.querySelector('[data-logout]').addEventListener('click', () => run(async () => {
        await auth.signOut();
        session = null;
        message = '챔스 관리자에서 로그아웃했습니다.';
      }, '로그아웃에 실패했습니다. 다시 시도해 주세요.'));
      upload.addEventListener('click', () => { if (verified() && !preview()) file.click(); });
      file.addEventListener('change', async () => {
        const selected = file.files[0];
        file.value = '';
        if (!selected || busy || !verified() || preview()) return;
        busy = true;
        dialog.close();
        try {
          await review(selected);
        } catch (error) {
          if (!preview()) {
            message = error.message || '챔스 Excel을 읽지 못했습니다.';
            dialog.showModal();
          }
        } finally {
          busy = false;
          render();
        }
      });
    }

    function open() {
      if (!configured() || preview()) return;
      if (!dialog) createDialog();
      if (dialog.open) return;
      message = '';
      render();
      dialog.showModal();
      run(() => identify(), 'Firebase 인증을 불러오지 못했습니다. 연결을 확인해 주세요.');
    }

    function connection() {
      const enabled = storageEnabled();
      const league = leagueStatus();
      const permitted = enabled && verified() && !preview() && !!database;
      return {
        enabled,
        online: permitted && connected && league.ready && navigator.onLine !== false,
        canWrite: permitted,
        ref: permitted ? database.ref(paths.path) : null,
        publicRef: permitted ? database.ref(paths.publicPath) : null,
        update: permitted ? updateEvent : null,
        uid: permitted ? session.user.uid : null,
        leagueRevision: league.revision,
        timestamp: firebase()?.database?.ServerValue?.TIMESTAMP
      };
    }

    return { configured, open, connection, get authorized() { return verified() && !preview(); } };
  }

  return Object.freeze({ create });
})();
if (typeof module === 'object' && module.exports) module.exports = GGFCTournamentAdmin;
