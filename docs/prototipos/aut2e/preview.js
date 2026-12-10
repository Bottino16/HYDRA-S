(function(){
 'use strict';
 const base={session:'0000000100000001',desired:'SUSPENDED',confirmed:'SUSPENDED',mode:'MANUAL',pumps:[false,false,false],commands:[]};
 const scenarios={
  active:['Automação ativa confirmada',{phase:'RESUME_CONFIRMED',desired:'ENABLED',confirmed:'ENABLED',mode:'AUTO',pumps:[false,false,true]}],
  suspendRequested:['Suspensão solicitada',{phase:'SUSPENSION_REQUESTED',confirmed:'UNKNOWN',pumps:[false,false,true]}],
  suspendWaiting:['Suspensão aguardando confirmação',{phase:'SUSPENSION_WAITING',confirmed:'UNKNOWN',pumps:[null,null,null]}],
  suspended:['Suspensão confirmada',{phase:'SUSPENSION_CONFIRMED'}],
  manual:['Saída ligada durante suspensão',{phase:'STATE_UNKNOWN',pumps:[false,false,true],commands:[{kind:'manual',status:'CONFIRMED'}]}],
  resumeRequested:['Retomada solicitada',{phase:'RESUME_REQUESTED',desired:'ENABLED'}],
  resumeWaiting:['Retomada aguardando confirmação',{phase:'RESUME_WAITING',desired:'ENABLED'}],
  resumed:['Automação retomada confirmada',{phase:'RESUME_CONFIRMED',desired:'ENABLED',confirmed:'ENABLED',mode:'AUTO',commands:[{kind:'resume',status:'CONFIRMED'}]}],
  disconnected:['Comunicação indisponível',{phase:'CONTROLLER_UNAVAILABLE',session:null,confirmed:'UNKNOWN',mode:null,pumps:[null,null,null]}],
  unknown:['Estado desconhecido',{phase:'STATE_UNKNOWN',confirmed:'UNKNOWN',mode:null,pumps:[null,null,null]}],
  incompatible:['Controlador v1 incompatível',{phase:'CONTROLLER_UNAVAILABLE',session:null,confirmed:'UNKNOWN',pumps:[null,null,null]}, {supported:false,version:1}],
  refused:['Pedido recusado',{phase:'STATE_UNKNOWN',confirmed:'UNKNOWN',commands:[{kind:'manual',status:'REFUSED',reason:'CONTROLLER_REFUSED'}]}],
  failure:['Falha de confirmação da suspensão',{phase:'SUSPENSION_UNKNOWN',confirmed:'UNKNOWN',mode:null,pumps:[null,null,null]}],
  resumeFailure:['Falha de confirmação da retomada',{phase:'RESUME_UNKNOWN',confirmed:'UNKNOWN',mode:null,pumps:[null,null,null]}],
  inconsistent:['Política inconsistente',{phase:'STATE_INCONSISTENT',confirmed:'UNKNOWN',mode:'AUTO',pumps:[null,null,null]}],
  storage:['Persistência indisponível',{phase:'PERSISTENCE_UNAVAILABLE',confirmed:'UNKNOWN',mode:null,pumps:[null,null,null]}]
 };
 const api=window.HydraAutomationPresentation,scenario=document.getElementById('scenario'),role=document.getElementById('role'),notice=document.getElementById('notice');
 for(const [key,[title]]of Object.entries(scenarios))scenario.add(new Option(title,key));
 scenario.value='suspendWaiting';
 function render(){const [,snapshot,compatibility]=scenarios[scenario.value];api.mount(document.getElementById('automation'),{...base,...snapshot},{role:role.value,compatibility});}
 scenario.addEventListener('change',render);role.addEventListener('change',render);
 for(const [key,[title]]of Object.entries(api.notices))notice.add(new Option(title,key));
 function message(){document.getElementById('notice-content').textContent='EXEMPLO DEMONSTRATIVO — '+api.notices[notice.value][1];}
 notice.addEventListener('change',message);
 const theme=document.getElementById('theme');theme.addEventListener('click',()=>{const light=document.body.classList.toggle('light-mode');theme.setAttribute('aria-pressed',String(light));theme.textContent=light?'Tema escuro':'Tema claro';});
 render();message();
})();
