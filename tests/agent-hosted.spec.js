import { expect, test } from '@playwright/test'

test('hosted chat recovers a lost send and a saved approval across reconnects', async ({ page }) => {
  const sends = [], answers = []
  await page.route('https://**', (r) => r.abort())
  await page.route('http://127.0.0.1:8789/**', async (route) => {
    if (route.request().url().endsWith('/status')) return route.fulfill({ json: { providers: ['fal'], models: [] } })
    const body = route.request().postDataJSON()
    const response = {
      id: 'res', status: 'in_progress', fal: { phase: 'waiting_for_input', conversation_id: 'chat', sequence_number: 1 },
      output: [{ type: 'message', content: [{ type: 'output_text', text: 'Review the draft' }] }],
      artifacts: [], pending: [{ kind: 'approval', prompt: 'Generate this shot?', accepted_answers: ['approve', 'reject'], id: 'approval' }],
    }
    const data = {
      projects: [{ id: 'proj', name: 'Test studio' }], models: [], memory: { notes: [] }, documents: [],
      skills: [{ name: 'sketch' }], chats: [{ id: 'chat', title: 'Story' }], history: { data: [] },
    }
    if (body.action === 'send') {
      sends.push(body)
      if (sends.length === 1) return route.abort()
      data.send = response
    }
    if (body.action === 'answer' || body.action === 'check') {
      if (body.action === 'answer') answers.push(body)
      response.pending = []
      if (answers.length === 1) {
        response.fal.pending_submission = { input_request_id: 'approval', action: 'retry_input', error: { message: 'Retry approval' } }
      } else {
        response.status = 'completed'
        response.fal.phase = 'finished'
      }
      data[body.action] = response
    }
    expect(data[body.action]).toBeDefined()
    return route.fulfill({ json: { data: data[body.action] } })
  })
  const root = page.locator('.oc-agent')
  const open = async () => {
    await root.getByText('Set up provider key').click()
    await page.locator('[data-route="advanced"]').click()
    if (!(await page.locator('#manual').evaluate((el) => el.open))) await page.locator('#manual summary').click()
    await page.locator('#token').fill('test-connection')
    await page.locator('#pair button').click()
    await expect(page.locator('#hardware')).toBeVisible()
    await page.locator('#close').click()
    await root.getByLabel('Hosted project').selectOption('proj')
    await root.getByText('Story', { exact: true }).click()
  }
  await page.goto('/#agent/hosted')
  await open()
  await root.getByLabel('Activate skill').selectOption('sketch')
  await root.getByText('Start with a hosted tool').click()
  await root.getByText('Check connections').click()
  await expect(root.getByLabel('Message')).toHaveValue(/connected services/)
  await root.getByLabel('Message').fill('Plan a wide shot')
  page.on('dialog', (dialog) => dialog.accept())
  await root.getByText('Review & send · paid').click()
  await expect(root.getByText('Retry same request')).toBeVisible()
  await page.reload()
  await open()
  await root.getByText('Retry same request').click()
  await root.getByText('Approve paid action').click()
  await expect(root.getByText(/Retry approval/)).toBeVisible()
  await page.reload()
  await open()
  await root.getByText('Retry same request').click()
  await expect(root.getByText('completed · finished')).toBeVisible()
  expect(sends).toHaveLength(2)
  expect(sends[0]).toMatchObject({ skills: ['sketch'], text: 'Plan a wide shot', confirmed: true })
  expect(sends[1]).toEqual(sends[0])
  expect(answers).toHaveLength(2)
  expect(answers[0]).toMatchObject({ request: 'approval', answer: { kind: 'approval', decision: 'approve' } })
  expect(answers[1]).toEqual(answers[0])
  expect(answers[0].key).not.toBe(sends[0].key)
})
