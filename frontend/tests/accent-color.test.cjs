const {test} = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript'), fs = require('node:fs'), vm = require('node:vm');
const mod = {exports:{}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/app/accentColor.ts','utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText, {exports:mod.exports});
const {normalizeHex,customAccent,luminance,rgbFromHex,hexFromRgb} = mod.exports;
test('color input accepts full and shorthand HEX and rejects CSS fragments',()=>{
  assert.equal(normalizeHex(' #AbC '),'#aabbcc');
  assert.equal(normalizeHex('12AC34'),'#12ac34');
  for(const input of ['red','transparent','#11223344','url(test)','#fff;','gggggg','12']) assert.equal(normalizeHex(input),null);
  assert.equal(hexFromRgb(rgbFromHex('#0c80ff')),'#0c80ff');
});
test('arbitrary colors retain readable action surfaces and dark-theme text',()=>{
  const contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
  const colors=['#000000','#ffffff','#ffff00','#00ff00','#ff00ff','#00ffff','#ff0000','#0000ff','#727272'];
  for(let r=0;r<=255;r+=51)for(let g=0;g<=255;g+=51)for(let b=0;b<=255;b+=51)colors.push(hexFromRgb([r,g,b]));
  for(const color of colors){
    const roles=customAccent(color);
    assert.ok(contrast(roles.base,'#ffffff')>=4.5,color+' action');
    assert.ok(contrast(roles.deep,'#ffffff')>=4.5,color+' gradient');
    assert.ok(contrast(roles.tint,'#22262d')>=4.5,color+' dark text');
    assert.ok(contrast(roles.deep,roles.wash)>=4.5,color+' selected control');
  }
});
