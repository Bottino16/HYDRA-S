'use strict';
const { Router } = require('express');
function reservoirRoutes({ monitor, device, observer }, master) {
  const router = Router();
  router.get('/reservatorios', (req, res) => {res.set('Cache-Control','no-store');const dto=monitor.snapshot(device.snapshot());res.json(observer?observer.snapshot(dto):dto);});
  router.post('/reservatorios/conexao',master,async(req,res,next)=>{
    try{
      if(!observer)throw Object.assign(new Error('Monitoramento indisponível.'),{status:409});
      const body=req.body||{};
      if(body.action==='disconnect'&&Object.keys(body).join()==='action')return res.json(await observer.disconnect());
      if(body.action!=='connect'||Object.keys(body).sort().join()!=='action,confirmUsbReset,port')throw Object.assign(new Error('Solicitação de conexão inválida.'),{status:400});
      res.json(await observer.connect(body));
    }catch(error){next(error);}
  });
  router.get('/reservatorios/configuracao', master, (req, res) => res.json(monitor.get()));
  router.put('/reservatorios/configuracao', master, (req, res, next) => { try { res.json(monitor.save(req.body)); } catch (error) { next(error); } });
  return router;
}
module.exports = { reservoirRoutes };
