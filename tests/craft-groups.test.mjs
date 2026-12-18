import assert from 'node:assert/strict';
import test from 'node:test';
import { affixGroups, groupConflicts, validateGroupLimits, validateGroupLimitIndex } from '../craft-groups.mjs';

const sha256='a'.repeat(64);
test('overlapping one-per-family groups do not merge independent members',()=>{
  const used=[{instanceId:'strength',affixType:'suffix',families:['Strength']}];
  assert.deepEqual(groupConflicts(used,{affixType:'suffix',families:['Intelligence']},{suffix:2}),[]);
  const composite=groupConflicts([...used,{instanceId:'intelligence',affixType:'suffix',families:['Intelligence']}],
    {affixType:'suffix',families:['Strength','Intelligence']},{suffix:3});
  assert.deepEqual(composite.filter(g=>g.kind==='family').map(g=>[g.key,g.instanceIds]),
    [['Strength',['strength']],['Intelligence',['intelligence']]]);
});

test('trusted optional N-of-M quota is isolated, deduplicated per composite and source-validated',()=>{
  const families=new Set(['A','B','C','D']);
  const rule={key:'budget-group',limit:2,families:['A','B','C'],source:{file:'ModItem.lua',reference:'max two of A B C',sha256}};
  assert.equal(validateGroupLimits([rule],{families,inputSha256:{'ModItem.lua':sha256}})[0],rule);
  assert.throws(()=>validateGroupLimits([{...rule,limit:3}],{families}));
  assert.throws(()=>validateGroupLimits([{...rule,source:{...rule.source,sha256:'f'.repeat(64)}}],
    {families,inputSha256:{'ModItem.lua':sha256}}));
  assert.throws(()=>validateGroupLimits([{...rule,families:['A','unknown']}],{families}));
  assert.throws(()=>validateGroupLimits([{...rule,families:['A','B']}],{families}));
  assert.throws(()=>validateGroupLimits([rule,rule],{families}));
  const index=validateGroupLimitIndex({Rings:[rule]},{classes:{Rings:{normal:[{f:['A','B','C','D']}] }},inputSha256:{'ModItem.lua':sha256}});
  assert.deepEqual(index.Rings,[rule]);
  const repeated=affixGroups({families:['A','B','C']},[rule]);
  assert.equal(repeated.filter(g=>g.kind==='quota').length,1);
});
