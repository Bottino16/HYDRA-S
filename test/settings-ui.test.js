const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const pause=()=>new Promise(r=>setTimeout(r,35));
async function fixture(t,{master=true,configFails=false,profiles:seedProfiles,holdSchedule=false,wide=false}={}){
 const dom=new JSDOM(fs.readFileSync('public/arthur.html','utf8'),{runScripts:'outside-only',url:'http://localhost:3000'}),w=dom.window,doc=w.document,calls=[],handlers={};t.after(()=>w.close());let failed=false;
 w.renderStatus=()=>{};w.sdaReady=Promise.resolve({usuario:{nivel:master?'master':'cliente'},simulate:true});w.io=()=>({on:(name,fn)=>handlers[name]=fn,emit(){}});w.HTMLCanvasElement.prototype.getContext=()=>({createLinearGradient:()=>({addColorStop(){}})});w.Chart=class{static defaults={font:{}};constructor(ctx,options){this.data=options.data;}update(){}};
 const mediaListeners=[],media={matches:wide,addEventListener:(type,fn)=>mediaListeners.push(fn)};w.matchMedia=()=>media;
 let profiles=seedProfiles||[{id:'1',nome:'Alface <img src=x onerror=alert(1)>',limite:45,selecionado:true},{id:'2',nome:'Cacto',limite:15}],release;
 w.sdaRequest=async(url,options={})=>{calls.push({url,options});if(options.method&&failed)throw new Error('offline');if(url==='/api/perfis'&&options.method==='PUT'){profiles=JSON.parse(options.body).map((p,i)=>({...p,id:/^\d+$/.test(p.id)?p.id:String(100+i)}));return Response.json({sucesso:true});}if(url==='/api/agendamento'&&options.method==='PUT'&&holdSchedule)return new Promise(r=>release=r);if(url==='/api/configuracoes'&&configFails)return Response.json({mensagem:'Indisponível'},{status:503});const data=url==='/api/perfis'?profiles:url.startsWith('/api/agendamento')?{hora:'08:30',duracao:2,ativo:true,diasMes:[2,8]}:url==='/api/configuracoes'?{vazoes_l_min:[1.5,null,0.6]}:url==='/api/estado'?{connected:true,simulate:true}:url.startsWith('/api/leituras')?{leituras:[]}:url.startsWith('/api/acionamentos')?{acionamentos:[]}:{eventos:[]};return Response.json(data);};
 w.eval(fs.readFileSync('public/settings-view.js','utf8'));for(const inline of doc.querySelectorAll('script:not([src])'))w.eval(inline.textContent);w.eval(fs.readFileSync('public/ui-sections.js','utf8'));for(const file of ['history-view.js','monitoring.js'])w.eval(fs.readFileSync('public/'+file,'utf8'));await pause();await pause();return {w,doc,calls,handlers,fail(){failed=true;},release(response=Response.json({sucesso:true})){release(response);},resize(width){media.matches=width>=1100;mediaListeners.forEach(fn=>fn());},mediaListeners};
}
test('F-4: perfis seguros, contexto, dias e rascunhos persistem sem gravação na navegação',async t=>{
 const f=await fixture(t),{doc,w,calls}=f;assert.equal(doc.querySelectorAll('.settings-card').length,4);assert.equal(doc.querySelectorAll('.settings-profile').length,2);assert.match(doc.querySelector('.settings-profile.is-selected').textContent,/Alface <img/);assert.equal(doc.querySelector('#settings-profile-cards img'),null);assert.match(doc.querySelector('#settings-schedule-profile').textContent,/Alface/);assert.match(doc.querySelector('#settings-days').textContent,/2, 8/);
 const time=doc.getElementById('input-hora'),flow=doc.querySelector('.settings-flow input');time.value='14:12';flow.value='2.75';doc.getElementById('nome-perfil').value='Rascunho';time.dispatchEvent(new w.Event('input',{bubbles:true}));const before=calls.length;for(const section of ['settings','history','overview','settings'])w.sdaSections.show(section);assert.equal(time.value,'14:12');assert.equal(flow.value,'2.75');assert.equal(doc.getElementById('nome-perfil').value,'Rascunho');assert.equal(calls.length,before);assert.match(doc.getElementById('schedule-feedback').textContent,/ainda não enviadas/);
});
test('F-4: vazões e cenários preservam payloads; falha preserva rascunho',async t=>{
 const f=await fixture(t),inputs=f.doc.querySelectorAll('.settings-flow input'),save=f.doc.querySelector('.settings-flow button');assert.equal(inputs[0].min,'0.0001');assert.equal(inputs[0].step,'any');inputs[0].value='2.5';save.click();await pause();const put=f.calls.find(c=>c.options.method==='PUT');assert.equal(put.url,'/api/configuracoes');assert.deepEqual(JSON.parse(put.options.body),{vazoes_l_min:[2.5,null,0.6]});assert.match(f.doc.querySelector('.settings-flow [role=status]').textContent,/ESTIMATIVA/);
 const dry=[...f.doc.querySelectorAll('.settings-simulation button')].find(b=>b.textContent==='Rio seco');dry.click();await pause();assert.equal(f.calls.at(-1).url,'/api/simulacao');assert.deepEqual(JSON.parse(f.calls.at(-1).options.body),{scenario:'rio_seco'});f.fail();inputs[0].value='3.25';save.click();await pause();assert.equal(inputs[0].value,'3.25');assert.equal(save.disabled,false);assert.equal(f.doc.querySelector('.settings-flow [role=status]').dataset.state,'error');
});
test('F-4: cliente permanece somente leitura em vazões e sem cenários; leitura falha não permite salvar vazio',async t=>{
 const client=await fixture(t,{master:false});assert.ok([...client.doc.querySelectorAll('.settings-flow input,.settings-flow button')].every(el=>el.disabled));assert.equal(client.doc.querySelector('.settings-simulation'),null);assert.equal(client.calls.filter(c=>c.options.method).length,0);
 const unavailable=await fixture(t,{configFails:true});assert.ok([...unavailable.doc.querySelectorAll('.settings-flow input,.settings-flow button')].every(el=>el.disabled));assert.match(unavailable.doc.querySelector('.settings-flow [role=status]').textContent,/indisponíveis/);
});
test('F-4: agendamento usa contrato atual; calendário não grava e mantém foco por teclado',async t=>{
 const f=await fixture(t),{w,doc,calls}=f;doc.getElementById('input-hora').value='17:20';doc.getElementById('input-duracao').value='3';await w.salvarAgendamento();const put=calls.find(c=>c.options.method==='PUT');assert.equal(put.url,'/api/agendamento');assert.deepEqual(JSON.parse(put.options.body),{hora:'17:20',duracao:3,ativo:true,diasMes:[2,8],perfilPlantaId:1});assert.equal(doc.getElementById('schedule-feedback').dataset.state,'success');
 const before=calls.length;w.abrirCalendario();await pause();const day=doc.querySelector('#calendario-dias-mes button');assert.ok(day);day.click();assert.equal(doc.querySelector('#calendario-dias-mes button').getAttribute('aria-pressed'),'true');assert.equal(doc.activeElement,doc.querySelector('#calendario-dias-mes button'));w.fecharCalendario();assert.equal(calls.length,before);assert.match(doc.querySelector('#settings-days').textContent,/1/);f.fail();await w.salvarAgendamento();assert.equal(doc.getElementById('input-hora').value,'17:20');assert.equal(doc.getElementById('schedule-feedback').dataset.state,'error');
});

