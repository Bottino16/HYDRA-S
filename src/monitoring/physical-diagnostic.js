'use strict';
// Receptor sem transporte, escrita ou heartbeat. Não entra no caminho de comandos.
const {decode}=require('../protocol');
class PhysicalDiagnostic {
 constructor({clock=Date.now,staleMs=3500}={}){this.clock=clock;this.staleMs=staleMs;this.reset();}
 reset(){this.ready=false;this.seq=null;this.state=null;this.at=null;}
 receive(line){
  let f;try{f=decode(line);}catch{return false;}
  const d=f.data;
  if(d.type==='boot'){this.reset();if(f.seq!==0||d.profile!=='UNO_SENSOR_DIAG_V3'||d.baud!==115200||d.readOnly!==true||d.manualSafe!==true||d.testOnly===true)return false;this.ready=true;this.seq=0;return true;}
  if(!this.ready||!['diagnostic','diagnostic_ack'].includes(d.type))return false;
  const delta=(f.seq-this.seq)>>>0;if(!delta||delta>=0x80000000)return false;this.seq=f.seq;
  if(d.type==='diagnostic'){this.state=d;this.at=this.clock();}return true;
 }
 snapshot({hardwareCalibrationHash=null}={}){
  const now=this.clock(),connected=this.ready&&this.at!==null&&now>=this.at&&now-this.at<this.staleMs;
  const d=connected?this.state:{};
  return {connected,simulate:false,source:'HARDWARE_DIAGNOSTIC',diagnosticReadOnly:true,operacaoPreparada:false,physicalFloatCount:2,dataStaleMs:this.staleMs,receivedAt:connected?this.at:null,hardwareCalibrationHash,
   poco_mm:d.poco_mm??null,caixa_mm:d.caixa_mm??null,solo_bruto:d.solo_bruto??null,temperatura:d.temperatura??null,umidade_ar:d.umidade_ar??null,boiasMax:d.boias_max??[null,null],boias:[null,null,null,null,null],pumps:[null,null,null],solo:null,rio:null,poco:null,caixa:null,modo:connected?'MANUAL':null,alertas:d.alertas??null};
 }
}
module.exports={PhysicalDiagnostic};
