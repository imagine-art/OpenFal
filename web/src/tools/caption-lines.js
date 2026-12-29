const words = new Intl.Segmenter(undefined, { granularity: 'word' })
const letters = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const opening = /^[\p{Ps}\p{Pi}]+$/u

// Split text at word boundaries for scripts written without spaces. Closing punctuation
// stays with the word before it and an opening bracket stays with the word after it.
function pieces(text) {
  const parts = []
  let lead = ''
  for (const { segment, isWordLike } of words.segment(text)) {
    if (opening.test(segment)) lead += segment
    else if (isWordLike || lead || !parts.length) {
      parts.push(lead + segment)
      lead = ''
    } else parts[parts.length - 1] += segment
  }
  if (lead) parts.push(lead)
  return parts
}

// Wrap at spaces first. Only text too wide for a line of its own is split further.
export function linesFor(text, ctx, width) {
  const fits = (value) => ctx.measureText(value).width <= width
  const lines = []
  let line = ''
  const add = (part, space = '') => {
    if (line && !fits(line + space + part)) {
      lines.push(line)
      line = part
    } else line = line ? line + space + part : part
  }
  for (const word of text.split(/\s+/)) {
    if (fits(word)) {
      add(word, ' ')
      continue
    }
    pieces(word).forEach((piece, i) => {
      const space = i ? '' : ' '
      if (fits(piece)) add(piece, space)
      else [...letters.segment(piece)].forEach(({ segment }, j) => add(segment, j ? '' : space))
    })
  }
  lines.push(line)
  return lines
}