test('Cultivo premium: quatro ilustrações locais, seleção pelo caminho existente e foco preservado',async t=>{
 const profiles=['🌵 Modo Cacto','🌱 Modo Gramado','🥬 Modo Hortaliça','🌴 Modo Tropical'].map((nome,i)=>({id:String(i+1),nome,limite:[15,30,45,60][i],selecionado:i===0}));
 const f=await fixture(t,{profiles}),{doc,w,calls}=f;
 assert.deepEqual([...doc.querySelectorAll('.cultivation-art')].map(n=>n.dataset.crop),['cactus','grass','vegetable','tropical']);
 assert.ok([...doc.querySelectorAll('.cultivation-art')].every(n=>n.getAttribute('aria-hidden')==='true'&&!n.querySelector('image,foreignObject')));
 assert.equal(doc.querySelectorAll('#settings-profile-cards img').length,0);assert.equal(doc.querySelector('.settings-profile h4').textContent,'Modo Cacto');assert.equal(doc.querySelector('#seletorPlanta option').textContent,'Modo Cacto (Limite 15%)');
 const second=doc.querySelectorAll('.profile-choice')[1];second.focus();second.click();await pause();
 const put=calls.find(c=>c.url==='/api/perfis'&&c.options.method==='PUT');assert.ok(put);const sent=JSON.parse(put.options.body);assert.equal(sent[1].nome,'🌱 Modo Gramado');assert.equal(sent[1].limite,30);assert.equal(sent[1].selecionado,true);
 assert.equal(doc.querySelector('.profile-choice[aria-pressed=true]'),doc.activeElement);assert.match(doc.querySelector('#settings-schedule-profile').textContent,/Gramado/);
 const before=calls.length;doc.querySelector('.profile-choice[aria-pressed=true]').click();await pause();assert.equal(calls.length,before);
});

