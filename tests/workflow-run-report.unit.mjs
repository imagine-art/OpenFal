import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRunReport } from '../web/src/workflows/run-report.js'

test('reports measured steps including reuse and failure without exporting graph values', () => {
  let time = 0
  const report = createRunReport(() => time)
  const steps = [{id:1,type:'text',prompt:'PRIVATE'}, {id:2,type:'image',apiKey:'secret'}, {id:3,type:'video'}]
  report.start(steps)
  assert.equal(report.snapshot(), undefined)
  report.report(steps[0], 'Reused')
  time = 20
  report.report(steps[1], 'Running')
  time = 40
  report.report(steps[1], 'Waiting for paid request')
  time = 80
  report.report(steps[1], 'Failed')
  report.report(steps[1], 'Done')
  time = 100
  report.finish(false)
  assert.deepEqual(report.snapshot(), {
    format:'openfal-workflow-run-report-v1', outcome:'Needs attention', durationMs:100,
    steps:[{order:1,type:'text',state:'Reused',durationMs:0},{order:2,type:'image',state:'Failed',durationMs:60},{order:3,type:'video',state:'Skipped'}]
  })
  assert.ok(!JSON.stringify(report.snapshot()).includes('PRIVATE'))
  assert.ok(!JSON.stringify(report.snapshot()).includes('secret'))
})
test('cancellation and a subsequent clean run do not retain old timings', () => {
  let time = 3
  const report = createRunReport(() => time)
  const first = {id:1,type:'image'}, second = {id:2,type:'video'}
  report.start([first,second])
  report.report(first,'Running')
  time = 24
  report.finish(true)
  assert.deepEqual(report.snapshot().steps, [{order:1,type:'image',state:'Stopped',durationMs:21},{order:2,type:'video',state:'Skipped'}])
  assert.equal(report.snapshot().outcome,'Stopped')
  report.start([second])
  assert.equal(report.snapshot(),undefined)
  report.report(second,'Running')
  time = 30
  report.report(second,'Done')
  report.finish(false)
  assert.deepEqual(report.snapshot().steps,[{order:1,type:'video',state:'Done',durationMs:6}])
  assert.equal(report.snapshot().outcome,'Complete')
})
