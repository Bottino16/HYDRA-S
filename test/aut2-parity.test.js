const {test}=require('node:test');
const {execute}=require('../scripts/check-aut2-controller');
test('AUT-2B: paridade C++ AVR/JavaScript das guardas e transições locais',()=>{
 const result=execute();console.log(JSON.stringify(result));
});
