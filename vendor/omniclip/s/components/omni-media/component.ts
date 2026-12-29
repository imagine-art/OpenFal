import {Op, html} from "@benev/slate"

import {styles} from "./styles.js"
import loadingSvg from "../../icons/loading.svg.js"
import addSvg from "../../icons/gravity-ui/add.svg.js"
import binSvg from "../../icons/gravity-ui/bin.svg.js"
import {shadow_component} from "../../context/context.js"
import importFileSvg from "../../icons/import-file.svg.js"
import {StateHandler} from "../../views/state-handler/view.js"
import audioWaveSvg from "../../icons/material-design-icons/audio-wave.svg.js"
import {Audio, AudioFile, Image, ImageFile, Video, VideoFile} from "./types.js"

export const OmniMedia = shadow_component(use => {
	use.watch(() => use.context.state)
	use.styles(styles)
	const media_controller = use.context.controllers.media
	const managers = use.context.controllers.compositor.managers
	const [media, setMedia, getMedia] = use.state<(Video | Image | Audio)[]>([])
	const [placeholders, setPlaceholders, getPlaceholders] = use.state<any[]>([])

	use.mount(() => {
		media_controller.get_imported_files().then(async media => {
			setPlaceholders(Array.apply(null, Array(media.length)))
			const video_files = media.filter(({kind}) => kind === "video") as VideoFile[]
			const image_files = media.filter(({kind}) => kind === "image") as ImageFile[]
			const audio_files = media.filter(({kind}) => kind === "audio") as AudioFile[]
			const video_elements = await media_controller.create_video_elements(video_files)
			const image_elements = media_controller.create_image_elements(image_files)
			const audio_elements = media_controller.create_audio_elements(audio_files)
			setMedia([...getMedia(), ...video_elements, ...image_elements, ...audio_elements])
			setPlaceholders([])
		})
		const unsub = media_controller.on_media_change(async (change) => {
			if(change.action === "added") {
				const video_files = change.files.filter(({kind}) => kind === "video") as VideoFile[]
				const image_files = change.files.filter(({kind}) => kind === "image") as ImageFile[]
				const audio_files = change.files.filter(({kind}) => kind === "audio") as AudioFile[]
				const video_elements = await media_controller.create_video_elements(video_files)
				const image_elements = media_controller.create_image_elements(image_files)
				const audio_elements = media_controller.create_audio_elements(audio_files)
				setMedia([...getMedia(), ...video_elements, ...image_elements, ...audio_elements])
				const placeholders = [...getPlaceholders()]
				placeholders.pop()
				setPlaceholders(placeholders)
			}
			if(change.action === "removed") {
				change.files.forEach(file => {
					const filtered = getMedia().filter(a => a.hash !== file.hash)
					setMedia(filtered)
				})
			}
			if(change.action === "placeholder") {
				setPlaceholders([...getPlaceholders(), ...Array.apply(null, Array(1))])
			}
		})
		return () => unsub()
	})

	const video_on_pointer = {
		enter(video: HTMLVideoElement) {
			video.play()
		},
		leave(video: HTMLVideoElement) {
			video.pause()
			video.currentTime = 0
		}
	}

	const render_video_element = (video: Video) => {
		return html`
			<div
				@pointerenter=${() => video_on_pointer.enter(video.element)}
				@pointerleave=${() => video_on_pointer.leave(video.element)}
				class="box"
			>
				<div class="media-element">
					${video.element}
					<button @click=${() => managers.videoManager.create_and_add_video_effect(video, use.context.state)} title="Add to timeline" class="add-btn">${addSvg}</button>
					<button @click=${() => media_controller.delete_file(video)} title="Remove file" class="delete-btn">${binSvg}</button>
				</div>
				<span class="media-name">${video.file.name}</span>
			</div>
		`
	}

	const render_image_element = (image: Image) => {
		return html`
			<div class="box"
			>
				<div class="media-element">
					${image.element}
					<button @click=${() => managers.imageManager.create_and_add_image_effect(image, use.context.state)} title="Add to timeline" class="add-btn">${addSvg}</button>
					<button @click=${() => media_controller.delete_file(image)} title="Remove file" class="delete-btn">${binSvg}</button>
				</div>
				<span class="media-name">${image.file.name}</span>
			</div>
		`
	}

	const render_audio_element = (audio: Audio) => {
		return html`
			<div class="box"
			>
				<div class="media-element audio">
					${audio.element}
					${audioWaveSvg}
					<button @click=${() => managers.audioManager.create_and_add_audio_effect(audio, use.context.state)} title="Add to timeline" class="add-btn">${addSvg}</button>
					<button @click=${() => media_controller.delete_file(audio)} title="Remove file" class="delete-btn">${binSvg}</button>
				</div>
				<span class="media-name">${audio.file.name}</span>
			</div>
		`
	}

	return StateHandler(use.context.is_webcodecs_supported.value, () => html`
		<form>
			<button type="button" class="import-btn" @click=${() => use.shadow.querySelector<HTMLInputElement>("#import")?.click()}>${importFileSvg} Add files</button>
			<input type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,audio/mpeg,audio/wav" id="import" class="hide" @change=${(e: Event) => media_controller.import_file(e.target as HTMLInputElement)}>
		</form>
		<div class="media">
			${placeholders.map(_ => html`<div class="box placeholder">${loadingSvg}</div>`)}
			${media.map((media) => {
				if(media.kind === "video")
					return render_video_element(media)
				if(media.kind === "image")
					return render_image_element(media)
				if(media.kind === "audio")
					return render_audio_element(media)
			})}
		</div>
	`)
})

