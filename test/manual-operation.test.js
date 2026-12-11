'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const request=require('supertest'),{JSDOM}=require('jsdom');
const {PumpControl,limits,R}=require('../src/pump-control'),{DeviceLink}=require('../src/device-link'),{encode,decode}=require('../src/protocol'),{SimulatedBoard}=require('../src/simulated-board');
const input=(now,extra={})=>({floats:[true,true,false,true,false],validFloats:31,soil:10,boxPercent:60,soilValid:true,ultraValid:true,dhtValid:true,floatAt:now,soilAt:now,ultraAt:now,dhtAt:now,...extra});
const state=()=>({type:'state',solo:10,temperatura:29.5,umidade_ar:68,caixa:60,boias:[true,true,false,true,false],pumps:[false,false,false],modo:'MANUAL',alertas:0});
test('enchimento MANUAL B01/B02 aceita destino abaixo do mínimo e para no máximo sem religar',()=>{
 for(const id of [1,2]){
  const c=new PumpControl();let now=6000;
  const empty=id===1?[true,false,false,true,false]:[true,true,false,false,false];
  const half=id===1?[true,true,false,true,false]:[true,true,false,true,false];
  const full=id===1?[true,true,true,true,false]:[true,true,false,true,true];
  const step=(floats,boxPercent)=>{c.heartbeat(now);c.step(input(now,{floats,boxPercent}),now);};
  c.request(id,true,now,limits.cycles[id-1]);step(empty,id===2?0:60);assert.equal(c.pumps[id-1],true);
  now+=1000;step(half,60);assert.equal(c.pumps[id-1],true);
  now+=1000;step(full,id===2?100:60);assert.equal(c.pumps[id-1],false);assert.equal(c.reasons[id-1],R.DEST_FULL);
  now+=31000;step(half,60);assert.equal(c.pumps[id-1],false);assert.equal(c.mode,'MANUAL');
 }
});
test('inicialização, heartbeat perdido e reinício mantêm MANUAL sem pedidos antigos',()=>{
 let c=new PumpControl();c.step(input(6000),6000);assert.equal(c.mode,'MANUAL');assert.deepEqual(c.pumps,[false,false,false]);c.setMode('AUTO',6000);c.step(input(6000),6000);assert.equal(c.pumps[2],true);
 c.step(input(16001),16001);assert.equal(c.mode,'MANUAL');assert.deepEqual(c.pumps,[false,false,false]);c.heartbeat(16002);c.step(input(16002),16002);assert.deepEqual(c.pumps,[false,false,false]);
 c=new PumpControl(16003);c.heartbeat(22000);c.step(input(22000),22000);assert.equal(c.mode,'MANUAL');assert.deepEqual(c.pumps,[false,false,false]);
});
test('B01/B02/B03 ligam, param antes da duração e exigem novo pedido após cooldown',()=>{
 for(let id=1;id<=3;id++){const c=new PumpControl();let now=6000;c.setMode('MANUAL',now);assert.equal(c.request(id,true,now,10000),true);c.step(input(now),now);assert.equal(c.pumps[id-1],true);
  assert.equal(c.request(id,false,++now),true);c.step(input(now),now);assert.equal(c.pumps[id-1],false);assert.equal(c.mode,'MANUAL');now+=limits.off[id-1];c.heartbeat(now);c.step(input(now),now);assert.equal(c.pumps[id-1],false);assert.equal(c.request(id,true,now,1000),true);c.step(input(now),now);assert.equal(c.pumps[id-1],true);c.heartbeat(now+1000);c.step(input(now+1000),now+1000);assert.equal(c.pumps[id-1],false);}
});
test('B03 aceita faixa entre dry/wet e preserva SOIL_WET na igualdade; falha não religa',()=>{
 for(const soil of [0,limits.dry,limits.wet-1,limits.wet,limits.wet+1]){const c=new PumpControl();c.setMode('MANUAL',6000);c.request(3,true,6000,4000);c.step(input(6000,{soil}),6000);assert.equal(c.pumps[2],soil<limits.wet);if(soil>=limits.wet)assert.equal(c.reasons[2],R.SOIL_WET);}
 const c=new PumpControl();c.setMode('MANUAL',6000);c.request(3,true,6000);c.step(input(6000),6000);c.step(input(6001,{soilValid:false}),6001);assert.equal(c.pumps[2],false);c.heartbeat(40000);c.step(input(40000),40000);assert.equal(c.pumps[2],false);
});
test('parada elimina partidas em espera e preserva limite/gap; sem reinício espontâneo',()=>{
 const c=new PumpControl();c.setMode('MANUAL',6000);c.request(1,true,6000);c.request(2,true,6000);c.step(input(6000),6000);c.step(input(6001),6001);assert.deepEqual(c.pumps,[true,false,false]);assert.equal(c.reasons[1],R.CAPACITY);c.request(1,false,6001);c.step(input(8001),8001);assert.deepEqual(c.pumps,[false,false,false]);assert.deepEqual(c.requested,[false,false,false]);
});
test('fila prioriza OFF, cancela ON/AUTO não enviados e ignora ACK antigo',async()=>{
 const sent=[],link=new DeviceLink(line=>sent.push(decode(line,{command:true})));link.receive(encode(1,state()));
 const first=link.command({cmd:'pump',id:1,on:true}),later=link.command({cmd:'pump',id:2,on:true});const cancelled=assert.rejects(later,e=>e.status===409);link.cancelWaiting(d=>d.cmd==='pump'&&d.on);
 const stop=link.command({cmd:'pump',id:1,on:false},{priority:true});link.receive(encode(2,{type:'ack',cmd:sent[0].seq,ok:true,code:0,pumps:[true,false,false],modo:'MANUAL'}));await first;await cancelled;await new Promise(r=>setImmediate(r));assert.equal(sent.length,2);assert.equal(sent[1].data.on,false);assert.ok(sent[1].seq>sent[0].seq);
 link.receive(encode(3,{type:'ack',cmd:sent[1].seq,ok:true,code:0,pumps:[false,false,false],modo:'MANUAL'}));await stop;link.receive(encode(4,{type:'ack',cmd:sent[0].seq,ok:true,code:0,pumps:[true,false,false],modo:'MANUAL'}));assert.deepEqual(link.snapshot().pumps,[false,false,false]);link.close();
});
test('Water Experience mantém OFF acessível durante ON pendente e ignora resposta visual anterior',async t=>{
 const dom=new JSDOM('<main></main>',{url:'http://localhost:3000',runScripts:'outside-only'});t.after(()=>dom.window.close());const w=dom.window,handlers={},waiting=[];
 const initial={...state(),connected:true,simulate:true,pumps:[false,false,false],limites:limits,limiaresOperacionais:{dry:25,wet:40}};
 w.sdaReady=Promise.resolve({usuario:{nivel:'master'},simulate:false});w.socket={on:(name,fn)=>handlers[name]=fn};w.confirm=()=>true;w.sdaRequest=async(url,options)=>url==='/api/estado'?{ok:true,json:async()=>initial}:new Promise(resolve=>waiting.push({url,options,resolve}));
 w.eval(fs.readFileSync('public/digital-twin.js','utf8'));w.eval(fs.readFileSync('public/maquete.js','utf8'));await new Promise(r=>setTimeout(r,35));const d=w.document,start=d.querySelector('.pump-start'),stop=d.querySelector('.pump-stop');
 assert.equal(d.querySelector('#pump-card-1 input').value,'');assert.equal(d.querySelector('#pump-card-2 input').value,'');assert.equal(d.querySelector('#pump-card-3 input').value,'');
 start.click();assert.equal(JSON.parse(waiting[0].options.body).ms,0);assert.equal(stop.disabled,false);stop.click();assert.equal(waiting.length,2);assert.equal(JSON.parse(waiting[1].options.body).on,false);
 waiting[1].resolve({ok:true,json:async()=>({ack:{pumps:[false,false,false]}})});await new Promise(r=>setImmediate(r));waiting[0].resolve({ok:true,json:async()=>({ack:{pumps:[true,false,false]}})});await new Promise(r=>setImmediate(r));assert.match(d.querySelector('#pump-card-1 .pump-feedback').textContent,/Desligamento confirmado/);
 handlers.estado_sistema({...initial,pumps:[true,false,false]});assert.equal(d.querySelector('#pump-card-1').dataset.state,'on');assert.match(d.querySelector('.operating-bar').textContent,/SOIL_WET/);handlers.disconnect();assert.equal(d.querySelector('#pump-card-1').dataset.state,'unknown');assert.equal(d.querySelectorAll('.pump-start').length,3);assert.ok(d.querySelector('#emergency-stop'));assert.match(d.querySelector('.operating-bar').textContent,/não confirmados/);
});
test('integração HTTP/telemetria/histórico: MANUAL, três bombas, segurança, scheduler e emergência',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-manual-'));let now=0,board;const password=crypto.randomBytes(20).toString('hex')+'Q!';Object.assign(process.env,{DB_MODE:'memory',SIMULATE:'true',ADMIN_USER:'manual_master',ADMIN_PASSWORD:password,SESSION_SECRET:crypto.randomBytes(32).toString('hex'),WEATHER_OFFLINE:'true'});
 const cfg={...require('../src/config').config(),settingsFile:path.join(dir,'settings.json'),scheduleJournalDir:path.join(dir,'occurrences'),reservoirMonitorMode:'off'};
 const instance=await require('../server').createApplication({config:cfg,deviceOptions:{transportFactory:receive=>{board=new SimulatedBoard(receive,{clock:()=>now,automatic:false});return {write:line=>board.write(line),close:()=>board.close()};}}});t.after(async()=>{await instance.close();fs.rmSync(dir,{recursive:true,force:true});});const app=instance.app,master=request.agent(app),client=request.agent(app);
 const login=async(a,user,pass)=>{const c=(await a.get('/api/auth/csrf')).body.csrfToken;return a.post('/api/login').set('X-CSRF-Token',c).send({user,pass});};const signed=await login(master,process.env.ADMIN_USER,password),csrf=signed.body.csrfToken;
 const post=(url,body)=>master.post(url).set('X-CSRF-Token',csrf).send(body);
 const healthy=()=>{board.river=80;board.well=50;board.box=60;board.soil=10;board.faults={};board.control.heartbeat(now);board.tick();board.telemetry();};now=6000;healthy();await instance.device.drain();
 await t.test('MASTER ativa MANUAL e cada bomba liga/desliga com ACK e histórico',async()=>{
  assert.equal((await post('/api/modo',{mode:'MANUAL'})).status,200);
  for(let id=1;id<=3;id++){now+=31000;healthy();let r=await post('/api/bombas/'+id,{on:true,ms:10000});assert.equal(r.status,200,r.body.mensagem);assert.equal(r.body.ack.pumps[id-1],true);now+=100;healthy();r=await post('/api/bombas/'+id,{on:false});assert.equal(r.status,200,r.body.mensagem);assert.equal(r.body.ack.pumps[id-1],false);board.telemetry();await instance.device.drain();const current=(await master.get('/api/estado')).body;assert.equal(current.modo,'MANUAL');assert.equal(current.pumps[id-1],false);assert.equal(current.temperatura,29.5);assert.equal(current.boias.length,5);}
  assert.ok(instance.store.actions.filter(a=>a.origem==='manual').length>=3);
 });
 await t.test('MANUAL HTTP liga tres simultaneamente com duracao opcional e confirma os tres OFF',async()=>{
  now+=31000;healthy();await post('/api/modo',{mode:'MANUAL'});
  const replies=await Promise.all([1,2,3].map(id=>post('/api/bombas/'+id,{on:true})));
  for(const r of replies)assert.equal(r.status,200,r.body.mensagem);
  assert.deepEqual(instance.device.snapshot().pumps,[true,true,true]);assert.equal(instance.device.snapshot().alertas&128,0);
  for(const id of [1,2,3]){const r=await post('/api/bombas/'+id,{on:false});assert.equal(r.status,200);assert.equal(r.body.ack.pumps[id-1],false);}
  assert.deepEqual(instance.device.snapshot().pumps,[false,false,false]);assert.equal(instance.device.snapshot().modo,'MANUAL');
 });
 await t.test('MANUAL virtual nao bloqueia por solo, origem ou sensores; desligamento continua confirmado',async()=>{
  now+=31000;healthy();board.soil=100;board.box=0;board.faults.dht=true;board.telemetry();const r=await post('/api/bombas/3',{on:true});assert.equal(r.status,200);assert.equal(r.body.ack.pumps[2],true);assert.equal((await post('/api/bombas/3',{on:false})).status,200);healthy();
 });
 await t.test('agendamento concluído restaura AUTO; parada manual impede retomada',async()=>{
  await instance.store.saveProfiles(1,[{nome:'Agendamento',limite:25,selecionado:true}]);
  const profile=instance.store.profiles[0];
  for(const interrupted of [false,true]){
   now+=31000;healthy();board.soil=30;board.telemetry();
   await post('/api/modo',{mode:'AUTO'});
   await instance.store.saveSchedule(1,{hora:interrupted?'18:32':'18:31',duracao:1,ativo:true,diasMes:[9],perfilPlantaId:profile.id});
   board.soil=10;board.telemetry();
   await instance.device.scheduler.tick(new Date(interrupted?'2026-12-09T21:32:00Z':'2026-12-09T21:31:00Z'));
   assert.equal(board.control.pumps[2],true);assert.equal(board.control.mode,'MANUAL');
   if(interrupted)await post('/api/bombas/3',{on:false});
   now+=60000;healthy();board.soil=30;board.telemetry();await instance.device.drain();await instance.device.tick();
   assert.equal(board.control.mode,interrupted?'MANUAL':'AUTO');
   assert.deepEqual(board.control.pumps,[false,false,false]);
   await post('/api/modo',{mode:'MANUAL'});
  }
 });
 await t.test('agendamento durante MANUAL é consumido bloqueado e não muda limiares',async()=>{
  await instance.store.saveProfiles(1,[{nome:'Teste manual',limite:55,selecionado:true}]);await instance.store.saveSchedule(1,{hora:'18:30',duracao:1,ativo:true,diasMes:[9],perfilPlantaId:instance.store.profiles[0].id});const before=board.control.wet;
  await instance.device.scheduler.tick(new Date('2026-12-09T21:30:00Z'));assert.equal(board.control.mode,'MANUAL');assert.deepEqual(board.control.pumps,[false,false,false]);assert.equal(board.control.wet,before);assert.ok(instance.store.actions.some(a=>a.status==='bloqueada'&&/MANUAL/.test(a.motivo||a.reason||''))||instance.store.events.some(e=>/MANUAL/.test(e.mensagem)));
 });
 await t.test('ACK atrasado: OFF vence B02 ainda não enviada, sem interromper bytes em voo',async()=>{
  now+=31000;healthy();const original=board.receive;let held=null,holding=true;
  board.receive=line=>{const m=decode(line).data;if(holding&&m.type==='ack'&&m.pumps[0]===true){held=line;return;}original(line);};
  try{const first=instance.device.pumpId(1,true,10000,{userId:1});for(let i=0;i<40&&!held;i++)await new Promise(r=>setTimeout(r,5));assert.ok(held,'ACK virtual não capturado');
   const second=instance.device.pumpId(2,true,10000,{userId:1}),cancelled=assert.rejects(second,e=>e.status===409);const stop=instance.device.pumpId(1,false,0,{userId:1});holding=false;original(held);await Promise.all([first,stop,cancelled]);assert.deepEqual(board.control.pumps,[false,false,false]);assert.equal(board.control.requested[1],false);
  }finally{board.receive=original;}board.telemetry();await instance.device.drain();
 });
 await t.test('reinício de controlador descarta AUTO e não restaura demanda anterior',async()=>{
  await post('/api/modo',{mode:'AUTO'});const replacement=new SimulatedBoard(line=>instance.device.link.receive(line),{clock:()=>now,automatic:false});board.close();board=replacement;now+=6000;healthy();await instance.device.tick();assert.equal(board.control.mode,'MANUAL');assert.deepEqual(board.control.pumps,[false,false,false]);assert.equal(instance.device.snapshot().operacaoPreparada,true);
 });
 await t.test('perda de heartbeat e reset não retomam AUTO; MASTER pode retomá-lo explicitamente',async()=>{
  now+=31000;healthy();await post('/api/bombas/3',{on:true,ms:4000});now+=limits.heartbeat+1;board.tick();board.telemetry();assert.equal(board.control.mode,'MANUAL');assert.equal(board.control.pumps[2],true);await post('/api/bombas/3',{on:false});
  instance.device.link.reset('Falha virtual');let r=await post('/api/bombas/3',{on:true,ms:4000});assert.equal(r.status,503);board.telemetry();await post('/api/modo',{mode:'AUTO'});assert.equal(board.control.mode,'AUTO');await post('/api/modo',{mode:'MANUAL'});assert.equal(board.control.mode,'MANUAL');
 });
 await t.test('parada de emergência confirma OFF e bloqueia ON até AUTO explícito',async()=>{
  now+=31000;healthy();await post('/api/bombas/1',{on:true,ms:10000});let r=await post('/api/parada-emergencia',{});assert.equal(r.status,200);assert.deepEqual(r.body.ack.pumps,[false,false,false]);r=await post('/api/bombas/2',{on:true,ms:1000});assert.equal(r.status,409);assert.match(r.body.mensagem,/emergência/);await post('/api/modo',{mode:'AUTO'});assert.equal(instance.device.snapshot().emergency,false);await post('/api/modo',{mode:'MANUAL'});
 });
 await t.test('CLIENTE/anônimo/CSRF não ganham comandos; observador mantém seu isolamento',async()=>{
  const pass=crypto.randomBytes(20).toString('hex')+'Q!';await post('/api/usuarios',{usuario:'manual_client',nome:'Teste',senha:pass,nivel:'cliente',ativo:true,plano:'basico'});const c=await login(client,'manual_client',pass);
  for(const url of ['/api/modo','/api/bombas/1','/api/parada-emergencia','/api/reservatorios/conexao']){assert.equal((await request(app).post(url).send({})).status,401);assert.equal((await client.post(url).set('X-CSRF-Token',c.body.csrfToken).send({})).status,403);assert.equal((await master.post(url).send({})).status,403);}
  const dto=(await master.get('/api/reservatorios')).body;assert.equal(dto.river.percent,50);assert.equal(dto.observer.selected,false);assert.equal(instance.observer.transport.port,null);
 });
});
