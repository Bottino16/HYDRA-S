const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const wait=()=>new Promise(r=>setTimeout(r,20));
async function fixture(t,master=true){
 const dom=new JSDOM('<main><section id="overview-section"></section></main>',{url:'http://localhost:3000/arthur.html',runScripts:'outside-only'});t.after(()=>dom.window.close());const w=dom.window,events={},calls=[];let resolve;
 const state={connected:true,simulate:true,modo:'MANUAL',rio:0,poco:20,caixa:75,solo:0,boias:[false,true,false,true,false],pumps:[false,false,false],alertas:0};
 const originalLegacy=new w.DOMParser().parseFromString(fs.readFileSync('public/arthur.html','utf8'),'text/html').querySelector('.legacy-manual');const legacy=w.document.importNode(originalLegacy,true);w.document.querySelector('#overview-section').append(legacy);let legacyEvents=0;legacy.querySelector('#tempo-manual').addEventListener('input',()=>legacyEvents++);
 w.sdaReady=Promise.resolve({usuario:{nivel:master?'master':'cliente'},simulate:true});w.sdaSocket={on:(n,fn)=>events[n]=fn};w.confirm=()=>true;
 w.sdaRequest=async(url,options)=>{calls.push({url,options});return url==='/api/estado'?{ok:true,json:async()=>state}:new Promise(r=>resolve=r);};w.eval(fs.readFileSync('public/digital-twin.js','utf8'));w.eval(fs.readFileSync('public/maquete.js','utf8'));await wait();return {w,d:w.document,events,state,calls,legacy,legacyEvents:()=>legacyEvents,answer:r=>resolve(r)};
}
test('Water Experience: quatro cenários distintos, canteiros estáticos e cinco boias preservadas',async t=>{
 const f=await fixture(t);assert.deepEqual([...f.d.querySelectorAll('.reservoir-scene')].map(n=>n.dataset.scene),['river','well','elevated','farm']);assert.equal(f.d.querySelectorAll('.float-pill').length,5);assert.equal(f.d.querySelectorAll('#hydra-dt-crop-rows use').length,30);
 assert.equal(f.d.querySelector('#circuit-level-0').textContent,'0%');assert.equal(f.d.querySelector('[data-reservoir="2"] .vessel-fill').style.height,'75%');assert.equal(f.d.querySelector('.soil-relative-fill').style.width,'0%');
 const crop=f.d.querySelector('#hydra-dt-crop-rows').outerHTML;f.events.estado_sistema({...f.state,solo:91});assert.equal(f.d.querySelector('.soil-relative-fill').style.width,'91%');assert.equal(f.d.querySelector('#hydra-dt-crop-rows').outerHTML,crop);assert.match(f.d.querySelector('.circuit-footnote').textContent,/sem indicar saúde ou crescimento medidos/);
 f.events.estado_sistema({...f.state,solo:null,poco:null});assert.equal(f.d.querySelector('#circuit-level-1').textContent,'Sem dados');assert.equal(f.d.querySelector('#circuit-level-3').textContent,'Sem dados');assert.equal(f.d.querySelector('.soil-relative-fill').style.width,'0%');assert.equal(f.d.querySelector('[data-reservoir="3"]').dataset.known,'false');
});
test('Water Experience: controles únicos integrados; saídas dependem da telemetria',async t=>{
 const f=await fixture(t);const links=[...f.d.querySelectorAll('.circuit-pump')];assert.equal(links.length,3);assert.equal(f.d.querySelectorAll('.water-experience .pump-start,.water-experience .pump-stop').length,6);
 for(let i=0;i<3;i++){assert.equal(links[i].id,'pump-card-'+(i+1));assert.equal(links[i].tagName,'ARTICLE');assert.equal(links[i].querySelectorAll('.pump-start,.pump-stop').length,2);}
 await wait();assert.equal(f.calls.length,1);assert.ok([...f.d.querySelectorAll('.circuit-confirmed-state')].every(n=>n.textContent==='Desligada · confirmada'));
 const control=f.d.querySelector('#pump-card-3 .pump-start');control.click();assert.equal(f.d.getElementById('pump-card-3').getAttribute('aria-busy'),'true');assert.equal(f.d.querySelector('[data-pump="3"]').dataset.state,'off');assert.equal(f.d.querySelector('[data-pump="3"] .circuit-pending').textContent,'Pedido pendente');
 f.answer({ok:true,json:async()=>({ack:{pumps:[false,false,true]}})});await wait();assert.equal(f.d.querySelector('[data-pump="3"]').dataset.state,'off');f.events.estado_sistema({...f.state,pumps:[false,null,true]});assert.equal(f.d.querySelector('[data-pump="3"]').dataset.state,'on');assert.equal(f.d.querySelector('[data-pump="2"] .circuit-confirmed-state').textContent,'Sem dados');
 f.events.disconnect();assert.ok([...f.d.querySelectorAll('.circuit-confirmed-state')].every(n=>n.textContent==='Sem dados'));
});
test('Water Experience: erro continua no controle e CLIENTE não ganha operação',async t=>{
 const f=await fixture(t);f.d.querySelector('#pump-card-1 .pump-start').click();f.answer({ok:false,json:async()=>({mensagem:'Sensor inválido <img src=x>'})});await wait();assert.equal(f.d.querySelector('#pump-card-1 .pump-feedback').dataset.state,'error');assert.equal(f.d.querySelector('.circuit-link').dataset.state,'off');assert.equal(f.d.querySelector('#pump-card-1 .pump-feedback img'),null);
 const client=await fixture(t,false);assert.ok([...client.d.querySelectorAll('.pump-actions button')].every(n=>n.disabled));client.d.querySelector('.circuit-pump').click();await wait();assert.equal(client.calls.length,1);
 const css=fs.readFileSync('public/water-experience.css','utf8');assert.ok(css.includes('prefers-reduced-motion:reduce'));assert.ok(css.includes('aria-busy=true'));assert.ok(css.includes('pump-feedback[data-state=error]'));
});

 test('V4.1: módulos mantêm identificação, função e percurso correto sem novos comandos',async t=>{
 const f=await fixture(t);const links=[...f.d.querySelectorAll('.circuit-pump')];
 assert.deepEqual(links.map(n=>n.querySelector('.circuit-module-id').textContent),['B01','B02','B03']);
 assert.deepEqual(links.map(n=>n.querySelector('.circuit-function').textContent),['Captação','Transferência','Irrigação']);
 assert.deepEqual(links.map(n=>n.querySelector('.circuit-pump-route').textContent),['Rio → Poço','Poço → Caixa','Caixa → Plantação']);
 for(const link of links)link.click();await wait();assert.equal(f.calls.length,1);
 f.events.estado_sistema({...f.state,pumps:[true,false,null]});
 assert.deepEqual(links.map(n=>n.querySelector('.circuit-confirmed-state').textContent),['Ligada · confirmada','Desligada · confirmada','Sem dados']);
 });

