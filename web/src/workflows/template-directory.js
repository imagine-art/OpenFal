import { kinds, template, readGraph } from './graph.js'
import { copyName } from './saved.js'

const items = [
  [
    'film',
    'Short film',
    'Video',
    'studio-arc',
    'Turn a line of text into an image, a clip and a voiced edit.',
  ],
  ['story', 'Picture with a voice', 'Video', 'comic', 'Draw pixel art and narrate a short scene on device.'],
  ['clip', 'Moving captions', 'Video', 'cover', 'Build a movie from a few lines with timed text.'],
  ['variants', 'Campaign set', 'Image', 'packshots', 'Make a square crop and a tall layout from one scene.'],
  ['photo', 'Color and crop', 'Image', 'relight', 'Warm up a saved photo and frame a portrait.'],
  [
    'wan',
    'Lake in motion',
    'Video',
    'night-crossing',
    'Animate an illustrated landscape with a local model.',
  ],
  [
    'pair',
    'Two pictures in motion',
    'Video',
    'start-end',
    'Bring two photos together and animate their shared frame with Wan.',
  ],
  ['sprite', 'Little emblem', 'Image', 'game-intro', 'Draw, tint and enlarge a 16-pixel icon.'],
  ['talk', 'Voice note', 'Audio', 'soundscape', 'Turn a script into a leveled WAV for another project.'],
  ['ltx', 'Frame study', 'Video', 'video-scene', 'Use a starting picture with optional end-frame guidance.'],
  [
    'localEdit',
    'Change the light',
    'Image',
    'amber-dunes',
    'Redraw a scene with a second description on your computer.',
  ],
  ['comfyui', 'First picture', 'Image', 'figurine', 'Start with a prompt and the recommended local model.'],
  ['imagineRemix', 'Lantern reflections', 'Image', 'after-hours', 'Choose an ImagineArt model to add reflected lights to a landscape.'],
  ['imagineMovie', 'Drift across a lake', 'Video', 'animate', 'Choose an ImagineArt video model to animate a scene.'],
  [
    'remix',
    'Morning to evening',
    'Image',
    'after-hours',
    'Apply an instruction to an image with a paid service.',
  ],
  [
    'movie',
    'Forward motion',
    'Video',
    'animate',
    'Send a still and a camera direction to a paid video model.',
  ],
  ['browser', 'Landscape sketch', 'Image', 'violet-gate', 'Try a procedural landscape with no model files.'],
]
const engines = {
  browser: 'Landscape Studio',
  sprite: 'Mini Pixel Art',
  speech: 'Kokoro',
  wan: 'Wan 2.1',
  ltx: 'LTX 2.5',
  comfyui: 'Local images',
  localEdit: 'Local images',
  imagineEdit: 'ImagineArt edit',
  imagineAnimate: 'ImagineArt video',
  falAnimate: 'fal video',
  falEdit: 'fal image edit',
  clip: 'Browser encoder',
  pair: 'Photo layout',
}
export const starters = items.map(([id, name, category, art, summary]) => {
  const graph = readGraph(template(id))
  graph.name = name
  const models = [...new Set(graph.nodes.map((n) => engines[n.type]).filter(Boolean))]
  if (!models.length) models.push('Browser tools')
  const paid = graph.nodes.some((n) => kinds[n.type].paid)
  return { id, name, category, art, summary, models, paid, graph }
})
export const collectionKey = 'openfal.workflows.v1'
export function copies() {
  const all = JSON.parse(localStorage.getItem(collectionKey) || '[]')
  if (!Array.isArray(all))
    throw Error('Workflow storage is unavailable. Allow browser storage or use Export.')
  return all
}
export function keepCopy(source) {
  const all = copies()
  const graph = readGraph(source)
  graph.name = copyName(source.name, all)
  localStorage.setItem(collectionKey, JSON.stringify([graph, ...all]))
  return graph.name
}
