/* Rumo à Farda — conta obrigatória e sincronização privada
   Versão 3.7: o app só libera o conteúdo após login (conta Firebase).
   Quem já entrou continua logado: a sessão fica salva neste aparelho.
   Requer firebase-config.js preenchido com os dados do app web do
   projeto Firebase (Authentication + Firestore). Sem a configuração,
   o painel de login avisa que a autenticação ainda não foi configurada.
   Sincronização: um documento por usuário na coleção "rf_users"
   (doc = uid), com o mesmo payload local de antes (chaves rumoFarda,
   rf_bancas_v1 e rf_v3_*). O perfil (nome, carreira, estado)
   fica no mesmo documento, no campo "profile". A foto fica salva
   só neste aparelho (localStorage, chave rf_avatar_local) e não
   vai para a nuvem nem para o documento do perfil.
   Versão 3.8: "Meu perfil" no painel da conta — nome, foto (só
   neste aparelho, sem nuvem), carreira e estado, troca de e-mail
   (com confirmação no novo endereço) e troca de senha. Trocas de
   e-mail e senha exigem confirmar a identidade (senha atual, ou
   login com Google de novo para quem entrou com Google). */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth, onAuthStateChanged, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, signInWithPopup, GoogleAuthProvider,
  sendEmailVerification, sendPasswordResetEmail, signOut, updateProfile,
  verifyBeforeUpdateEmail, updatePassword, reauthenticateWithCredential,
  reauthenticateWithPopup, EmailAuthProvider
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getFirestore, doc, getDoc, setDoc, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const cfg = window.RF_FIREBASE_CONFIG || {};
const isPlaceholder = v => !v || typeof v !== 'string' || v.startsWith('COLE_AQUI');
const ready = ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId']
  .every(k => !isPlaceholder(cfg[k]));