test('Unificação: três cartões reais, sem grade inferior ou atalhos; legado só converte duração',async t=>{
 const f=await fixture(t);assert.equal(f.d.querySelectorAll('.pump-card').length,3);assert.equal(f.d.querySelectorAll('.water-experience .pump-card').length,3);assert.equal(f.d.querySelector('.pump-grid'),null);assert.equal(f.d.querySelector('#pump-operation'),null);assert.equal(f.d.querySelectorAll('.circuit-pump a,.circuit-shortcut-label').length,0);assert.equal(f.d.querySelectorAll('.pump-start,.pump-stop').length,6);assert.equal(f.d.querySelector('#pump-card-3 .legacy-manual'),f.legacy);assert.equal(f.d.querySelectorAll('.legacy-manual').length,1);assert.equal(f.legacy.open,false);assert.equal(f.d.querySelectorAll('[onclick="regarManual()"],[onclick="pararRega()"]').length,0);
 const input=f.d.querySelector('#tempo-manual');input.value='3';f.legacy.querySelector('button').click();f.d.querySelector('#pump-card-3 .pump-start').click();assert.equal(f.calls.length,1);assert.match(f.d.querySelector('#pump-card-3 .pump-feedback').textContent,/Duração inválida/);input.value='0.05';input.dispatchEvent(new f.w.Event('input'));assert.equal(f.legacyEvents(),1);f.legacy.querySelector('button').click();assert.equal(f.d.querySelector('#pump-card-3 label input').value,'3');assert.equal(f.calls.length,1);
 f.d.querySelector('#pump-card-3 .pump-start').click();f.d.querySelector('#pump-card-3 .pump-start').click();assert.equal(f.calls.length,2);assert.equal(f.calls.at(-1).url,'/api/bombas/3');assert.deepEqual(JSON.parse(f.calls.at(-1).options.body),{on:true,ms:3000});f.answer({ok:false,json:async()=>({mensagem:'Trava preservada'})});await wait();assert.match(f.d.querySelector('#pump-card-3 .pump-feedback').textContent,/Trava preservada/);
});
test('Unificação: modo mantém payload e confirmação; CLIENTE não converte nem comanda',async t=>{
 const f=await fixture(t);const mode=f.d.querySelector('.mode-switch button');mode.click();assert.equal(f.calls.at(-1).url,'/api/modo');assert.deepEqual(JSON.parse(f.calls.at(-1).options.body),{mode:'AUTO'});f.answer({ok:true});await wait();assert.match(f.d.querySelector('.operating-bar .pump-feedback').textContent,/confirmado/);
 const client=await fixture(t,false);const convert=client.legacy.querySelector('button');assert.equal(convert.disabled,true);convert.click();assert.equal(client.calls.length,1);assert.ok([...client.d.querySelectorAll('.pump-start,.pump-stop,.mode-switch button')].every(b=>b.disabled));
});

