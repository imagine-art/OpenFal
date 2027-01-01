// Keep example generation independent of any credentials configured in the studio.
// These are the same queue methods used by runtime/adapters/fal-queue.mjs.
const sensitive = /(^|_)(authorization|password|secret|token|api_?key|access_?key|credentials?)(_|$)/i
export function exampleInput(value) {
  return JSON.parse(JSON.stringify(value, (key, v) => {
    if (sensitive.test(key)) return 'YOUR_PRIVATE_VALUE'
    if (typeof v === 'string' && (/^(data|blob):/i.test(v) || /^https?:\/\/[^/]+@/i.test(v) ||
      /^https?:\/\/.*[?#]/i.test(v))) return 'YOUR_FILE_URL'
    return v
  }))
}

function readQueueURL(name, options = '') {
  // Use the URLs returned by the service. A nested model's queue lives on
  // its parent path. Keep the authorization header on the queue host.
  // zsh, the macOS default, reads `read -p` as a coprocess. Prompt with printf.
  return `printf 'Paste ${name.toLowerCase()}: ' >&2 && read -r ${name} &&
case "$${name}" in
  https://queue.fal.run/*) curl --fail-with-body --globoff ${options}"$${name}" -H "Authorization: Key $FAL_KEY" ;;
  *) echo "Use the queue.fal.run address from your receipt." >&2 ;;
esac`
}
export function javascriptValue(json) {
  // An object literal interprets __proto__ differently from JSON.
  return json.includes('"__proto__":') ? 'JSON.parse(' + JSON.stringify(json) + ')' : json
}
export function exampleQueue(id, language, input, first) {
  const name = JSON.stringify(id)
  const json = JSON.stringify(input, null, 2)
  if (language === 'Python')
    return {
      submit: 'import fal_client, json\n\njob = fal_client.submit(' + name +
        ', arguments=json.loads(' + JSON.stringify(json) + '))\nprint(job.request_id)',
      status: 'state = job.status(with_logs=True)\nprint(state)',
      result: 'result = job.get()\nprint(result)',
      cancel: 'job.cancel()',
      error: 'try:\n    print(job.status(with_logs=True))\nexcept Exception as error:\n    print(job.request_id, type(error).__name__)\n    raise',
      upload: 'import fal_client\nurl = fal_client.upload_file("input.png")\nprint(url)',
    }
  if (language === 'cURL') {
    const status = readQueueURL('STATUS_URL')
    return {
      submit: first,
      status,
      result: readQueueURL('RESPONSE_URL'),
      cancel: readQueueURL('CANCEL_URL', '-X PUT '),
      error: '(' + status + '\n) || { echo "Check the saved request ID before retrying." >&2; exit 1; }',
      upload: 'printf "data:image/png;base64,"\nbase64 < input.png | tr -d "\\r\\n"\nprintf "\\n"',
    }
  }
  if (language !== 'JavaScript') throw Error('Unsupported language')
  const query = 'fal.queue.status(' + name + ', {requestId: request_id, logs: true})'
  return {
    submit: 'import { fal } from "@fal-ai/client"\n\nconst { request_id } = await fal.queue.submit(' +
      name + ', {input: ' + javascriptValue(json) + '})\nconsole.log(request_id)',
    status: 'const state = await ' + query + '\nconsole.log(state.status)',
    result: 'const result = await fal.queue.result(' + name + ', {requestId: request_id})\nconsole.log(result.data)',
    cancel: 'await fal.queue.cancel(' + name + ', {requestId: request_id})',
    error: 'try {\n  console.log(await ' + query + ')\n} catch (error) {\n  console.error(request_id, error.status, error.message)\n  throw error\n}',
    upload: 'import { fal } from "@fal-ai/client"\nimport { readFile } from "node:fs/promises"\n' +
      'const file = new File([await readFile("input.png")], "input.png", { type: "image/png" })\n' +
      'console.log(await fal.storage.upload(file))',
  }
}

export function localQueueExample(app, draft, language, origin) {
  if (!/^[a-z][a-z0-9-]{0,47}$/.test(app.name) || app.paused) throw Error('Choose an active deployment.')
  if (!/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(origin) || !Number(new URL(origin).port))
    throw Error('Use a loopback runner.')
  const endpoint = 'local/' + app.name
  const prompt = typeof draft.prompt === 'string' && draft.prompt.trim() ? draft.prompt : 'A pine forest at sunrise'
  const { seed } = draft
  const input = { prompt: prompt.slice(0, 1500) }
  if (Number.isInteger(seed) && seed >= 0 && seed <= 2147483647) input.seed = seed
  const json = JSON.stringify(input, null, 2)
  if (language === 'cURL')
    return 'curl --fail-with-body ' + origin + '/' + endpoint +
      ' -H "Authorization: Bearer $STUDIO_TOKEN" -H "Content-Type: application/json" --data-binary @- <<\'OPENFAL\'\n' +
      json + '\nOPENFAL'
  if (language === 'Python')
    return 'import json, os, requests, time\n\n' +
      'url = "' + origin + '/' + endpoint + '"\n' +
      'headers = {"Authorization": "Bearer " + os.environ["STUDIO_TOKEN"]}\n' +
      'job = requests.post(url, headers=headers, json=json.loads(' + JSON.stringify(json) +
      '), timeout=20, allow_redirects=False)\njob.raise_for_status()\n' +
      'result = url + "/requests/" + job.json()["request_id"]\nprint(result)\n' +
      'while True:\n    state = requests.get(result + "/status", headers=headers, timeout=20, allow_redirects=False)\n' +
      '    state.raise_for_status()\n    if state.json()["status"] == "COMPLETED":\n        break\n    time.sleep(1)\n' +
      'output = requests.get(result, headers=headers, timeout=60, allow_redirects=False)\noutput.raise_for_status()\nprint(output.json())'
  return 'import { localClient } from "./runtime/local-client.mjs"\n' +
    'const client = localClient(process.env.STUDIO_TOKEN, ' + Number(new URL(origin).port) + ')\n' +
    'const result = await client.subscribe("' + endpoint + '", { input: ' + json +
    ', onEnqueue: id => console.log(id) })\nconsole.log(result.data)'
}
