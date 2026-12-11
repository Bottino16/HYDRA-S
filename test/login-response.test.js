'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM,VirtualConsole}=require('jsdom');
function page(t){const d=new JSDOM(fs.readFileSync('public/login.html','utf8'),{url:'https://exemplo.ngrok-free.dev/login.html',runScripts:'outside-only',virtualConsole:new VirtualConsole()});t.after(()=>d.window.close());return d.window;}
const html=()=>new Response('<!DOCTYPE html><html>ERR_NGROK_3200 <script>erro</script></html>',{status:404,headers:{'Content-Type':'text/html'}});
test('CSRF HTML de túnel offline não vira JSON nem envia senha ao endpoint de login',async t=>{
 const w=page(t),calls=[];w.fetch=async url=>{calls.push(url);return html();};w.eval(fs.readFileSync('public/login.js','utf8'));await w.fazerLogin();assert.deepEqual(calls,['/api/auth/csrf']);const msg=w.document.querySelector('#mensagem-erro');assert.match(msg.textContent,/ngrok.*offline/);assert.doesNotMatch(msg.textContent,/Unexpected|DOCTYPE|script/);assert.equal(msg.querySelector('script'),null);assert.equal(w.document.querySelector('#entrar').disabled,false);
});
test('POST de login com HTML falha de forma clara e próxima tentativa renova CSRF',async t=>{
 const w=page(t);let tokens=0;w.fetch=async url=>url.includes('csrf')?(tokens++,Response.json({csrfToken:'fixture'})):html();w.eval(fs.readFileSync('public/login.js','utf8'));await w.fazerLogin();await w.fazerLogin();assert.equal(tokens,2);assert.match(w.document.querySelector('#mensagem-erro').textContent,/servidor de login.*indisponível/);
});
test('redirecionamento e JSON malformado não são tratados como autenticação válida',async t=>{
 for(const response of [{redirected:true,headers:new Headers({'content-type':'application/json'}),json(){throw Error('Não deve interpretar redirect');}},new Response('<html>',{headers:{'content-type':'application/json'}}),Response.json({sucesso:true})]){
  const w=page(t);w.fetch=async()=>response;w.eval(fs.readFileSync('public/login.js','utf8'));w.sessionStorage.setItem('rascunho','preservado');await w.fazerLogin();assert.equal(w.sessionStorage.getItem('rascunho'),'preservado');assert.equal(w.document.querySelector('#mensagem-erro').style.display,'block');assert.doesNotMatch(w.document.querySelector('#mensagem-erro').textContent,/Unexpected|DOCTYPE|SyntaxError/);
 }
});
test('sessão recebendo HTML mostra aviso sem inicializar CSRF ou autorizar painel',async t=>{
 const w=page(t);w.fetch=async()=>html();w.eval(fs.readFileSync('public/auth.js','utf8'));await assert.rejects(w.sdaReady,/validar a sessão/);await new Promise(r=>setTimeout(r,25));assert.equal(w.sdaCsrf,undefined);assert.match(w.document.querySelector('#sda-auth-error').textContent,/ngrok/);
});
