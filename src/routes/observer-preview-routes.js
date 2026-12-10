'use strict';
const {Router}=require('express');
// NÃO montado em server.js. A integração ativa continua dependendo de aprovação.
function observerPreviewRoutes({backend},auth){
 if(typeof auth!=='function'||typeof backend?.snapshot!=='function')throw Error('AUTH_AND_OBSERVER_REQUIRED');
 const router=Router();router.use(auth);
 router.get('/',(req,res,next)=>{try{
  if(!req.user||!['master','cliente'].includes(req.user.nivel))return res.status(401).json({mensagem:'Faça login para continuar.'});
  res.set('Cache-Control','no-store').json(backend.snapshot());
 }catch(error){next(error);}});
 return router;
}
module.exports={observerPreviewRoutes};