test('Cultivo premium: criação, edição, exclusão confirmada e último perfil preservam os fluxos',async t=>{
 const f=await fixture(t),{doc,w,calls}=f;w.abrirModalPerfil(false);doc.getElementById('nome-perfil').value='Tomate <svg onload=alert(1)>';doc.getElementById('limite-perfil').value='37';await w.salvarPerfil();await pause();
 assert.ok(doc.querySelector('#settings-profile-cards').textContent.includes('Tomate <svg'));assert.equal(doc.querySelectorAll('#settings-profile-cards svg[onload]').length,0);
 w.abrirModalPerfil(true);assert.equal(doc.getElementById('limite-perfil').value,'37');doc.getElementById('limite-perfil').value='42';await w.salvarPerfil();await pause();
 assert.match(doc.querySelector('.settings-profile.is-selected').textContent,/42%/);
 const before=calls.length;w.confirm=()=>false;await w.excluirPerfil();assert.equal(calls.length,before);
 w.confirm=()=>true;await w.excluirPerfil();await pause();assert.equal(doc.querySelectorAll('.settings-profile').length,2);
 await w.excluirPerfil();await pause();assert.equal(doc.querySelectorAll('.settings-profile').length,1);const last=calls.length;await w.excluirPerfil();assert.equal(calls.length,last);
});

test('Rotina premium: confirmação, rascunho e edição durante envio não confundem valores salvos',async t=>{
 const f=await fixture(t,{holdSchedule:true}),{doc,w}=f;assert.equal(doc.getElementById('schedule-saved-time').textContent,'08:30');assert.equal(doc.getElementById('schedule-state').dataset.state,'confirmed');
 const time=doc.getElementById('input-hora');time.value='12:40';time.dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(doc.getElementById('schedule-state').dataset.state,'draft');assert.equal(doc.getElementById('schedule-saved-time').textContent,'08:30');
 const pending=w.salvarAgendamento();assert.equal(doc.getElementById('schedule-state').dataset.state,'saving');assert.equal(doc.getElementById('schedule-save').disabled,true);
 time.value='14:00';time.dispatchEvent(new w.Event('input',{bubbles:true}));f.release();await pending;
 assert.equal(doc.getElementById('schedule-saved-time').textContent,'12:40');assert.equal(time.value,'14:00');assert.equal(doc.getElementById('schedule-state').dataset.state,'draft');assert.equal(doc.getElementById('schedule-save').disabled,false);
 f.fail();await w.salvarAgendamento();assert.equal(doc.getElementById('schedule-state').dataset.state,'error');assert.equal(doc.getElementById('schedule-saved-time').textContent,'12:40');assert.equal(time.value,'14:00');
});

test('Rotina premium: calendário mensal aceita teclado e não envia ao navegar/confirmar',async t=>{
 const f=await fixture(t),{doc,w,calls}=f;w.abrirCalendario();await pause();const before=calls.length,root=doc.getElementById('calendario-dias-mes'),buttons=root.querySelectorAll('button');
 assert.equal(buttons.length,new Date(new Date().getFullYear(),new Date().getMonth()+1,0).getDate());buttons[0].focus();buttons[0].dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));assert.equal(doc.activeElement,buttons[7]);
 buttons[7].dispatchEvent(new w.KeyboardEvent('keydown',{key:'End',bubbles:true}));assert.equal(doc.activeElement,buttons[buttons.length-1]);buttons[buttons.length-1].click();assert.match(doc.getElementById('calendar-selection').textContent,/marcado/);
 doc.getElementById('modal-calendario').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await pause();assert.equal(doc.getElementById('modal-calendario').style.display,'none');assert.equal(calls.length,before);assert.equal(doc.getElementById('schedule-state').dataset.state,'draft');
 const state=doc.getElementById('schedule-state').textContent;w.sdaSections.show('history');w.sdaSections.show('settings');assert.equal(doc.getElementById('schedule-state').textContent,state);assert.equal(calls.length,before);
});

