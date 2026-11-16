const {test}=require('node:test'),assert=require('node:assert/strict'),ts=require('typescript'),fs=require('node:fs'),vm=require('node:vm');
const mod={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/app/notification-groups.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:mod.exports});
const {groupNotifications:group}=mod.exports;
const n=(id,target,at='2026-11-10T10:00:00Z')=>({id:'account:messages:'+id,provider:'bitrix',title:'Одинаковое название',target,at,read:false,text:'Сообщение '+id});
test('one latest notification per chat, exact reads and raw push stream stay intact',()=>{
 const items=[n('10','chat1'),n('9','chat1'),n('12','chat1'),n('13','chat1')];items[3].read=true;
 const got=group(items);assert.equal(got.length,1);assert.equal(got[0].id,'account:messages:12');assert.equal(items.length,4);assert.equal(items[0].read,false);
 assert.equal(group(items.map(n=>({...n,read:true}))).length,0);
});
test('different targets/accounts and individual mail notices are never collapsed',()=>{
 const a=n('10','chat1'),b=n('11','chat2'),other={...n('12','chat1'),id:'other:messages:12'};
 const mail=[{...a,id:'mail-1',provider:'mail'},{...a,id:'mail-2',provider:'mail'}];
 assert.equal(group([a,b,other,...mail]).length,5);
 const newer=n('14','chat1','2026-11-10T11:00:00Z');assert.equal(group([a,b,newer])[0].id,newer.id);
});
