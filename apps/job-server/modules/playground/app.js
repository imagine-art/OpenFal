const $ = (id) => document.getElementById(id);
let models = [];
let results = [];
const cards = new Map();

function element(tag, properties = {}, ...children) {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children);
  return node;
}

async function api(path, options) {
  const response = await fetch(path, options);
  // With access keys enabled, reloading leads to the sign-in page.
  if (response.status === 401) location.reload();
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || `Request failed (${response.status})`);
  return body;
}

const post = (path, body) => api(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

const readDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read the file'));
    reader.readAsDataURL(file);
  });

/** Add results that are not listed yet, keeping the current choice. */
function listResults(select) {
  const listed = new Set([...select.options].map((option) => option.value));
  for (const file of results) {
    if (!listed.has(file.url)) select.append(element('option', { value: file.url, textContent: `${file.name} (${file.url.split('/')[2].slice(0, 8)})` }));
  }
}

function control(name, field) {
  if (field.type === 'file') {
    const upload = element('input', { type: 'file' });
    const previous = element('select', { className: 'previous' }, element('option', { value: '', textContent: 'or pick an earlier result' }));
    listResults(previous);
    return { nodes: [upload, previous], value: async () => (upload.files[0] ? readDataUrl(upload.files[0]) : previous.value || undefined) };
  }
  if (field.type === 'boolean') {
    const box = element('input', { type: 'checkbox', checked: Boolean(field.default) });
    return { nodes: [box], value: async () => box.checked };
  }
  let input;
  if (field.options) {
    input = element('select');
    if (field.default === undefined && !field.required) input.append(element('option', { value: '', textContent: 'default' }));
    for (const option of field.options) input.append(element('option', { value: option, textContent: option }));
  } else if (field.multiline) {
    input = element('textarea');
  } else {
    input = element('input', { type: field.type === 'number' ? 'number' : 'text', step: 'any' });
    if (field.min !== undefined) input.min = field.min;
    if (field.max !== undefined) input.max = field.max;
  }
  if (field.default !== undefined) input.value = field.default;
  input.required = Boolean(field.required);
  input.name = name;
  return { nodes: [input], value: async () => (input.value === '' ? undefined : field.type === 'number' ? Number(input.value) : input.value) };
}

let controls = {};

function showModel() {
  const model = models.find((candidate) => candidate.id === $('model').value);
  controls = {};
  $('fields').replaceChildren();
  $('about').textContent = model?.description ?? '';
  $('submit').disabled = !model;
  for (const [name, field] of Object.entries(model?.inputs ?? {})) {
    controls[name] = control(name, field);
    const label = element('label', {}, name + (field.required ? ' *' : ''), ...controls[name].nodes);
    if (field.description) label.append(element('span', { className: 'hint', textContent: field.description }));
    $('fields').append(label);
  }
}

function preview(file) {
  const kind = file.contentType.split('/')[0];
  const link = element('a', { href: file.url, download: file.name, textContent: `Download ${file.name}` });
  if (kind === 'image') return element('div', {}, element('img', { src: file.url, alt: file.name }), link);
  if (kind === 'video') return element('div', {}, element('video', { src: file.url, controls: true, playsInline: true }), link);
  if (kind === 'audio') return element('div', {}, element('audio', { src: file.url, controls: true }), link);
  return element('div', {}, link);
}

function card(job) {
  const head = element('div', { className: 'head' }, element('strong', { textContent: job.model }), element('span', { textContent: job.status }));
  const text = Object.entries(job.input)
    .filter(([, value]) => !String(value).startsWith('data:'))
    .map(([name, value]) => `${name}: ${value}`)
    .join(' · ');
  const item = element('li', {}, head, element('div', { className: 'hint', textContent: text }));
  if (job.error) item.append(element('p', { className: 'error', textContent: job.error }));
  for (const file of job.output?.files ?? []) item.append(preview(file));
  if (job.status === 'queued' || job.status === 'running') {
    const cancel = element('button', { type: 'button', textContent: 'Cancel' });
    cancel.onclick = () => post(`/v1/jobs/${job.id}/cancel`, {}).then(refresh).catch(showError);
    item.append(cancel);
  } else {
    const remove = element('button', { type: 'button', textContent: 'Delete' });
    remove.onclick = () => deleteJob(job.id).catch(showError);
    item.append(remove);
  }
  return item;
}

async function deleteJob(id) {
  if (!confirm('Delete this job and its result files?')) return;
  $('error').textContent = '';
  await api(`/v1/jobs/${id}`, { method: 'DELETE' });
  cards.delete(id);
  // Its results can no longer be picked as input.
  document.querySelectorAll(`select.previous option[value^="/files/${id}/"]`).forEach((option) => option.remove());
  await refresh();
}

function showError(error) {
  $('error').textContent = error.message;
}

async function refresh() {
  const { jobs } = await api('/v1/jobs?limit=30');
  $('empty').hidden = jobs.length > 0;
  results = jobs.flatMap((job) => job.output?.files ?? []);
  document.querySelectorAll('select.previous').forEach(listResults);
  // Cards are only rebuilt when a job changes, so playing media is not reset.
  const nodes = jobs.map((job) => {
    let entry = cards.get(job.id);
    if (entry?.status !== job.status) {
      entry = { status: job.status, node: card(job) };
      cards.set(job.id, entry);
    }
    return entry.node;
  });
  const list = $('jobs');
  nodes.forEach((node, index) => {
    if (list.children[index] !== node) list.insertBefore(node, list.children[index] ?? null);
  });
  while (list.children.length > nodes.length) list.lastChild.remove();
}

$('model').onchange = showModel;
$('form').onsubmit = async (event) => {
  event.preventDefault();
  $('error').textContent = '';
  $('submit').disabled = true;
  try {
    const input = {};
    for (const [name, field] of Object.entries(controls)) {
      const value = await field.value();
      if (value !== undefined) input[name] = value;
    }
    await post('/v1/jobs', { model: $('model').value, input });
    await refresh();
  } catch (error) {
    showError(error);
  } finally {
    $('submit').disabled = false;
  }
};

async function main() {
  await refresh();
  ({ models } = await api('/v1/models'));
  $('model').replaceChildren(...models.map((model) => element('option', { value: model.id, textContent: model.title })));
  showModel();
  const poll = () => refresh().catch(showError).finally(() => setTimeout(poll, 1500));
  setTimeout(poll, 1500);
}

main().catch(showError);
