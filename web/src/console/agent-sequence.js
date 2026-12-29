import { editFilm } from '../tools/film-editor.js'

// The original project shelf keeps its name so earlier cuts remain accessible.
export function sequence(signal, media) {
  editFilm(signal, { media, shelf: 'Agent sequence' })
}
