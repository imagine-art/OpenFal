import test from 'node:test'
import assert from 'node:assert/strict'
import { template } from '../web/src/workflows/graph.js'
import { compareVersions } from '../web/src/workflows/version-diff.js'
import { comparisonLines, comparisonReport, comparisonSummary } from '../web/src/workflows/version-diff-report.js'
const a = {name:'story',revision:1,graph:template('story'),input:{properties:{prompt_1:{type:'string',default:'secret original'}}},output:{properties:{output_5:{type:'string'}}},pins:{speech:{contract:1,version:'1.0.0'}},approvals:[]}
const b = structuredClone(a); b.revision=2
b.graph.nodes[0].prompt='secret changed'
b.graph.nodes[0].x+=100
b.graph.nodes.push({id:9,type:'videoOutput',x:900,y:200})
b.graph.edges.push([4,9])
b.input.properties.prompt_1.default='secret changed'
b.output.properties.output_9={type:'string'}
b.pins.speech.version='2.0.0'
test('compares stable node IDs, field changes, movement and normalized ports',()=>{
  const result=compareVersions(a,b)
  assert.deepEqual(result.nodes.settings,[{id:1,beforeType:'prompt',afterType:'prompt',fields:['prompt']}])
  assert.deepEqual(result.nodes.layout,[{id:1,type:'prompt'}])
  assert.deepEqual(result.nodes.added,[{id:9,type:'videoOutput'}])
  assert.deepEqual(result.wires.added,[{from:4,to:9,port:1}])
  assert.deepEqual(result.inputs,[{name:'prompt_1',change:'changed'}])
  assert.deepEqual(result.outputs,[{name:'output_9',change:'added'}])
  assert.deepEqual(result.modules,[{name:'speech',change:'changed'}])
})
test('reports removed and changed paid steps without exposing payloads or endpoints',()=>{
  const first={...a,approvals:[{step:2,provider:'fal',endpoint:'secret-model'}]}
  const second={...b,approvals:[{step:3,provider:'fal',endpoint:'private-model'}]}
  const report=comparisonReport(compareVersions(first,second))
  assert.equal(report.counts.paidChanges,2)
  assert.equal(report.counts.changedSettings,1)
  assert.ok(comparisonLines(report).some(line=>line.group==='Paid step'))
  assert.doesNotMatch(JSON.stringify(report),/secret|private-model/)
})
test('ignores edge ordering and explicit default ports; rejects unrelated versions',()=>{
  const same=structuredClone(a);same.revision=3
  same.graph.edges.reverse();same.graph.edges=same.graph.edges.map(([from,to,port=1])=>[from,to,port])
  assert.deepEqual(compareVersions(a,same).wires,{added:[],removed:[]})
  assert.throws(()=>compareVersions(a,a),/different versions/)
  assert.throws(()=>compareVersions(a,{...b,name:'other'}),/same workflow/)
})

test('distinguishes canvas-only changes from changes requiring release review',()=>{
  const moved=structuredClone(a); moved.revision=3; moved.graph.nodes[0].x+=100
  const layout=comparisonSummary(comparisonReport(compareVersions(a,moved)))
  assert.equal(layout.operational.length,0)
  assert.equal(layout.layout.length,1)
  assert.match(layout.assessment,/Only canvas/)
  const changed=comparisonSummary(comparisonReport(compareVersions(a,b)))
  assert.ok(changed.operational.length>0)
  assert.match(changed.assessment,/Review before running/)
})
