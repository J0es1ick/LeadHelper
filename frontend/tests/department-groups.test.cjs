const {test}=require('node:test'),assert=require('node:assert/strict'),ts=require('typescript'),fs=require('node:fs'),vm=require('node:vm');
const mod={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/features/team/department-groups.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:mod.exports});
const {groupTeam,teamRows}=mod.exports;
const root={id:'1',name:'Разработка'},a={id:'2',name:'Аналитика',parent:'1'},b={id:'3',name:'Бэкенд',parent:'1'};
const person=(id,name,departments)=>({id,name,departments});
test('hierarchy and nested collapse do not double count employees',()=>{
 const groups=groupTeam([person('b','Борис',[b]),person('a','Анна',[root,a]),person('c','Илья',[root]),person('d','Дарья',[])],[root]);
 assert.equal(groups[0].allMembers.length,3);assert.equal(groups[0].children[0].name,'Аналитика');
 let rows=teamRows(groups,new Set());assert.equal(rows.filter(r=>r.kind==='member').length,4);
 assert.equal(rows.filter(r=>r.kind==='member'&&r.member.id==='a').length,1);
 rows=teamRows(groups,new Set(['2']));assert.equal(rows.filter(r=>r.kind==='member').length,3);
 rows=teamRows(groups,new Set(['1']));assert.equal(rows.filter(r=>r.kind==='member').length,1);assert.equal(rows.length,3);
});
test('single department stays flat; malformed cycles never hide staff',()=>{
 const groups=groupTeam([person('b','Ян',[root]),person('a','Анна',[root])],[root]);
 const rows=teamRows(groups,new Set(['1']));assert.equal(rows.length,2);assert.equal(rows[0].member.name,'Анна');
 const cyclic=groupTeam([person('x','Иван',[{id:'4',name:'А',parent:'5'}]),person('y','Олег',[{id:'5',name:'Б',parent:'4'}])]);
 assert.equal(teamRows(cyclic,new Set()).filter(r=>r.kind==='member').length,2);
});
