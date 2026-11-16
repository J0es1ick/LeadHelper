const {test}=require('node:test'),assert=require('node:assert/strict');
const ts=require('typescript'),fs=require('node:fs'),vm=require('node:vm');
const mod={exports:{}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/shared/taskMoves.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:mod.exports});
const {moveTaskPage,beginTaskMove,onTaskMove}=mod.exports;
test('moving a task updates source and destination totals without duplicates and respects page limits',()=>{
 const task={id:'a',status:'todo'},page={items:[task],total:1,page:1,pages:1,limit:20};
 const source=moveTaskPage(page,task,'progress','todo');assert.equal(source.total,0);assert.equal(source.items.length,0);
 const target=moveTaskPage({...page,items:Array.from({length:20},(_,i)=>({id:String(i),status:'progress'})),total:20},task,'progress','progress');assert.equal(target.total,21);assert.equal(target.pages,2);assert.equal(target.items.length,20);assert.equal(target.items[0].id,'a');assert.equal(target.items[0].status,'progress');
 const all=moveTaskPage(page,task,'done','all');assert.equal(all.total,1);assert.equal(all.items.length,1);assert.equal(all.items[0].status,'done');assert.equal(page.items[0].status,'todo');
 assert.equal(moveTaskPage(page,task,'done','active').total,0);
});
test('move lifecycle delivers rollback and save events and unsubscribes mounted pages',()=>{
 const phases=[];const unsubscribe=onTaskMove(m=>phases.push(m.phase));beginTaskMove({id:'a',status:'todo'},'progress','scope')(false);beginTaskMove({id:'a',status:'todo'},'progress','scope')(true);unsubscribe();beginTaskMove({id:'a'},'done','scope')(true);assert.deepEqual(phases,['start','failed','start','saved']);
});