const APP_URL = 'https://ortsac21-ship.github.io/Rumo-a-Farda/';
const KEYS = () => Object.keys(localStorage).filter(k => k === 'rumoFarda' || k === 'rf_bancas_v1' || k.startsWith('rf_v3_'));
let auth = null, db = null, user = null, busy = false;
const el = (tag, attrs = {}, txt = '') => { const n = document.createElement(tag); Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v)); if (txt) n.textContent = txt; return n };
function addStyles() {
  const st = el('style'); st.textContent = `
 #rfAccountBtn{position:fixed;right:14px;bottom:16px;z-index:9998;background:#c6a45b;color:#10151b;border:1px solid #f0d58b;border-radius:999px;padding:12px 16px;font-weight:800;box-shadow:0 8px 28px #0008}
 #rfAccountPanel{position:fixed;inset:0;z-index:9999;background:#02060bd9;display:none;align-items:center;justify-content:center;padding:16px}
 #rfAccountPanel .rf-card{width:min(100%,440px);max-height:90vh;overflow:auto;background:#101820;color:#f4f1e9;border:1px solid #9d8248;border-radius:18px;padding:20px;box-shadow:0 20px 70px #000b;font:inherit}
 #rfAccountPanel h2{margin:0 0 8px;color:#e4c477}#rfAccountPanel p{color:#bdc5ca;font-size:14px;line-height:1.5}
 #rfAccountPanel input{display:block;width:100%;box-sizing:border-box;margin:8px 0;padding:12px;border-radius:9px;border:1px solid #53616c;background:#080e14;color:white;font:inherit}
 #rfAccountPanel button{border:0;border-radius:9px;padding:11px 13px;margin:5px 4px 5px 0;background:#c6a45b;color:#10151b;font-weight:800}
 #rfAccountPanel button.rf-secondary{background:#263541;color:#f4f1e9;border:1px solid #64727b}
 #rfAccountPanel .rf-status{font-size:13px;min-height:22px;color:#e4c477;overflow-wrap:anywhere}
 #rfAccountPanel .rf-hidden{display:none!important}
 `; document.head.append(st);
}
function status(msg) { const n = document.querySelector('#rfSyncStatus'); if (n) n.textContent = msg; }
function localPayload() { const p = {}; KEYS().forEach(k => { try { p[k] = JSON.parse(localStorage.getItem(k)); } catch { p[k] = localStorage.getItem(k); } }); return p; }
function applyPayload(p) { if (!p || typeof p !== 'object') return; Object.entries(p).forEach(([k, v]) => { if (k === 'rumoFarda' || k === 'rf_bancas_v1' || k.startsWith('rf_v3_')) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); }); location.reload(); }
async function readCloud() {
  const snap = await getDoc(doc(db, 'rf_users', user.uid));
  return snap.exists() ? snap.data() : null;
}
async function writeCloud(payload) {
  await setDoc(doc(db, 'rf_users', user.uid), { payload, updated_at: serverTimestamp() }, { merge: true });
}
async function syncNow(direction) {
  if (!user || busy) return; busy = true; status('Sincronizando…');
  try {
    if (direction === 'cloud') {
      const row = await readCloud();
      if (!row || !row.payload) { status('Ainda não há progresso na nuvem.'); return; }
      applyPayload(row.payload);
    } else {
      await writeCloud(localPayload());
      status('Progresso enviado à nuvem com segurança.');
    }
  } catch (e) {
    status('Não foi possível sincronizar: ' + (translateError(e) || 'verifique a configuração e a conexão.'));
  } finally { busy = false; }
}
/* Mensagens de erro do Firebase traduzidas para o usuário. */
function translateError(err) {
  if (!err) return 'Erro de autenticação.';
  const code = err.code || '';
  const m = err.message || '';
  if (code === 'auth/invalid-credential' || code === 'auth/user-not-found' || code === 'auth/wrong-password') return 'E-mail ou senha incorretos. Se ainda não tem conta, toque em "Criar conta".';
  if (code === 'auth/email-already-in-use') return 'Este e-mail já tem uma conta. Toque em "Entrar" ou em "Recuperar senha".';
  if (code === 'auth/weak-password') return 'A senha deve ter pelo menos 6 caracteres. Use uma senha mais forte.';
  if (code === 'auth/invalid-email') return 'Confira o e-mail digitado: ele parece inválido.';
  if (code === 'auth/too-many-requests') return 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.';
  if (code === 'auth/network-request-failed') return 'Sem conexão com a internet. Verifique sua conexão e tente novamente.';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return 'O login com Google foi cancelado. Tente novamente.';
  if (code === 'auth/operation-not-allowed') return 'Este método de login não está ativado no projeto. Ative-o no console do Firebase.';
  if (code === 'auth/missing-email') return 'Informe seu e-mail.';
  if (code === 'auth/user-disabled') return 'Esta conta foi desativada. Fale com o suporte do app.';
  if (code === 'auth/requires-recent-login') return 'Por segurança, entre novamente com e-mail e senha e tente outra vez.';
  if (code === 'auth/permission-denied' || /permission-denied|PERMISSION_DENIED/i.test(m)) return 'Sem permissão para acessar seus dados na nuvem. Confira as regras do Firestore.';
  if (code === 'auth/email-not-verified' || /email not verified/i.test(m)) return 'E-mail ainda não confirmado. Confira a caixa de entrada e a pasta de spam — ou toque em "Reenviar e-mail de confirmação".';
  if (/email not confirmed/i.test(m)) return 'E-mail ainda não confirmado. Confira a caixa de entrada e a pasta de spam — ou toque em "Reenviar e-mail de confirmação".';
  return m || 'Erro de autenticação.';
}
/* Notificações push (OneSignal) — botão manual no painel "Minha conta".
   Funciona independente da flag rf_push_asked: o usuário pode ativar
   quando quiser, mesmo que o pedido automático nunca tenha aparecido
   ou tenha sido dispensado. Se o OneSignal não tiver carregado, só
   informa que está indisponível — nunca trava o app. */
