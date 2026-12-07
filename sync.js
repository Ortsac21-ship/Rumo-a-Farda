/* Rumo à Farda — conta obrigatória e sincronização privada
   Versão 3.6: o app só libera o conteúdo após login (conta Supabase).
   Quem já entrou continua logado: a sessão fica salva neste aparelho.
   Requer supabase-config.js preenchido com URL e chave anon/public. */
(()=>{
 const cfg=window.RF_SUPABASE_CONFIG||{};
 const ready=!!(cfg.url&&cfg.anonKey&&window.supabase?.createClient);
 const APP_URL='https://ortsac21-ship.github.io/Rumo-a-Farda/';
 const KEYS=()=>Object.keys(localStorage).filter(k=>k==='rumoFarda'||k==='rf_bancas_v1'||k.startsWith('rf_v3_'));
 let client=null,user=null,busy=false;
 const el=(tag,attrs={},txt='')=>{const n=document.createElement(tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));if(txt)n.textContent=txt;return n};
 function addStyles(){const st=el('style');st.textContent=`
 #rfAccountBtn{position:fixed;right:14px;bottom:16px;z-index:9998;background:#c6a45b;color:#10151b;border:1px solid #f0d58b;border-radius:999px;padding:12px 16px;font-weight:800;box-shadow:0 8px 28px #0008}
 #rfAccountPanel{position:fixed;inset:0;z-index:9999;background:#02060bd9;display:none;align-items:center;justify-content:center;padding:16px}
 #rfAccountPanel .rf-card{width:min(100%,440px);max-height:90vh;overflow:auto;background:#101820;color:#f4f1e9;border:1px solid #9d8248;border-radius:18px;padding:20px;box-shadow:0 20px 70px #000b;font:inherit}
 #rfAccountPanel h2{margin:0 0 8px;color:#e4c477}#rfAccountPanel p{color:#bdc5ca;font-size:14px;line-height:1.5}
 #rfAccountPanel input{display:block;width:100%;box-sizing:border-box;margin:8px 0;padding:12px;border-radius:9px;border:1px solid #53616c;background:#080e14;color:white;font:inherit}
 #rfAccountPanel button{border:0;border-radius:9px;padding:11px 13px;margin:5px 4px 5px 0;background:#c6a45b;color:#10151b;font-weight:800}
 #rfAccountPanel button.rf-secondary{background:#263541;color:#f4f1e9;border:1px solid #64727b}
 #rfAccountPanel .rf-status{font-size:13px;min-height:22px;color:#e4c477;overflow-wrap:anywhere}
 #rfAccountPanel .rf-hidden{display:none!important}
 `;document.head.append(st)}
 function status(msg){const n=document.querySelector('#rfSyncStatus');if(n)n.textContent=msg}
 function localPayload(){const p={};KEYS().forEach(k=>{try{p[k]=JSON.parse(localStorage.getItem(k))}catch{p[k]=localStorage.getItem(k)}});return p}
 function applyPayload(p){if(!p||typeof p!=='object')return;Object.entries(p).forEach(([k,v])=>{if(k==='rumoFarda'||k==='rf_bancas_v1'||k.startsWith('rf_v3_'))localStorage.setItem(k,typeof v==='string'?v:JSON.stringify(v))});location.reload()}
 async function readCloud(){const {data,error}=await client.from('rf_user_data').select('payload,updated_at').eq('user_id',user.id).maybeSingle();if(error)throw error;return data}
 async function writeCloud(payload){const {error}=await client.from('rf_user_data').upsert({user_id:user.id,payload,updated_at:new Date().toISOString()},{onConflict:'user_id'});if(error)throw error}
 async function syncNow(direction){if(!user||busy)return;busy=true;status('Sincronizando…');try{if(direction==='cloud'){const row=await readCloud();if(!row){status('Ainda não há progresso na nuvem.');return}applyPayload(row.payload)}else{await writeCloud(localPayload());status('Progresso enviado à nuvem com segurança.');}}catch(e){status('Não foi possível sincronizar: '+(e.message||'verifique a configuração e a conexão.'))}finally{busy=false}}
 /* Mensagens de erro do Supabase traduzidas para o usuário. */
 function translateError(m){
  if(!m)return 'Erro de autenticação.';
  if(/email not confirmed/i.test(m))return 'E-mail ainda não confirmado. Confira a caixa de entrada e a pasta de spam — ou toque em "Reenviar e-mail de confirmação".';
  if(/invalid login credentials/i.test(m))return 'E-mail ou senha incorretos. Se ainda não tem conta, toque em "Criar conta".';
  if(/user already registered/i.test(m))return 'Este e-mail já tem uma conta. Toque em "Entrar" ou em "Recuperar senha".';
  if(/email rate limit exceeded/i.test(m))return 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.';
  if(/only request this once every/i.test(m))return 'Aguarde alguns segundos antes de pedir outro e-mail.';
  if(/password should be at least/i.test(m))return 'A senha deve ter pelo menos 8 caracteres.';
  if(/unable to validate email address/i.test(m))return 'Confira o e-mail digitado: ele parece inválido.';
  return m;
 }
 function panel(){addStyles();const btn=el('button',{id:'rfAccountBtn',type:'button'},'☁ Minha conta');document.body.append(btn);const wrap=el('div',{id:'rfAccountPanel'}),card=el('div',{class:'rf-card'});wrap.append(card);document.body.append(wrap);
 /* A tela de login já nasce bloqueando o app (classe rf-locked no <html>,
    colocada também no <head> do index.html para não piscar o conteúdo).
    Só sai do bloqueio quando há sessão válida. */
 document.documentElement.classList.add('rf-locked');
 const title=el('h2',{},'Entre ou crie sua conta');card.append(title);
 const intro=el('p',{},'Para usar o Rumo à Farda, entre com sua conta ou crie uma. Seu progresso fica salvo na sua conta e só você acessa.');card.append(intro);
 const email=el('input',{type:'email',placeholder:'Seu e-mail',autocomplete:'email'}),pass=el('input',{type:'password',placeholder:'Senha (mínimo 8 caracteres)',autocomplete:'current-password'});card.append(email,pass);
 const msg=el('div',{id:'rfSyncStatus',class:'rf-status'});card.append(msg);
 const actions=el('div');card.append(actions);
 const act=(label,fn,secondary=false)=>{const b=el('button',{type:'button',class:secondary?'rf-secondary':''},label);b.onclick=fn;actions.append(b);return b};
 const closeBtn=act('Fechar',()=>{wrap.style.display='none'},true);
 const lock=()=>{document.documentElement.classList.add('rf-locked');wrap.style.display='flex';closeBtn.style.display='none';btn.style.display='none';title.textContent='Entre ou crie sua conta';intro.textContent='Para usar o Rumo à Farda, entre com sua conta ou crie uma. Seu progresso fica salvo na sua conta e só você acessa.'};
 const unlock=()=>{document.documentElement.classList.remove('rf-locked');wrap.style.display='none';closeBtn.style.display='';btn.style.display='';title.textContent='Rumo à Farda | Conta';intro.textContent='Entre com sua conta para levar seu progresso entre celular e computador. Seus dados ficam privados.'};
 if(!ready){msg.textContent='Configuração pendente: conecte um projeto Supabase e preencha supabase-config.js. O login ainda não está ativo.';lock();btn.onclick=()=>wrap.style.display='flex';return}
 client=window.supabase.createClient(cfg.url,cfg.anonKey);
 const resendBtn=act('Reenviar e-mail de confirmação',async()=>{try{const e=email.value.trim();if(!e)throw new Error('Informe seu e-mail para reenviar a confirmação.');status('Reenviando…');const {error}=await client.auth.resend({type:'signup',email:e,options:{emailRedirectTo:APP_URL}});if(error)throw error;status('E-mail reenviado. Confira a caixa de entrada e a pasta de spam.');}catch(err){status(translateError(err.message))}},true);
 resendBtn.style.display='none';
 const auth=async mode=>{resendBtn.style.display='none';try{status('Aguarde…');const e=email.value.trim(),p=pass.value;if(!e||!p)throw new Error('Informe e-mail e senha.');if(mode==='signup'&&p.length<8)throw new Error('A senha deve ter pelo menos 8 caracteres.');let res;if(mode==='signup')res=await client.auth.signUp({email:e,password:p,options:{emailRedirectTo:APP_URL}});else if(mode==='reset')res=await client.auth.resetPasswordForEmail(e,{redirectTo:APP_URL});else res=await client.auth.signInWithPassword({email:e,password:p});if(res.error)throw res.error;if(mode==='signup'){if(res.data&&res.data.session){status('Conta criada e login realizado. Bem-vindo!');}else{resendBtn.style.display='inline-block';status('Cadastro enviado. Confira seu e-mail para confirmar a conta — olhe também a pasta de spam. Depois de confirmar, volte aqui e toque em "Entrar".');}}else if(mode==='reset'){status('Se o e-mail estiver cadastrado, você receberá instruções.');}else{status('Login realizado.');}}catch(err){const m=err.message||'Erro de autenticação.';if(/email not confirmed/i.test(m))resendBtn.style.display='inline-block';status(translateError(m))}};
 act('Entrar',()=>auth('login'));act('Criar conta',()=>auth('signup'),true);act('Recuperar senha',()=>auth('reset'),true);
 const updatePasswordBtn=act('Definir nova senha',async()=>{try{const p=pass.value;if(!p||p.length<8)throw new Error('A nova senha deve ter pelo menos 8 caracteres.');status('Atualizando senha…');const {error}=await client.auth.updateUser({password:p});if(error)throw error;status('Senha atualizada. Agora você pode entrar com a nova senha.');pass.value='';recoveryMode=false;updatePasswordBtn.style.display='none';}catch(e){status(translateError(e.message)||'Não foi possível atualizar a senha.')}},true);
 updatePasswordBtn.style.display='none';
 let recoveryMode=location.hash.includes('type=recovery');
 if(recoveryMode){updatePasswordBtn.style.display='inline-block';status('Defina uma nova senha para concluir a recuperação da conta.');}
 const syncArea=el('div');card.append(syncArea);
 const refresh=async()=>{const {data}=await client.auth.getUser();user=data.user||null;syncArea.innerHTML='';if(!user){if(!recoveryMode)status('Entre com sua conta ou crie uma para usar o app.');lock();return}status('Conectado: '+user.email);unlock();const b1=el('button',{},'Enviar este aparelho para a nuvem');b1.onclick=()=>syncNow('local');const b2=el('button',{class:'rf-secondary'},'Baixar progresso da nuvem');b2.onclick=()=>{if(confirm('Isso substituirá os dados locais deste navegador pelos dados da nuvem. Deseja continuar?'))syncNow('cloud')};const b3=el('button',{class:'rf-secondary'},'Sair');b3.onclick=async()=>{await client.auth.signOut();location.reload()};syncArea.append(el('p',{},'Escolha quando enviar ou baixar seu progresso. Não sobrescrevemos seus dados automaticamente.'),b1,b2,b3);};
 client.auth.onAuthStateChange((event)=>{if(event==='PASSWORD_RECOVERY'){recoveryMode=true;updatePasswordBtn.style.display='inline-block';status('Defina uma nova senha para concluir a recuperação da conta.')}setTimeout(refresh,0)});refresh();btn.onclick=()=>{wrap.style.display='flex';refresh()};
 }
 function start(){panel()}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
