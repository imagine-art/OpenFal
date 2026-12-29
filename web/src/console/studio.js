export const editor = async (ctx) => (await import('./editor.js')).editor(ctx)
export const training = async (context) => (await import('./training.js')).training(context)
export { agent } from './agent.js'