function pushState() {
  const OS = window.OneSignal;
  if (!OS || !OS.Notifications || typeof OS.Notifications.isPushSupported !== 'function') return { ready: false, supported: false, permission: 'default' };
  let supported = false;
  try { supported = !!OS.Notifications.isPushSupported(); } catch { supported = false; }
  if (!supported) return { ready: true, supported: false, permission: 'default' };
  let permission = 'default';
  try { permission = OS.Notifications.permissionNative || 'default'; } catch { permission = 'default'; }
  return { ready: true, supported: true, permission };
}
function pushBlockedHint() {
  return 'Notificações bloqueadas neste navegador. Para liberar: toque no cadeado ao lado do endereço do site → Configurações do site → Notificações → Permitir. Depois volte aqui e toque em "Ativar notificações".';
}
async function requestPushNotifications() {
  const st = pushState();
  if (!st.ready) { status('Notificações indisponíveis neste momento. Feche e reabra o app e tente de novo.'); return st; }
  if (!st.supported) { status('Este navegador não suporta notificações push. Abra o app no Chrome (Android) ou instalado na tela de início para receber avisos com o app fechado.'); return st; }
  if (st.permission === 'granted') { status('Notificações já ativadas neste aparelho. ✓'); return st; }
  if (st.permission === 'denied') { status(pushBlockedHint()); return st; }
  let granted = null;
  try {
    const p = window.OneSignal.Notifications.requestPermission();
    if (p && typeof p.then === 'function') granted = await p;
  } catch (e) {
    status('Não foi possível pedir a permissão agora. Tente de novo mais tarde.');
    return st;
  }
  const after = pushState();
  if (after.permission !== 'default') { try { localStorage.setItem('rf_push_asked', '1'); } catch {} }
  if (after.permission === 'granted' || granted === true) {
    status('Notificações ativadas! Você vai receber avisos mesmo com o app fechado.');
  } else if (after.permission === 'denied' || granted === false) {
    status(pushBlockedHint());
  } else {
    status('Pedido dispensado. Você pode ativar quando quiser tocando em "Ativar notificações" aqui mesmo.');
  }
  return after;
}
/* Meu perfil — nome, foto, dados, troca de e-mail e troca de senha.
   O perfil fica no documento do usuário (rf_users/{uid}), campo
   "profile", sem tocar no "payload" do progresso. A foto fica salva
   só neste aparelho (localStorage, chave rf_avatar_local) e não vai
   para a nuvem: o Firebase Storage exige o plano Blaze (pago) desde
   fevereiro de 2026. Quem entrou com Google não tem senha: a
   confirmação de identidade é feita com o login do Google de novo. */
