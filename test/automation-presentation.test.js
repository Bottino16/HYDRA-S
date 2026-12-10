const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {JSDOM}=require('jsdom');
const dir=path.resolve('docs/prototipos/aut2e');
const {view,mount,notices}=require('../docs/prototipos/aut2e/presentation');
const base={session:'0000000100000001',phase:'SUSPENSION_CONFIRMED',confirmed:'SUSPENDED',desired:'SUSPENDED',mode:'MANUAL',pumps:[false,false,false],commands:[]};
function page(){const dom=new JSDOM(fs.readFileSync(path.join(dir,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://isolated.invalid/'});return dom;}
function preview(){const dom=page(),win=dom.window;const calls=[];
 for(const key of ['fetch','WebSocket','XMLHttpRequest','EventSource','sdaRequest'])win[key]=()=>{calls.push(key);throw new Error('Rede proibida');};
 win.eval(fs.readFileSync(path.join(dir,'presentation.js'),'utf8'));win.eval(fs.readFileSync(path.join(dir,'preview.js'),'utf8'));return {dom,win,calls};
}
test('estados pendentes e desconhecidos nunca são apresentados como operação concluída',()=>{
 for(const phase of ['SUSPENSION_REQUESTED','SUSPENSION_WAITING','RESUME_REQUESTED','RESUME_WAITING','SUSPENSION_UNKNOWN','RESUME_UNKNOWN']){
  const v=view({...base,phase,confirmed:'UNKNOWN',pumps:[null,null,null]},{role:'master'});
  assert.notEqual(v.tone,'success');assert.deepEqual(v.pumps,[null,null,null]);assert.equal(v.confirmed,'Não confirmada');
 }
});
test('AUTO só é apresentado liberado com estado coerente',()=>{
 assert.equal(view({...base,phase:'RESUME_CONFIRMED',confirmed:'ENABLED',mode:'AUTO'}).title,'Automação ativa');
 assert.equal(view({...base,phase:'RESUME_CONFIRMED'}).title,'Estado desconhecido');
 assert.deepEqual(view({...base,phase:'RESUME_CONFIRMED'}).pumps,[null,null,null]);
});
test('suspensão global confirmada não pode afirmar OFF quando uma saída está ON',()=>{
 const v=view({...base,pumps:[false,false,true]});assert.equal(v.title,'Política inconsistente');assert.equal(v.pumps[2],true);
});
test('ausência, valor inválido, desconexão e histórico não são OFF',()=>{
 for(const snapshot of [null,{},{...base,pumps:[false]},{...base,phase:'STATE_UNKNOWN',pumps:[null,null,null],lastKnown:{pumps:[false,false,false]}},{...base,phase:'CONTROLLER_UNAVAILABLE'},{...base,pumps:[null,undefined,'false']}]){
  assert.deepEqual(view(snapshot).pumps,[null,null,null]);
 }
});
test('recusa e incompatibilidade são distintas de sucesso',()=>{
 assert.equal(view({...base,commands:[{status:'REFUSED',reason:'SOIL_WET'}]}).title,'Comando recusado');
 const incompatible=view(base,{compatibility:{supported:false}});assert.equal(incompatible.title,'Controlador incompatível');assert.deepEqual(incompatible.pumps,[null,null,null]);
});
test('três cartões de leitura, ações futuras sempre indisponíveis em ambos os papéis',()=>{
 for(const role of ['master','cliente']){
  const dom=page(),root=dom.window.document.getElementById('automation');mount(root,base,{role});
  assert.equal(root.querySelectorAll('.pump-reading').length,3);assert.equal(root.querySelectorAll('button').length,2);
  for(const b of root.querySelectorAll('button')){assert.equal(b.disabled,true);assert.equal(b.type,'button');assert.ok(dom.window.document.getElementById(b.getAttribute('aria-describedby')));}
  assert.equal(root.querySelectorAll('input').length,0);assert.doesNotMatch(root.textContent,/Ligar bomba|Desligar bomba/);dom.window.close();
 }
});
test('texto malicioso é tratado como texto, sem XSS',()=>{
 const dom=page(),root=dom.window.document.getElementById('automation');mount(root,{...base,commands:[{reason:'<img src=x onerror=alert(1)>',status:'REFUSED'}]});
 assert.equal(root.querySelectorAll('img,script,[onclick],[onerror]').length,0);assert.match(root.textContent,/<img src=x/);dom.window.close();
});
test('troca de todos os cenários, papel e tema não realiza nenhuma chamada de rede',()=>{
 const {dom,win,calls}=preview(),select=win.document.getElementById('scenario');assert.equal(select.options.length,16);
 for(const option of select.options){select.value=option.value;select.dispatchEvent(new win.Event('change'));for(const b of win.document.querySelectorAll('#automation button'))b.click();}
 const role=win.document.getElementById('role');role.value='cliente';role.dispatchEvent(new win.Event('change'));
 win.document.getElementById('theme').click();assert.ok(win.document.body.classList.contains('light-mode'));
 assert.equal(win.document.getElementById('theme').getAttribute('aria-pressed'),'true');assert.deepEqual(calls,[]);dom.window.close();
});
test('renderizar novamente não duplica ações ou cartões',()=>{
 const {dom,win}=preview();const select=win.document.getElementById('scenario');for(let i=0;i<10;i++)select.dispatchEvent(new win.Event('change'));
 assert.equal(win.document.querySelectorAll('.pump-reading').length,3);assert.equal(win.document.querySelectorAll('.future-actions button').length,2);dom.window.close();
});
test('avisos agronômicos e proteções obrigatórias possuem mensagens diferentes',()=>{
 assert.match(notices.AGRONOMIC[1],/não concede autorização/);assert.match(notices.SOIL_WET[1],/Não há opção para ignorar/);
 for(const key of ['SOURCE_EMPTY','SENSOR','MAX_TIME','LINK_LOST','UNAUTHORIZED','SUSPENSION_UNKNOWN','INCOMPATIBLE'])assert.ok(notices[key]);
});
test('CSP impede conexões e não há APIs, recursos externos ou forms no protótipo',()=>{
 const dom=page(),doc=dom.window.document;
 assert.match(doc.querySelector('meta[http-equiv="Content-Security-Policy"]').content,/connect-src 'none'/);
 assert.equal(doc.querySelectorAll('form').length,0);
 for(const node of doc.querySelectorAll('[src],link[href]'))assert.doesNotMatch(node.getAttribute('src')||node.getAttribute('href'),/^(https?:)?\/\//);
 for(const name of ['presentation.js','preview.js'])assert.doesNotMatch(fs.readFileSync(path.join(dir,name),'utf8'),/fetch\s*\(|WebSocket|XMLHttpRequest|EventSource|\/api\/|sdaRequest|\.emit\s*\(/);
 dom.window.close();
});
test('marcação acessível e CSS responsivo presentes; não equivale a inspeção visual',()=>{
 const {dom,win}=preview(),doc=win.document;
 for(const select of doc.querySelectorAll('select'))assert.equal(select.parentElement.tagName,'LABEL');
 assert.equal(doc.querySelector('html').lang,'pt-BR');assert.ok(doc.querySelector('.skip-link'));assert.ok(doc.querySelector('[aria-live="polite"]'));
 const css=fs.readFileSync(path.join(dir,'preview.css'),'utf8');assert.match(css,/@media\(max-width:600px\)/);assert.match(css,/@media\(max-width:1000px\)/);assert.match(css,/minmax\(0,1/);
 dom.window.close();
});
test('snapshots reais do coordenador isolado são aceitos sem integrar o runtime',async t=>{
 const {AutomationCoordinator}=require('../src/services/automation-coordinator'),{AutomationPolicyStore}=require('../src/services/automation-policy-store');
 const ctx={},identities=new WeakMap([[ctx,{id:1,role:'master',active:true}]]),directory=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-aut2e-'));
 const c=new AutomationCoordinator({store:new AutomationPolicyStore({directory}),authorize:async x=>identities.get(x),transport:{capabilities:()=>({version:1})}});t.after(()=>c.close());
 c.connect();await c.request('suspend',ctx);const dom=page(),root=dom.window.document.getElementById('automation');
 const v=mount(root,c.snapshot(),{role:'master'});assert.equal(v.tone,'unavailable');assert.deepEqual(v.pumps,[null,null,null]);dom.window.close();
});
test('componentes novos não são importados por páginas e serviços operacionais',()=>{
 for(const file of ['public/arthur.html','public/maquete.js','server.js','src/services/device-service.js','src/services/scheduler.js'])assert.doesNotMatch(fs.readFileSync(file,'utf8'),/aut2e|HydraAutomationPresentation/);
});
test('snapshots reais AUT-2B/C/D preservam suspensão, retomada e ON manual observado',async t=>{
 const {AutomationCoordinator}=require('../src/services/automation-coordinator'),{AutomationPolicyStore}=require('../src/services/automation-policy-store'),{IsolatedTransport}=require('./support/aut2-transport');
 let time=0;const sensors=()=>({floats:[true,true,false,true,false],validFloats:31,soil:10,boxPercent:50,soilValid:true,ultraValid:true,dhtValid:true,floatAt:time,soilAt:time,ultraAt:time,dhtAt:time});
 const transport=new IsolatedTransport({deviceNow:()=>time,sensors});time=6000;
 const ctx={},identities=new WeakMap([[ctx,{id:1,role:'master',active:true}]]),c=new AutomationCoordinator({store:new AutomationPolicyStore({directory:fs.mkdtempSync(path.join(os.tmpdir(),'hydra-aut2e-real-'))}),authorize:async ctx=>identities.get(ctx),transport});t.after(()=>c.close());
 c.connect();c.receive(transport.state());assert.equal(view(c.snapshot()).title,'Automação suspensa');
 await c.request('resume',ctx,{profile:'00000001',conditionsValid:true});assert.equal(view(c.snapshot()).title,'Retomada solicitada');await c.flush();assert.equal(view(c.snapshot()).title,'Automação retomada');
 await c.request('suspend',ctx);assert.equal(view(c.snapshot()).title,'Suspensão solicitada');await c.flush();
 await c.request('manual',ctx,{profile:'00000001',pump:3,on:true,durationMs:1000,conditionsValid:true,blockers:[]});await c.flush();
 const v=view(c.snapshot());assert.equal(v.title,'Automação suspensa');assert.equal(v.pumps[2],true);assert.equal(v.confirmed,'Suspensa');
});
