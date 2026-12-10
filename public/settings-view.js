// Apresentação somente: nenhum acesso à API ou comando operacional.
(()=>{
 if(window.sdaSettings)return;
 const profileLabel=name=>String(name).replace(/^[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F\u200D\s]+/u,'').trim()||'Perfil personalizado';
 const artPaths={
  cactus:['M38 83h44l-7 23H45Z','M54 83V37c0-16 15-16 15 0v46M54 62H41c-8 0-10-5-10-12V39m38 18h12c7 0 9-5 9-11V31','M61 27v54M47 93h26'],
  grass:['M22 96h78l-8 10H30Z','M60 96C57 71 37 56 25 54c18 1 29 14 35 42Zm0 0c-1-33 6-51 21-64-7 21-13 44-21 64Zm0 0c14-27 28-35 41-35-17 12-25 23-41 35Zm-14 0C37 79 30 76 17 75M76 96c7-17 15-22 23-23','M60 96V61'],
  vegetable:['M31 93h58l-8 13H39Z','M59 92C28 95 16 72 24 59c-1-17 15-26 27-18 6-19 26-17 31-3 20-3 27 15 18 28 6 17-16 33-41 26Z','M60 91C39 78 33 67 38 57c15-5 23 10 22 34Zm0 0c23-14 29-29 19-40-15 3-20 18-19 40ZM51 41c-3 9-2 18 3 25'],
  tropical:['M37 91h47l-7 15H44Z','M59 91c7-27 6-45 1-63M60 39C39 13 23 23 23 37c13-5 25-4 37 2Zm0 0c21-22 39-18 41-4-15-4-27-2-41 4Zm2 11c-27-12-42-5-43 10 14-7 28-9 43-10Zm0 0c19-13 38-6 41 9-16-6-28-8-41-9Z','M59 91h13'],
  leaf:['M32 92h56l-8 14H40Z','M60 92V57c-21 4-33-8-33-26 22 0 34 9 33 26 0-24 15-35 35-35 0 22-11 36-35 35Z','M39 43l21 14 23-23']
 };
 function illustration(name){
  const label=profileLabel(name).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(),kind=/cacto/.test(label)?'cactus':/gramado/.test(label)?'grass':/hortalica/.test(label)?'vegetable':/tropical/.test(label)?'tropical':'leaf';
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 120 120');svg.setAttribute('aria-hidden','true');svg.classList.add('cultivation-art');svg.dataset.crop=kind;
  const base=document.createElementNS(ns,'ellipse');base.setAttribute('cx','60');base.setAttribute('cy','106');base.setAttribute('rx','45');base.setAttribute('ry','7');base.setAttribute('class','crop-shadow');svg.append(base);
  artPaths[kind].forEach((d,i)=>{const path=document.createElementNS(ns,'path');path.setAttribute('d',d);path.setAttribute('class',['crop-pot','crop-plant','crop-vein'][i]);svg.append(path);});return svg;
 }
 let confirmedSchedule=null,submittedSchedule=null,draftDays=[],scheduleStage='loading',saveWasDisabled=false;
 const snapshot=c=>({hora:c.hora,duracao:c.duracao,ativo:c.ativo,diasMes:[...(c.diasMes||[])],perfilPlantaId:String(c.perfilPlantaId??document.getElementById('seletorPlanta')?.value??'')});
 function scheduleDraft(){return {hora:document.getElementById('input-hora')?.value,duracao:Number(document.getElementById('input-duracao')?.value),ativo:document.getElementById('input-ativo')?.value==='on',diasMes:[...draftDays],perfilPlantaId:document.getElementById('seletorPlanta')?.value};}
 const scheduleKey=c=>JSON.stringify([String(c.perfilPlantaId),c.hora,Number(c.duracao),!!c.ativo,[...c.diasMes].sort((a,b)=>a-b)]);
 function renderSchedule(){
  const badge=document.getElementById('schedule-state');if(!badge)return;
  const draft=scheduleDraft(),known=confirmedSchedule?.perfilPlantaId===draft.perfilPlantaId,saved=known?confirmedSchedule:null,dirty=!saved||scheduleKey(saved)!==scheduleKey(draft);
  const state=submittedSchedule?'saving':scheduleStage==='loading'?'loading':scheduleStage==='error'?'error':dirty?'draft':'confirmed';
  badge.dataset.state=state;badge.textContent={saving:'Salvando configuração…',loading:'Carregando rotina…',error:'Não confirmado · confira a mensagem',draft:'Alterações pendentes',confirmed:'Configuração confirmada'}[state];
  for(const [id,value]of [['schedule-saved-time',saved?.hora??'Sem dados'],['schedule-saved-duration',saved?String(saved.duracao)+' min':'Sem dados'],['schedule-saved-active',saved?(saved.ativo?'Ativada':'Desativada'):'Sem dados']]){const el=document.getElementById(id);if(el)el.textContent=value;}
  const note=document.getElementById('schedule-draft-note');if(note)note.textContent=dirty?'Os campos abaixo são um rascunho. Gravar configuração envia as alterações.':'Os campos correspondem à última configuração confirmada.';
  const save=document.getElementById('schedule-save');if(save){save.setAttribute('aria-busy',String(!!submittedSchedule));save.textContent=submittedSchedule?'Salvando…':'Gravar configuração';}
 }
 function scheduleConfirmed(c){confirmedSchedule=snapshot(c);draftDays=[...(c.diasMes||[])];scheduleStage='ready';renderSchedule();}
 function scheduleSaving(c){const save=document.getElementById('schedule-save');saveWasDisabled=!!save?.disabled;if(save)save.disabled=true;submittedSchedule=snapshot(c);scheduleStage='saving';renderSchedule();}
 function scheduleFinished(ok){if(ok&&submittedSchedule)confirmedSchedule=submittedSchedule;submittedSchedule=null;scheduleStage=ok?'ready':'error';const save=document.getElementById('schedule-save');if(save)save.disabled=saveWasDisabled;renderSchedule();}
 function feedback(id,text,state='info'){const el=document.getElementById(id);if(el){el.textContent=text;el.dataset.state=state;}if(id==='schedule-feedback'){if(state==='loading'&&!submittedSchedule)scheduleStage='loading';else if(state==='error')scheduleStage='error';else if(state==='warning'&&!submittedSchedule)scheduleStage='ready';renderSchedule();}}
 function profiles(items,selected){
  const root=document.getElementById('settings-profile-cards');if(!root)return;const restoreFocus=root.contains(document.activeElement);root.replaceChildren();
  for(const profile of items){const card=document.createElement('article');card.className='settings-profile';const active=String(profile.id)===String(selected);card.classList.toggle('is-selected',active);
   const choice=document.createElement('button');choice.type='button';choice.className='profile-choice';choice.setAttribute('aria-pressed',String(active));choice.setAttribute('aria-label','Selecionar perfil '+profileLabel(profile.nome));choice.disabled=!!document.getElementById('seletorPlanta')?.disabled;choice.append(illustration(profile.nome));
   const copy=document.createElement('div');copy.className='profile-copy';
   for(const [tag,text] of [['span',active?'✓ Selecionado':'Selecionar cultivo'],['h4',profileLabel(profile.nome)],['p','Limite de umidade: '+profile.limite+'%']]){const el=document.createElement(tag);el.textContent=text;copy.append(el);}choice.append(copy);
   choice.addEventListener('click',()=>{const select=document.getElementById('seletorPlanta');if(!select||select.disabled||select.value===String(profile.id))return;select.value=String(profile.id);window.atualizarLimiteIdeal();});card.append(choice);root.append(card);
  }
  const current=items.find(p=>String(p.id)===String(selected));const context=document.getElementById('settings-schedule-profile');if(context)context.textContent=current?'Rotina de '+profileLabel(current.nome):'Nenhum perfil selecionado';
  if(restoreFocus)root.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
  renderSchedule();
 }
 function days(values){draftDays=[...values];const el=document.getElementById('settings-days');if(el)el.textContent=values.length?'Dias selecionados: '+values.join(', '):'Nenhum dia selecionado.';renderSchedule();}
 function calendar(){const root=document.getElementById('calendario-dias-mes'),count=root?.querySelectorAll('[aria-pressed=true]').length??0;const el=document.getElementById('calendar-selection');if(el)el.textContent=count+' dia(s) marcado(s) · seleção ainda não gravada';}
 window.sdaSettings={profiles,days,feedback,profileLabel,scheduleConfirmed,scheduleSaving,scheduleFinished,calendar};
 document.addEventListener('DOMContentLoaded',()=>{
  // Independent desktop columns; narrow layouts keep the actual DOM in reading order.
  const settingsGrid=document.querySelector('#settings-section .settings-grid');
  if(settingsGrid){
   const media=window.matchMedia?.('(min-width:1100px)');
   const columns=['Cultivo e consumo','Rotina e simulação'].map(label=>{const column=document.createElement('div');column.className='settings-column';column.setAttribute('role','group');column.setAttribute('aria-label',label);return column;});
   const place=(parent,nodes)=>{let before=null;for(const node of nodes.filter(Boolean).reverse()){if(node.parentNode!==parent||node.nextSibling!==before){if(typeof parent.moveBefore==='function'&&node.isConnected&&parent.isConnected)parent.moveBefore(node,before);else parent.insertBefore(node,before);}before=node;}};
   const arrange=()=>{
    observer.disconnect();
    const active=settingsGrid.contains(document.activeElement)?document.activeElement:null;
    let selection;try{if(active?.selectionStart!==null&&active?.selectionStart!==undefined)selection=[active.selectionStart,active.selectionEnd,active.selectionDirection];}catch{}
    const cards=['settings-profiles','settings-schedule','settings-flow','settings-simulation','settings-reservoirs'].map(name=>settingsGrid.querySelector('.'+name));
    if(media?.matches){columns.forEach(column=>{if(column.parentNode!==settingsGrid)settingsGrid.append(column);});place(columns[0],[cards[0],cards[2]]);place(columns[1],[cards[1],cards[3]]);place(settingsGrid,[...columns,cards[4]]);settingsGrid.dataset.settingsLayout='columns';}
    else{place(settingsGrid,cards);columns.forEach(column=>column.remove());settingsGrid.dataset.settingsLayout='stack';}
    if(active?.isConnected&&document.activeElement!==active){active.focus({preventScroll:true});if(selection)try{active.setSelectionRange(...selection);}catch{}}
    observer.observe(settingsGrid,{childList:true});
   };
   // Vazões/simulação are mounted asynchronously by monitoring.js.
   const observer=new MutationObserver(arrange);arrange();media?.addEventListener('change',arrange);
  }
  // Aviso local, sem salvar automaticamente nem recriar os campos na navegação.
  document.querySelector('.settings-schedule')?.addEventListener('input',()=>feedback('schedule-feedback','Alterações no formulário ainda não enviadas.','warning'));
  document.querySelector('.settings-schedule')?.addEventListener('change',renderSchedule);
  document.getElementById('calendario-dias-mes')?.addEventListener('keydown',event=>{
   const buttons=[...event.currentTarget.querySelectorAll('button')],at=buttons.indexOf(event.target);if(at<0)return;
   const target={ArrowLeft:at-1,ArrowRight:at+1,ArrowUp:at-7,ArrowDown:at+7,Home:0,End:buttons.length-1}[event.key];
   if(target!==undefined){event.preventDefault();buttons[Math.max(0,Math.min(buttons.length-1,target))]?.focus();}
  });
  for(const id of ['modal-perfil','modal-calendario']){
   const modal=document.getElementById(id);if(!modal)continue;let previous,open=false;
   const controls=()=>[...modal.querySelectorAll('*')].filter(el=>['INPUT','BUTTON','SELECT','TEXTAREA'].includes(el.tagName)&&!el.disabled&&el.type!=='hidden');
   const observer=new MutationObserver(()=>{const visible=modal.style.display==='flex';if(visible===open)return;open=visible;if(open){previous=document.activeElement;controls()[0]?.focus();}else{previous?.focus();previous=null;}});observer.observe(modal,{attributes:true,attributeFilter:['style']});
   modal.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();if(id==='modal-perfil')window.fecharModalPerfil();else window.fecharCalendario();return;}if(event.key!=='Tab')return;const items=controls(),first=items[0],last=items.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}});
  }
 });
})();