test('DT-1: cena única sem colunas V6, com boias e controles preservados',async t=>{
 const f=await fixture(t),track=f.d.querySelector('.circuit-track');
 assert.equal(f.d.querySelector('.flow-station,.flow-destination'),null);
 assert.deepEqual([...track.children].map(n=>n.dataset.reservoir),['0','1','2','3']);
 assert.deepEqual([...f.d.querySelector('.dt-pump-deck').children].map(n=>n.dataset.pump||n.id),['1','2','3','pump-diagnosis']);
 assert.equal(f.d.querySelectorAll('.dt-scene').length,3);assert.equal(f.d.querySelectorAll('.scene-landscape,.farm-art').length,0);
 assert.equal(f.d.querySelectorAll('.pump-actions button').length,6);
 assert.equal(f.d.querySelector('#pump-card-3 .legacy-manual'),f.legacy);
 assert.equal(f.d.querySelector('.pump-grid,#pump-operation'),null);
 assert.equal(f.calls.length,1);
 f.d.querySelector('#pump-card-2 input').value='7';f.events.estado_sistema({...f.state,pumps:[false,true,false]});
 assert.equal(f.d.querySelector('#pump-card-2 input').value,'7');
 assert.equal(f.d.querySelector('#pump-card-2 .circuit-confirmed-state').textContent,'Ligada · confirmada');
 const html=fs.readFileSync('public/arthur.html','utf8');assert.ok(!html.includes('/overview-v6.css'));assert.ok(html.includes('/overview-v41.css'));
});


test('DT-1: três composições espelham somente leituras validadas e confirmação existente',async t=>{
 const f=await fixture(t),slots=[...f.d.querySelectorAll('[data-dt-level]')];
 for(const slot of slots){const value=[0,20,75,0][Number(slot.dataset.dtLevel)];assert.ok(slot.textContent.includes(value+'%'));}
 const crop=f.d.querySelector('#hydra-dt-crop-rows').outerHTML;
 f.d.querySelector('#pump-card-2 .pump-start').click();assert.ok([...f.d.querySelectorAll('[data-scene-pump="2"]')].every(n=>n.dataset.state==='off'));
 f.answer({ok:true,json:async()=>({ack:{pumps:[false,true,false]}})});await wait();assert.ok([...f.d.querySelectorAll('[data-scene-pump="2"]')].every(n=>n.dataset.state==='off'));
 f.events.estado_sistema({...f.state,pumps:[false,true,false],rio:null,poco:NaN,caixa:101,solo:-1});
 assert.ok(slots.every(n=>n.textContent.includes('Sem dados')));assert.ok([...f.d.querySelectorAll('[data-scene-pump="2"]')].every(n=>n.dataset.state==='on'));
 assert.equal(f.d.querySelector('#hydra-dt-crop-rows').outerHTML,crop);
 f.events.disconnect();assert.ok([...f.d.querySelectorAll('[data-scene-pump]')].every(n=>n.dataset.state==='unknown'));
 assert.equal(f.d.querySelector('#preview-state'),null);assert.ok(!f.d.querySelector('.digital-twin').textContent.includes('confirmação ilustrativa'));
 const ids=[...f.d.querySelectorAll('[id]')].map(n=>n.id);assert.equal(new Set(ids).size,ids.length);
});

