/* Rumo à Farda — conta obrigatória e sincronização privada
   Versão 3.7: o app só libera o conteúdo após login (conta Firebase).
   Quem já entrou continua logado: a sessão fica salva neste aparelho.
   Requer firebase-config.js preenchido com os dados do app web do
   projeto Firebase (Authentication + Firestore). Sem a configuração,
   o painel de login avisa que a autenticação ainda não foi configurada.
   Sincronização: um documento por usuário na coleção "rf_users"
   (doc = uid), com o mesmo payload local de antes (chaves rumoFarda,
   rf_bancas_v1 e rf_v3_*). */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth, onAuthStateChanged, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, signInWithPopup, GoogleAuthProvider,
  sendEmailVerification, sendPasswordResetEmail, signOut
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
  };
  onAuthStateChanged(auth, () => setTimeout(refresh, 0));
  refresh();
  btn.onclick = () => { refresh(); wrap.style.display = 'flex'; };
}
function start() { panel(); }
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
