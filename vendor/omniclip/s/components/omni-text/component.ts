import {Op, html} from "@benev/slate"

import {styles} from "./styles.js"
import addSvg from "../../icons/gravity-ui/add.svg.js"
import {shadow_component} from "../../context/context.js"
import {StateHandler} from "../../views/state-handler/view.js"

export const OmniText = shadow_component(use => {
	use.styles(styles)
	use.watch(() => use.context.state)
	const manager = use.context.controllers.compositor.managers.textManager

	return StateHandler(use.context.is_webcodecs_supported.value, () => html`
		<div class="examples">
			<div class="example">
				<span style="color: #e66465; font-family: inherit;" class="text">
					Title
				</span>
				<button title="Add a title" @click=${() => manager.create_and_add_text_effect(use.context.state)} class="add-btn">${addSvg}</button>
			</div>
		</div>
	`)
})