test('Rotina premium: NACK HTTP não confirma rascunho e perfil diferente não herda confirmação',async t=>{
 const f=await fixture(t,{holdSchedule:true}),{doc,w}=f;doc.getElementById('input-duracao').value='3';const pending=w.salvarAgendamento();
 f.release(Response.json({mensagem:'Operação recusada'},{status:403}));await pending;assert.equal(doc.getElementById('schedule-state').dataset.state,'error');assert.equal(doc.getElementById('schedule-saved-duration').textContent,'2 min');assert.match(doc.getElementById('schedule-feedback').textContent,/recusada/);
 doc.getElementById('seletorPlanta').value='2';w.sdaSettings.profiles([{id:'2',nome:'Cacto',limite:15}],'2');assert.equal(doc.getElementById('schedule-saved-time').textContent,'Sem dados');
 assert.equal(w.sdaSettings.profileLabel('🌱'),'Perfil personalizado');assert.equal(w.sdaSettings.profileLabel('🌱 Cultivo <script>'),'Cultivo <script>');
});

test('Configurações: colunas independentes no desktop e ordem semântica real no celular',async t=>{
 const f=await fixture(t,{wide:true}),{doc,calls}=f,root=doc.querySelector('#settings-section .settings-grid');
 const kind=n=>['profiles','schedule','flow','simulation'].find(key=>n.classList.contains('settings-'+key));
 const columns=[...root.children];assert.equal(columns.length,2);assert.ok(columns.every(n=>n.classList.contains('settings-column')));
 assert.deepEqual([...columns[0].children].map(kind),['profiles','flow']);assert.deepEqual([...columns[1].children].map(kind),['schedule','simulation']);
 const cards=[...root.querySelectorAll('.settings-card')],markup=cards.map(n=>n.outerHTML),before=calls.length;
 for(const width of [1920,1440,1024,768,390,360,1440,360]){
  f.resize(width);await pause();assert.equal(doc.querySelectorAll('.settings-card').length,4);
  if(width>=1100){assert.equal(root.dataset.settingsLayout,'columns');assert.equal(root.children.length,2);}
  else{assert.equal(root.dataset.settingsLayout,'stack');assert.deepEqual([...root.children].map(kind),['profiles','schedule','flow','simulation']);assert.equal(root.querySelector('.settings-column'),null);}
  cards.forEach((card,i)=>{assert.equal(root.querySelector('.settings-'+kind(card)),card);assert.equal(card.outerHTML,markup[i]);});
 }
 assert.equal(calls.length,before);assert.equal(f.mediaListeners.length,1);assert.equal(root.querySelector('[tabindex="1"]'),null);
});

test('Configurações: redimensionar preserva rascunho, foco, nós e listeners sem gravação',async t=>{
 const f=await fixture(t,{wide:true}),{doc,w,calls}=f,time=doc.getElementById('input-hora'),flow=doc.querySelector('.settings-flow input');
 time.value='22:21';flow.value='2.75';flow.dispatchEvent(new w.Event('input',{bubbles:true}));flow.focus();const before=calls.length;
 for(const width of [390,1920,768,1440]){f.resize(width);await pause();assert.equal(doc.activeElement,flow);assert.equal(flow.value,'2.75');assert.equal(time.value,'22:21');assert.equal(doc.querySelector('.settings-flow input'),flow);}
 assert.equal(calls.length,before);doc.querySelector('.settings-flow button').click();await pause();assert.equal(calls.filter(c=>c.url==='/api/configuracoes'&&c.options.method==='PUT').length,1);
 const selected=doc.querySelector('.profile-choice[aria-pressed=true]');w.sdaSections.show('history');w.sdaSections.show('settings');assert.equal(doc.querySelector('.profile-choice[aria-pressed=true]'),selected);assert.equal(time.value,'22:21');
});

test('Configurações: CLIENTE não recebe simulação ou permissões ao reorganizar colunas',async t=>{
 const f=await fixture(t,{master:false,wide:true}),root=f.doc.querySelector('#settings-section .settings-grid');
 assert.equal(root.querySelectorAll('.settings-card').length,3);assert.equal(root.querySelector('.settings-simulation'),null);
 for(const width of [360,1920]){f.resize(width);await pause();assert.ok([...root.querySelectorAll('.settings-flow input,.settings-flow button')].every(n=>n.disabled));}
 assert.equal(f.calls.filter(c=>c.options.method).length,0);
});
