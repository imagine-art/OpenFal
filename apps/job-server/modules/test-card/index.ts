import type { Module } from '../../src/types.ts';

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** A model that needs no GPU or API key, for trying the job lifecycle. */
const testCard: Module = {
  id: 'test-card',
  models: [
    {
      id: 'test-card',
      title: 'Test card',
      description: 'Draws your text on a coloured card. Not an AI model: it checks that jobs run.',
      inputs: {
        text: { type: 'string', required: true, description: 'Text to draw' },
        color: { type: 'string', default: 'indigo', options: ['indigo', 'teal', 'crimson', 'black'] },
      },
      async run(input, ctx) {
        const text = escape(String(input.text).slice(0, 80));
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="576" viewBox="0 0 1024 576"><rect width="1024" height="576" fill="${input.color}"/><text x="512" y="300" fill="white" font-family="sans-serif" font-size="48" text-anchor="middle">${text}</text></svg>`;
        return { files: [ctx.saveFile('card.svg', svg)] };
      },
    },
  ],
};

export default testCard;
