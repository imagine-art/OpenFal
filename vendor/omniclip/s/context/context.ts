import {AppCore, Context, Nexus, ZipAction, watch, signals} from "@benev/slate"

import {Media} from "./controllers/media/controller.js"
import {Timeline} from "./controllers/timeline/controller.js"
import {Compositor} from "./controllers/compositor/controller.js"
import {non_historical_state} from "./state.js"
import {HistoricalState, NonHistoricalState, State} from "./types.js"
import {historical_actions, non_historical_actions} from "./actions.js"

export class OmniContext extends Context {
	#non_historical_state =  watch.stateTree<NonHistoricalState>(non_historical_state)

	#non_historical_actions = ZipAction.actualize(this.#non_historical_state, non_historical_actions)

	#listen_for_state_changes() {
		watch.track(() => this.#core.state, (state) => {
			this.#updateAnimationTimeline(state)
		})
		watch.track(() => this.#core.state.effects, (effects) => {
			this.controllers.compositor.managers.animationManager.refreshAnimations(effects, this.state)
		})
	}

	#updateAnimationTimeline(state: HistoricalState) {
		const timelineDuration = Math.max(0, ...state.effects.map(effect => effect.start_at_position + (effect.end - effect.start)))
		this.controllers.compositor.managers.animationManager.updateTimelineDuration(timelineDuration)
	}

	// state tree with history
	#core: AppCore<HistoricalState, typeof historical_actions>

	get state(): State {
		return {...this.#non_historical_state.state, ...this.#core.state}
	}

	get actions() {
		return {
			...this.#non_historical_actions,
			...this.#core?.actions
		}
	}

	undo(state: State) {
		this.#core.history.undo()
		this.controllers.compositor.update_canvas_objects(this.state)
	}

	redo(state: State) {
		this.#core.history.redo()
		this.controllers.compositor.update_canvas_objects(this.state)
	}

	clear_project() {
		this.actions.remove_all_effects()
		this.controllers.compositor.canvas.clear()
		this.controllers.compositor.init_guidelines()
	}

	get history() {
		return this.#core.history.annals
	}

	is_webcodecs_supported = signals.op<any>()

	controllers: {
		timeline: Timeline,
		compositor: Compositor
		media: Media
	}

	#check_if_webcodecs_supported() {
		if(!window.VideoEncoder || !window.VideoFrame) {
			this.is_webcodecs_supported.setError("webcodecs-not-supported")
		} else {
			this.is_webcodecs_supported.setReady(true)
		}
	}
	
	ready: Promise<void>

    constructor(initial: HistoricalState, media: Media, history?: OmniContext["history"]) {
        super()
		this.#core = new AppCore({
			initial_state: history?.snapshots[0] ?? initial,
			history_limit: 64,
			actions_blueprint: ZipAction.blueprint<HistoricalState>()(historical_actions)
		})
		if (history) {
            // Replay cuts in Slate before binding the compositor to this project.
            const actions = this.#core.actions
            for (const snapshot of history.snapshots.slice(1)) actions.restore_cut(snapshot)
            if (history.snapshots.length) actions.restore_cut(initial)
            for (const action of [...history.future].reverse()) {
                const apply = actions[action.purpose[0] as keyof typeof actions] as (...args: any[]) => void
                apply(...action.params)
            }
            for (const _ of history.future) this.#core.history.undo()
        }
        this.#check_if_webcodecs_supported()
		const compositor = new Compositor(this.actions)
		this.controllers = {
			compositor,
			media,
			timeline: new Timeline(this.actions, media, compositor),
		}
		this.#listen_for_state_changes()
		this.ready = compositor.recreate(initial.effects, media)
	}
}

export const omnislate = new Nexus<OmniContext>()
export const {shadow_component, shadow_view, light_view, light_component} = omnislate