async function loadProfile() {
  try {
    const snap = await getDoc(doc(db, 'rf_users', user.uid));
    return snap.exists() && snap.data().profile ? snap.data().profile : null;
  } catch { return null; }
}
async function saveProfileData(patch) {
  await setDoc(doc(db, 'rf_users', user.uid), { profile: { ...patch, updated_at: serverTimestamp() } }, { merge: true });
}
function isGoogleOnly(u) {
  const providers = (u.providerData || []).map(p => p.providerId);
  return providers.includes('google.com') && !providers.includes('password');
}
async function reauthCurrent(password) {
  const providers = (user.providerData || []).map(p => p.providerId);
  if (providers.includes('password')) {
    if (!password) throw new Error('Informe sua senha atual para confirmar.');
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
  } else {
    await reauthenticateWithPopup(user, new GoogleAuthProvider());
  }
}
function downscaleImage(file, max) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      c.toBlob(b => b ? resolve(b) : reject(new Error('Não foi possível processar a imagem.')), 'image/jpeg', 0.85);
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    img.src = URL.createObjectURL(file);
  });
}
async function changeAvatarFlow(file) {
  if (!file || !file.type.startsWith('image/')) { status('Escolha uma imagem (foto) para o perfil.'); return; }
  try {
    status('Salvando foto…');
    const blob = await downscaleImage(file, 512);
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
      reader.readAsDataURL(blob);
    });
    try {
      localStorage.setItem('rf_avatar_local', dataUrl);
    } catch {
      status('A foto ficou grande demais para salvar neste aparelho. Escolha uma foto menor.');
      return;
    }
    const img = document.querySelector('#rfAvatarImg');
    if (img) img.src = dataUrl;
    status('Foto atualizada. Ela fica salva só neste aparelho.');
  } catch (e) { status(translateError(e)); }
}
async function saveProfileFlow(name, career, state) {
  try {
    status('Salvando perfil…');
    if (name !== (user.displayName || '')) await updateProfile(user, { displayName: name });
    await saveProfileData({ displayName: name, career, state });
    status('Perfil salvo.');
  } catch (e) { status(translateError(e)); }
}
async function changeEmailFlow(newEmail, currentPass) {
  if (!newEmail || !/^\S+@\S+\.\S+$/.test(newEmail)) { status('Informe o novo e-mail válido.'); return; }
  if (newEmail === user.email) { status('O novo e-mail é igual ao atual.'); return; }
  try {
    status('Confirmando sua identidade…');
    await reauthCurrent(currentPass);
    status('Enviando confirmação para o novo e-mail…');
    await verifyBeforeUpdateEmail(user, newEmail, { url: APP_URL });
    status('Enviamos um link de confirmação para ' + newEmail + '. Toque nele para concluir a troca de e-mail.');
  } catch (e) { status(translateError(e)); }
}
async function changePasswordFlow(currentPass, newPass, confirmPass) {
  if (!newPass || newPass.length < 6) { status('A nova senha deve ter pelo menos 6 caracteres.'); return; }
  if (newPass !== confirmPass) { status('A confirmação da nova senha não confere.'); return; }
  try {
    status('Confirmando sua identidade…');
    await reauthCurrent(currentPass);
    await updatePassword(user, newPass);
    status('Senha alterada com sucesso.');
  } catch (e) { status(translateError(e)); }
}
function panel() {
  addStyles();
  const btn = el('button', { id: 'rfAccountBtn', type: 'button' }, '☁ Minha conta'); document.body.append(btn);
  const wrap = el('div', { id: 'rfAccountPanel' }), card = el('div', { class: 'rf-card' }); wrap.append(card); document.body.append(wrap);
  /* A tela de login já nasce bloqueando o app (classe rf-locked no <html>,
     colocada também no <head> do index.html para não piscar o conteúdo).
     Só sai do bloqueio quando há sessão válida com e-mail verificado. */
  document.documentElement.classList.add('rf-locked');
  const title = el('h2', {}, 'Entre ou crie sua conta'); card.append(title);
  const intro = el('p', {}, 'Para usar o Rumo à Farda, entre com sua conta ou crie uma. Seu progresso fica salvo na sua conta e só você acessa.'); card.append(intro);
  const email = el('input', { type: 'email', placeholder: 'Seu e-mail', autocomplete: 'email' });
  const pass = el('input', { type: 'password', placeholder: 'Senha (mínimo 6 caracteres)', autocomplete: 'current-password' });
  card.append(email, pass);
  const msg = el('div', { id: 'rfSyncStatus', class: 'rf-status' }); card.append(msg);
  const actions = el('div'); card.append(actions);
  const act = (label, fn, secondary = false) => { const b = el('button', { type: 'button', class: secondary ? 'rf-secondary' : '' }, label); b.onclick = fn; actions.append(b); return b; };
  const closeBtn = act('Fechar', () => { wrap.style.display = 'none'; }, true);
  const lock = () => { document.documentElement.classList.add('rf-locked'); wrap.style.display = 'flex'; closeBtn.style.display = 'none'; btn.style.display = 'none'; title.textContent = 'Entre ou crie sua conta'; intro.textContent = 'Para usar o Rumo à Farda, entre com sua conta ou crie uma. Seu progresso fica salvo na sua conta e só você acessa.'; };
  const unlock = () => { document.documentElement.classList.remove('rf-locked'); wrap.style.display = 'none'; closeBtn.style.display = ''; btn.style.display = ''; title.textContent = 'Rumo à Farda | Conta'; intro.textContent = 'Entre com sua conta para levar seu progresso entre celular e computador. Seus dados ficam privados.'; };
  if (!ready) {
    msg.textContent = 'A autenticação ainda não foi configurada: crie o projeto no Firebase e cole os dados do app web em firebase-config.js. O login ainda não está ativo.';
    lock(); btn.onclick = () => { wrap.style.display = 'flex'; }; return;
  }
  try {
    const app = initializeApp(cfg);
    auth = getAuth(app);
    db = getFirestore(app);
  } catch (e) {
    msg.textContent = 'Não foi possível iniciar a autenticação: ' + translateError(e);
    lock(); btn.onclick = () => { wrap.style.display = 'flex'; }; return;
  }
  const resendBtn = act('Reenviar e-mail de confirmação', async () => {
    try {
      const current = auth.currentUser;
      if (!current) throw new Error('Entre com e-mail e senha e toque em "Entrar" para poder reenviar a confirmação.');
      status('Reenviando…');
      await sendEmailVerification(current, { url: APP_URL });
      status('E-mail reenviado. Confira a caixa de entrada e a pasta de spam.');
    } catch (err) { status(translateError(err)); }
  }, true);
  resendBtn.style.display = 'none';
  const showUnverified = () => {
    resendBtn.style.display = 'inline-block';
    status('E-mail ainda não confirmado. Confira a caixa de entrada e a pasta de spam — ou toque em "Reenviar e-mail de confirmação". Depois de confirmar, volte aqui e toque em "Entrar".');
  };
  const authEmail = async mode => {
    resendBtn.style.display = 'none';
    try {
      status('Aguarde…');
      const e = email.value.trim(), p = pass.value;
      if (!e || !p) throw new Error('Informe e-mail e senha.');
      if (mode === 'signup' && p.length < 6) throw new Error('A senha deve ter pelo menos 6 caracteres.');
      let cred;
      if (mode === 'signup') {
        cred = await createUserWithEmailAndPassword(auth, e, p);
        await sendEmailVerification(cred.user, { url: APP_URL });
        resendBtn.style.display = 'inline-block';
        status('Cadastro enviado. Confira seu e-mail para confirmar a conta — olhe também a pasta de spam. Depois de confirmar, volte aqui e toque em "Entrar".');
      } else if (mode === 'reset') {
        await sendPasswordResetEmail(auth, e);
        status('Se o e-mail estiver cadastrado, você receberá um link para criar uma nova senha.');
      } else {
        cred = await signInWithEmailAndPassword(auth, e, p);
        if (!cred.user.emailVerified) { showUnverified(); lock(); return; }
        status('Login realizado.');
      }
    } catch (err) {
      const code = err.code || '';
      if (code === 'auth/email-not-verified') resendBtn.style.display = 'inline-block';
      status(translateError(err));
    }
  };
  act('Entrar', () => authEmail('login'));
  act('Criar conta', () => authEmail('signup'), true);
  act('Entrar com Google', async () => {
    resendBtn.style.display = 'none';
    try {
      status('Aguarde…');
      await signInWithPopup(auth, new GoogleAuthProvider());
      status('Login realizado.');
    } catch (err) { status(translateError(err)); }
  }, true);
  act('Recuperar senha', () => authEmail('reset'), true);
  const syncArea = el('div'); card.append(syncArea);
  const refresh = async () => {
    user = auth.currentUser || null;
    syncArea.innerHTML = '';
    if (!user) { status('Entre com sua conta ou crie uma para usar o app.'); lock(); return; }
    if (!user.emailVerified) { showUnverified(); lock(); return; }
    status('Conectado: ' + user.email);
    unlock();
    const b1 = el('button', {}, 'Enviar este aparelho para a nuvem'); b1.onclick = () => syncNow('local');
    const b2 = el('button', { class: 'rf-secondary' }, 'Baixar progresso da nuvem'); b2.onclick = () => { if (confirm('Isso substituirá os dados locais deste navegador pelos dados da nuvem. Deseja continuar?')) syncNow('cloud'); };
    const b3 = el('button', { class: 'rf-secondary' }, 'Sair'); b3.onclick = async () => { await signOut(auth); location.reload(); };
    /* Botão manual de notificações: aparece no painel da conta, que só
       é exibido após login com e-mail verificado — a mesma condição do
       pedido automático. O estado é recalculado a cada abertura do
       painel (refresh reconstrói a área). */
    const nState = pushState();
    const nBtn = el('button', { class: 'rf-secondary' }, nState.permission === 'granted' ? 'Notificações ativadas ✓' : 'Ativar notificações');
    if (nState.permission === 'granted') nBtn.disabled = true;
    nBtn.onclick = async () => {
      nBtn.disabled = true;
      const after = await requestPushNotifications();
      if (after && after.permission === 'granted') { nBtn.textContent = 'Notificações ativadas ✓'; nBtn.disabled = true; }
      else nBtn.disabled = false;
    };
    syncArea.append(el('p', {}, 'Escolha quando enviar ou baixar seu progresso. Não sobrescrevemos seus dados automaticamente.'), b1, b2, b3);
    syncArea.append(el('p', {}, 'Avisos do app: receba novidades sobre editais, desafios e lembretes de estudo mesmo com o app fechado.'), nBtn);
    /* --- Meu perfil: foto, nome, dados, troca de e-mail e de senha --- */
    const prof = await loadProfile();
    const pTitle = el('h2', {}, 'Meu perfil'); pTitle.style.fontSize = '17px'; syncArea.append(pTitle);
    const avatarWrap = el('div'); avatarWrap.style.display = 'flex'; avatarWrap.style.alignItems = 'center'; avatarWrap.style.gap = '12px'; avatarWrap.style.margin = '8px 0';
    const photoURL = localStorage.getItem('rf_avatar_local') || user.photoURL || (prof && prof.photoURL) || '';
    if (photoURL) {
      const img = el('img', { id: 'rfAvatarImg', src: photoURL, alt: 'Foto de perfil' });
      img.style.cssText = 'width:64px;height:64px;border-radius:50%;object-fit:cover;border:2px solid #c6a45b';
      avatarWrap.append(img);
    } else {
      const ini = el('div', {}, (user.displayName || user.email || '?').trim().charAt(0).toUpperCase());
      ini.style.cssText = 'width:64px;height:64px;border-radius:50%;background:#263541;color:#e4c477;display:flex;align-items:center;justify-content:center;font-size:28px;font-weight:800;border:2px solid #c6a45b';
      avatarWrap.append(ini);
    }
    const fileInput = el('input', { type: 'file', accept: 'image/*' }); fileInput.style.display = 'none';
    const photoBtn = el('button', { class: 'rf-secondary' }, 'Trocar foto');
    photoBtn.onclick = () => fileInput.click();
    fileInput.onchange = () => { if (fileInput.files && fileInput.files[0]) changeAvatarFlow(fileInput.files[0]); };
    avatarWrap.append(photoBtn);
    syncArea.append(avatarWrap, fileInput);
    syncArea.append(el('p', {}, 'A foto fica salva só neste aparelho e só você vê.'));
    const nameInput = el('input', { type: 'text', placeholder: 'Seu nome', autocomplete: 'name' });
    nameInput.value = (prof && prof.displayName) || user.displayName || '';
    const careerInput = el('input', { type: 'text', placeholder: 'Carreira que você quer (ex.: Polícia Militar - SP)' });
    careerInput.value = (prof && prof.career) || '';
    const stateInput = el('input', { type: 'text', placeholder: 'Estado (ex.: SP)' });
    stateInput.value = (prof && prof.state) || '';
    const saveProfileBtn = el('button', {}, 'Salvar perfil');
    saveProfileBtn.onclick = () => saveProfileFlow(nameInput.value.trim(), careerInput.value.trim(), stateInput.value.trim());
    syncArea.append(el('p', {}, 'Seus dados de perfil:'), nameInput, careerInput, stateInput, saveProfileBtn);
    const emailTitle = el('h2', {}, 'Trocar e-mail'); emailTitle.style.fontSize = '17px';
    const newEmailInput = el('input', { type: 'email', placeholder: 'Novo e-mail', autocomplete: 'email' });
    const emailPassInput = el('input', { type: 'password', placeholder: 'Senha atual (para confirmar)', autocomplete: 'current-password' });
    if (isGoogleOnly(user)) emailPassInput.style.display = 'none';
    const changeEmailBtn = el('button', { class: 'rf-secondary' }, 'Alterar e-mail');
    changeEmailBtn.onclick = () => changeEmailFlow(newEmailInput.value.trim(), emailPassInput.value);
    syncArea.append(emailTitle, el('p', {}, 'E-mail atual: ' + user.email), newEmailInput, emailPassInput, changeEmailBtn, el('p', {}, 'Você vai receber um link de confirmação no novo e-mail. A troca só vale depois que você confirmar por lá.'));
    if (isGoogleOnly(user)) {
      syncArea.append(el('p', {}, 'Você entrou com Google, então não tem senha aqui. Para criar uma senha, saia e use "Recuperar senha" na tela de login com o seu e-mail.'));
    } else {
      const passTitle = el('h2', {}, 'Trocar senha'); passTitle.style.fontSize = '17px';
      const curPassInput = el('input', { type: 'password', placeholder: 'Senha atual', autocomplete: 'current-password' });
      const newPassInput = el('input', { type: 'password', placeholder: 'Nova senha (mínimo 6 caracteres)', autocomplete: 'new-password' });
      const confirmPassInput = el('input', { type: 'password', placeholder: 'Confirmar nova senha', autocomplete: 'new-password' });
      const changePassBtn = el('button', { class: 'rf-secondary' }, 'Alterar senha');
      changePassBtn.onclick = () => changePasswordFlow(curPassInput.value, newPassInput.value, confirmPassInput.value);
      syncArea.append(passTitle, curPassInput, newPassInput, confirmPassInput, changePassBtn);
    }
  };
  onAuthStateChanged(auth, () => setTimeout(refresh, 0));
  refresh();
  btn.onclick = () => { refresh(); wrap.style.display = 'flex'; };
}
function start() { panel(); }
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