test('DT-1: geometria e posicionamento das ilustrações aprovadas não são reinterpretados',()=>{
 const prototype=fs.readFileSync('docs/prototipos/digital-twin-premium/prototype.js','utf8'),production=fs.readFileSync('public/digital-twin.js','utf8');
 const paths=s=>[...s.matchAll(/<path d="([^"]+)"/g)].map(m=>m[1]);
 const transforms=s=>[...s.matchAll(/<use href="#[^"]+" transform="([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual(paths(production),paths(prototype));assert.deepEqual(transforms(production),transforms(prototype));
 assert.ok(paths(production).length>20);assert.ok(!/addEventListener|sdaRequest|fetch\(|WebSocket|preview-state|confirmação ilustrativa/.test(production));
});

test('Níveis DT: atualização, zero, ausência e vencimento preservam o contrato nas três composições',async t=>{
 const f=await fixture(t);
 const values=()=>[...f.d.querySelectorAll('[data-dt-level]')].map(n=>({index:Number(n.dataset.dtLevel),text:n.textContent}));
 f.events.estado_sistema({...f.state,rio:91,poco:47,caixa:0,solo:12});
 for(const slot of values())assert.ok(slot.text.includes([91,47,0,12][slot.index]+'%'));
 f.events.estado_sistema({...f.state,connected:false,rio:91,poco:47,caixa:0,solo:12});
 assert.ok(values().every(n=>n.text.includes('Sem dados')));assert.match(f.d.querySelector('#controller-connection').textContent,/desconectado/);
 f.events.estado_sistema({...f.state,rio:null,poco:undefined,caixa:NaN,solo:null});
 assert.ok(values().every(n=>n.text.includes('Sem dados')));
 f.events.estado_sistema({...f.state,rio:0,poco:0,caixa:0,solo:0});
 assert.ok(values().every(n=>n.text.includes('0%')));assert.match(f.d.querySelector('#controller-connection').textContent,/SIMULAÇÃO conectada/);
 f.events.disconnect();assert.ok(values().every(n=>n.text.includes('Sem dados')));
});

test('DEMO-1: controles MASTER, estados recebidos, fluxo e água vinculados à telemetria',async t=>{
 const f=await fixture(t);f.events.estado_sistema({...f.state,demo:{state:'idle',message:'Pronto'}});const controls=[...f.d.querySelectorAll('.simulation-demo-actions button')];assert.equal(controls.length,5);assert.equal(controls[0].disabled,false);controls[0].click();assert.equal(f.calls.at(-1).url,'/api/simulacao');assert.deepEqual(JSON.parse(f.calls.at(-1).options.body),{demo:'start'});f.answer({ok:true,json:async()=>({demo:{message:'Preparado'}})});await wait();
 f.events.estado_sistema({...f.state,pumps:[false,false,true],demo:{state:'running',message:'Irrigando'}});for(const svg of f.d.querySelectorAll('.dt-scene')){assert.deepEqual([...svg.querySelectorAll('.pipe-core path')].map(n=>n.dataset.state),['off','off','on']);assert.equal(svg.querySelector('.dt-irrigation').dataset.state,'on');}const rect=f.d.querySelector('#hydra-dt-tower-art-demo-clip rect');assert.ok(Number(rect.getAttribute('height'))>0);f.events.estado_sistema({...f.state,caixa:0,demo:{state:'paused',message:'Pausada'}});assert.equal(rect.getAttribute('height'),'0');assert.equal(f.d.querySelector('.dt-irrigation').dataset.state,'off');f.events.disconnect();assert.equal(f.d.querySelector('.dt-irrigation').dataset.state,'unknown');assert.match(f.d.querySelector('.simulation-demo strong').textContent,/SEM DADOS/);
 const client=await fixture(t,false);assert.equal(client.d.querySelector('.simulation-demo-actions'),null);assert.ok(client.d.querySelector('.simulation-demo strong'));
});

test('Diagnóstico: quarto módulo informativo, telemetria completa e zero legítimo',async t=>{
 const f=await fixture(t),card=f.d.getElementById('pump-diagnosis');
 assert.equal(card.parentElement.className,'dt-pump-deck with-diagnosis');assert.equal(card.previousElementSibling.dataset.pump,'3');
 assert.equal(card.querySelector('button,input,a'),null);assert.equal(f.calls.length,1);
 f.events.estado_sistema({...f.state,temperatura:0,umidade_ar:0});
 assert.equal(card.dataset.state,'available');assert.match(card.textContent,/Sem alertas reportados/);assert.match(card.textContent,/0\/3 ligadas/);assert.match(card.textContent,/não comprova vazão/);
 assert.equal(f.d.querySelectorAll('.pump-actions button').length,6);assert.ok(f.d.getElementById('controller-alerts'));
});

test('Diagnóstico: desconexão, dados ausentes e inválidos nunca confirmam normalidade',async t=>{
 const f=await fixture(t),card=f.d.getElementById('pump-diagnosis'),complete={...f.state,temperatura:25,umidade_ar:60};
 for(const change of [{solo:null},{solo:NaN},{solo:'0'},{caixa:101},{temperatura:undefined},{umidade_ar:-1},{boias:[true]},{pumps:[false,null,false]},{alertas:null},{alertas:512},{modo:null}]){
  f.events.estado_sistema({...complete,...change});assert.equal(card.dataset.state,'unknown');assert.match(card.textContent,/Estado não confirmado/);
 }
 f.events.estado_sistema({...complete,connected:false});assert.equal(card.dataset.state,'unknown');assert.match(card.textContent,/Sem dados recentes/);assert.ok(!card.textContent.includes('0/3 ligadas'));
 f.events.disconnect();assert.equal(card.dataset.state,'unknown');assert.match(card.textContent,/Aguardando telemetria/);
});

test('Diagnóstico: alertas globais, contradições e ausência de inferências por percentuais',async t=>{
 const f=await fixture(t),card=f.d.getElementById('pump-diagnosis'),complete={...f.state,temperatura:25,umidade_ar:60};
 for(const [mask,label]of [[1,'Rio sem água'],[2,'Poço abaixo'],[4,'Caixa abaixo'],[8,'Falha de sensor'],[16,'Comando bloqueado'],[32,'Heartbeat perdido'],[64,'Limite de ciclo'],[128,'Comando em fila'],[256,'Retenção de partida'],[511,'Comando bloqueado']]){
  f.events.estado_sistema({...complete,alertas:mask});assert.notEqual(card.dataset.state,'available');assert.match(card.textContent,new RegExp(label));assert.match(card.textContent,/globais/);
 }
 f.events.estado_sistema({...complete,boias:[true,false,true,true,false]});assert.equal(card.dataset.state,'critical');assert.match(card.textContent,/Boias contraditórias/);
 f.events.estado_sistema({...complete,solo:100,caixa:0});assert.equal(card.dataset.state,'available');assert.ok(!card.textContent.includes('Solo acima'));assert.ok(!card.textContent.includes('Caixa abaixo'));
 assert.equal(f.calls.length,1);
});

test('Diagnóstico: mesma informação para CLIENTE sem ganhar comandos, sem HTML externo',async t=>{
 const f=await fixture(t,false),card=f.d.getElementById('pump-diagnosis');
 f.events.estado_sistema({...f.state,temperatura:25,umidade_ar:60,modo:'<img src=x onerror=alert(1)>',alertas:'<svg>'});
 assert.equal(card.querySelector('img,script'),null);assert.equal(card.querySelectorAll('svg').length,1);assert.equal(card.querySelector('svg').getAttribute('aria-hidden'),'true');assert.equal(card.dataset.state,'unknown');
 assert.ok([...f.d.querySelectorAll('.pump-actions button,.mode-switch button')].every(b=>b.disabled));assert.equal(f.calls.length,1);
});

test('Central V2: ícones técnicos, detalhes nativos e alerta sempre fora da área recolhida',async t=>{
 const f=await fixture(t),card=f.d.getElementById('pump-diagnosis'),details=card.querySelector('details');
 assert.equal(f.d.querySelectorAll('.operation-icon').length,4);assert.equal(details.open,false);
 assert.ok(details.querySelector('.diagnosis-facts'));assert.ok(details.querySelector('.diagnosis-guide'));
 assert.equal(card.querySelector('.diagnosis-status').closest('details'),null);assert.equal(card.querySelector('.diagnosis-message').closest('details'),null);
 f.events.estado_sistema({...f.state,alertas:8});assert.match(card.querySelector('.diagnosis-status').textContent,/Falha de sensor/);assert.equal(details.open,false);
 details.querySelector('summary').click();assert.equal(details.open,true);f.events.estado_sistema({...f.state,temperatura:25,umidade_ar:60});assert.equal(details.open,true);
 assert.equal(f.calls.length,1);assert.equal(f.d.querySelectorAll('.pump-start,.pump-stop').length,6);assert.equal(f.d.querySelectorAll('.legacy-manual').length,1);
});

test('Acabamento: ícones isolados da grade legada e controles únicos em grupos próprios',async t=>{
 const f=await fixture(t);
 for(const card of f.d.querySelectorAll('.pump-card')){
  assert.equal(card.querySelector(':scope > svg'),null,'SVG direto recebe posicionamento antigo da maquete');
  assert.equal(card.querySelectorAll('.operation-header > svg').length,1);
  const identity=card.querySelector('.operation-identity');assert.ok(identity.querySelector('.circuit-module-id'));assert.ok(identity.querySelector('.circuit-function'));assert.ok(identity.querySelector('.circuit-pump-route'));
  assert.ok(card.querySelector('.operation-state .circuit-confirmed-state'));assert.ok(card.querySelector('.operation-state .circuit-pending'));
  assert.equal(card.querySelectorAll('.operation-controls input').length,1);assert.equal(card.querySelectorAll('.operation-controls button').length,2);
  assert.ok(card.querySelector('.operation-footer .pump-feedback'));
 }
 const diagnosis=f.d.getElementById('pump-diagnosis');assert.equal(diagnosis.querySelectorAll('.operation-header').length,1);
 assert.equal(diagnosis.querySelectorAll('.diagnosis-summary > div').length,2);assert.equal(diagnosis.querySelectorAll('details .diagnosis-facts > div').length,2);
 assert.ok(diagnosis.querySelector('.diagnosis-summary').textContent.includes('Controlador'));assert.ok(diagnosis.querySelector('.diagnosis-summary').textContent.includes('Saídas'));
 assert.equal(f.calls.length,1);
});

test('Acabamento: avançado mantém estado e valor; feedback de comando fica no mesmo nó',async t=>{
 const f=await fixture(t),card=f.d.getElementById('pump-card-3'),feedback=card.querySelector('.pump-feedback'),advanced=card.querySelector('.legacy-manual');
 advanced.querySelector('summary').click();assert.equal(advanced.open,true);advanced.querySelector('#tempo-manual').value='0.05';
 f.events.estado_sistema({...f.state,alertas:16});assert.equal(advanced.open,true);assert.equal(advanced.querySelector('#tempo-manual').value,'0.05');
 card.querySelector('.pump-start').click();assert.equal(card.querySelector('.pump-feedback'),feedback);assert.equal(feedback.dataset.state,'pending');assert.equal(card.getAttribute('aria-busy'),'true');
 assert.equal(card.querySelector('.circuit-confirmed-state').textContent,'Desligada · confirmada');
 f.answer({ok:false,json:async()=>({mensagem:'Comando bloqueado pelo controlador'})});await wait();assert.equal(feedback.dataset.state,'error');assert.equal(feedback.textContent,'Comando bloqueado pelo controlador');
 assert.equal(f.calls.filter(c=>c.url==='/api/bombas/3').length,1);assert.equal(advanced.open,true);
});

test('Acabamento: cascata real mantém ícone de 40px e grupos em fluxo, sem grid legado',async t=>{
 const f=await fixture(t),html=fs.readFileSync('public/arthur.html','utf8');
 const parsed=new f.w.DOMParser().parseFromString(html,'text/html');
 for(const link of parsed.querySelectorAll('link[rel=stylesheet]')){
  const href=link.getAttribute('href');if(!href.startsWith('/')||!href.endsWith('.css'))continue;
  const style=f.d.createElement('style');style.textContent=fs.readFileSync('public'+href,'utf8');f.d.head.append(style);
 }
 for(const card of f.d.querySelectorAll('.pump-card')){
  assert.equal(f.w.getComputedStyle(card).display,'flex');const header=card.querySelector('.operation-header'),icon=header.querySelector('svg');
  assert.equal(f.w.getComputedStyle(header).display,'flex');assert.equal(f.w.getComputedStyle(icon).width,'40px');assert.equal(f.w.getComputedStyle(icon).height,'40px');assert.equal(f.w.getComputedStyle(icon).position,'static');
  assert.equal(f.w.getComputedStyle(card.querySelector('.circuit-module-id')).position,'static');
  assert.equal(f.w.getComputedStyle(card.querySelector('.operation-controls>label')).display,'flex');
 }
 assert.equal(f.w.getComputedStyle(f.d.querySelector('#pump-diagnosis')).display,'flex');
});
