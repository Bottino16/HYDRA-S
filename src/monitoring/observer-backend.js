'use strict';
const {ReservoirObserver}=require('./reservoir-observer');

// Composição explicitamente iniciada por harness. Não conhece serial ou DeviceService.
class ObserverBackend {
 #receiver;#unsubscribe=null;#active=false;#lastResult=null;#generation=0;
 constructor(options){this.#receiver=new ReservoirObserver(options);}
 attachVirtual(input){
  if(this.#active)throw Error('OBSERVER_ALREADY_ATTACHED');
  if(!input||Object.keys(input).sort().join()!=='kind,subscribe'||input.kind!=='VIRTUAL_RX_ONLY'||typeof input.subscribe!=='function')throw Error('VIRTUAL_RX_ONLY_REQUIRED');
  this.#active=true;const generation=++this.#generation;
  const handle=event=>{
   if(!this.#active||generation!==this.#generation)return;
   try{
    if(event?.type==='connect'){
     const accepted=this.#receiver.connect(event.anchor);
     this.#lastResult={accepted,reason:accepted?'CONNECTED':'SESSION_REJECTED'};
     if(!accepted)this.#receiver.disconnect('SESSION_REJECTED');
    }else if(event?.type==='data')this.#lastResult=this.#receiver.receiveChunk(event.text);
    else if(event?.type==='disconnect'||event?.type==='error')this.#receiver.disconnect(event.type==='error'?'TRANSPORT_ERROR':'DISCONNECTED');
    else {this.#lastResult={accepted:false,reason:'INVALID_EVENT'};this.#receiver.disconnect('INVALID_EVENT');}
   }catch{this.#receiver.disconnect('RECEPTION_ERROR');this.#lastResult={accepted:false,reason:'RECEPTION_ERROR'};}
  };
  try{this.#unsubscribe=input.subscribe(handle);if(typeof this.#unsubscribe!=='function')throw Error('UNSUBSCRIBE_REQUIRED');}
  catch(error){this.detach();throw error;}
 }
 detach(){this.#active=false;this.#generation++;try{this.#unsubscribe?.();}finally{this.#unsubscribe=null;this.#receiver.disconnect();}}
 snapshot(){return this.#receiver.snapshot();}
 get lastResult(){return structuredClone(this.#lastResult);}
}
module.exports={ObserverBackend};
