'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const request=require('supertest'),{io}=require('socket.io-client');
const {domain}=require('../scripts/start-ngrok');
test('domínio HTTPS explícito, sem credenciais, porta ou caminho; configuração exige simulação',()=>{
 assert.equal(domain('https://exemplo.ngrok-free.app'),'https://exemplo.ngrok-free.app');
 for(const value of ['http://exemplo.ngrok-free.app','https://user:pass@example.com','https://example.com:3000','https://example.com/api','https://127.0.0.1'])assert.throws(()=>domain(value));
 const saved={...process.env};try{Object.assign(process.env,{SESSION_SECRET:crypto.randomBytes(32).toString('hex'),HYDRA_NGROK:'true',HOST:'127.0.0.1',SIMULATE:'false',COOKIE_SECURE:'true',APP_ORIGIN:'https://exemplo.ngrok-free.app'});assert.throws(()=>require('../src/config').config(),/ngrok exige/);}finally{for(const k of Object.keys(process.env))if(!(k in saved))delete process.env[k];Object.assign(process.env,saved);}
});
test('proxy HTTPS: sessão segura, CSRF, permissões, Socket.io e SSE, sem túnel público',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-ngrok-')),pass=crypto.randomBytes(24).toString('hex')+'A!';
 Object.assign(process.env,{DB_MODE:'memory',SESSION_SECRET:crypto.randomBytes(32).toString('hex'),ADMIN_USER:'ngrok_test_master',ADMIN_PASSWORD:pass,SIMULATE:'true',HYDRA_NGROK:'true',HOST:'127.0.0.1',COOKIE_SECURE:'true',APP_ORIGIN:'https://exemplo.ngrok-free.app',RESERVOIR_MONITOR_MODE:'off'});
 const {config}=require('../src/config'),base=config(),cfg={...base,settingsFile:path.join(dir,'settings.json'),reservoirSettingsFile:path.join(dir,'reservoirs.json'),scheduleJournalDir:path.join(dir,'journal'),weatherOffline:true,assistant:{...base.assistant,provider:'demo',demo:true}};
 const app=await require('../server').createApplication({config:cfg});t.after(async()=>{await app.close();fs.rmSync(dir,{recursive:true,force:true});});
 const origin=cfg.origin,headers={'X-Forwarded-Proto':'https',Origin:origin};
 const call=(method,url,cookie)=>{let r=request(app.app)[method](url).set(headers);if(cookie)r=r.set('Cookie',cookie);return r;};
 assert.equal((await call('get','/api/me')).status,401);
 assert.match((await call('get','/api/me')).headers['content-security-policy'],/wss:\/\/exemplo.ngrok-free.app/);
 const token=await call('get','/api/auth/csrf'),cookie=token.headers['set-cookie'][0].split(';')[0];
 assert.match(token.headers['set-cookie'][0],/HttpOnly/);assert.match(token.headers['set-cookie'][0],/Secure/);assert.match(token.headers['set-cookie'][0],/SameSite=Strict/);
 const session=await call('post','/api/login',cookie).set('X-CSRF-Token',token.body.csrfToken).send({user:'ngrok_test_master',pass});assert.equal(session.status,200);
 const signed=session.headers['set-cookie'][0].split(';')[0],csrf=session.body.csrfToken;
 assert.equal((await call('get','/api/me',signed)).body.simulate,true);
 assert.equal((await call('post','/api/modo',signed).send({mode:'MANUAL'})).status,403);
 assert.equal((await call('get','/api/me',signed).set('Origin','https://outro.example')).status,403);
 for(const url of ['/.env','/server.js','/knowledge/ph-nutrientes.md','/db/setup.js'])assert.equal((await call('get',url)).status,404);
 const client=await call('post','/api/usuarios',signed).set('X-CSRF-Token',csrf).send({usuario:'ngrok_test_client',senha:pass,nivel:'cliente'});assert.equal(client.status,201);
 const c0=await call('get','/api/auth/csrf'),c1=await call('post','/api/login',c0.headers['set-cookie'][0].split(';')[0]).set('X-CSRF-Token',c0.body.csrfToken).send({user:'ngrok_test_client',pass});assert.equal(c1.status,200);
 assert.equal((await call('post','/api/bombas/1',c1.headers['set-cookie'][0].split(';')[0]).set('X-CSRF-Token',c1.body.csrfToken).send({on:true,ms:1000})).status,403);
 const stream=await call('post','/api/chat',signed).set('X-CSRF-Token',csrf).send({mensagem:'Por que calibrar o sensor capacitivo?'});assert.equal(stream.status,200);assert.match(stream.headers['content-type'],/text\/event-stream/);assert.match(stream.text,/event: delta/);assert.match(stream.text,/event: done/);
 await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));const url='http://127.0.0.1:'+app.server.address().port;
 const socket=io(url,{transports:['websocket'],extraHeaders:{...headers,Cookie:signed},auth:{csrfToken:csrf},reconnection:false});t.after(()=>socket.disconnect());
 await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Socket timeout')),5000);socket.once('connect',()=>{clearTimeout(timer);resolve();});socket.once('connect_error',e=>{clearTimeout(timer);reject(e);});});socket.disconnect();
 const denied=io(url,{transports:['websocket'],extraHeaders:headers,reconnection:false});t.after(()=>denied.disconnect());await new Promise((resolve,reject)=>{denied.once('connect',()=>reject(Error('Socket anônimo aceito')));denied.once('connect_error',resolve);});denied.disconnect();
});
