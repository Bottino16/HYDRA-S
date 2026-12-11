'use strict';
// Apenas arquivos de compilação. Nunca abre COM ou executa upload.
const fs=require('node:fs'),path=require('node:path');
const {validateIntegrated,profileHash}=require('../src/services/integrated-hardware');
function prepare(input,directory,{test=false}={}){
 const p=validateIntegrated(input,{test}),hash=profileHash(p);
 const c={HYDRA_SERIAL_BAUD:p.baudRate,HYDRA_PROFILE_HASH:'"'+hash+'"',HYDRA_PROFILE_TEST_ONLY:p.testOnly===true?1:0,HYDRA_B01_PIN:p.pinMap.relays[0],HYDRA_B02_PIN:p.pinMap.relays[1],HYDRA_B03_PIN:p.pinMap.relays[2],HYDRA_SOURCE_PIN:p.sourceB01Protection?.pin??255,HYDRA_SOURCE_LEVEL:p.sourceB01Protection?.activeLevel??255,HYDRA_SOIL_DRY:p.soil?.reviewed===true?p.soil.dryRaw:0,HYDRA_SOIL_WET:p.soil?.reviewed===true?p.soil.wetRaw:0};
 p.pumpOutputs.forEach((on,i)=>c['HYDRA_ENABLE_B'+(i+1)]=Number(on));
 if(p.isolatedOutputTest===true)c.HYDRA_ISOLATED_OUTPUT_TEST=1;
 for(const [i,id] of ['poco','caixa'].entries())for(const [name,key] of [['FULL','fullMm'],['EMPTY','emptyMm'],['MIN','minMm'],['MAX','maxMm'],['LOW','minimumPercent']])c['HYDRA_RES_'+i+'_'+name]=p.reservoirs?.[id]?.reviewed===true?p.reservoirs[id][key]:0;
 fs.mkdirSync(directory,{recursive:true});
 const header=path.resolve(directory,'HydraReviewedProfile.h');
 fs.writeFileSync(header,'#pragma once\n'+Object.entries(c).map(([k,v])=>'#define '+k+' '+v).join('\n')+'\n');
 return {header,hash,flags:['-DHYDRA_PHYSICAL_PROFILE=1','-DSERIAL_RX_BUFFER_SIZE=128','-I'+path.resolve(directory).replace(/\\/g,'/'),'-DHYDRA_PROFILE_HEADER=<HydraReviewedProfile.h>']};
}
if(require.main===module){try{const file=process.argv[2];if(!file)throw Error('Uso: node scripts/prepare-operational-firmware.js PERFIL_REVISADO.json [diretório]');console.log(JSON.stringify(prepare(JSON.parse(fs.readFileSync(file,'utf8')),process.argv[3]||'.data/operational-build-config'),null,2));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={prepare};
