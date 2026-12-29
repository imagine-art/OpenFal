import {pub} from "@benev/slate"
import {Video, VideoFile, AnyMedia, ImageFile, Image, AudioFile, Audio} from "../../../components/omni-media/types.js"

// The host owns each project's source files. Deleted media stays available
// to the undo history while the project is open.
export class Media extends Map<string, File> {
    on_media_change = pub<{files: AnyMedia[], action: "removed" | "added" | "placeholder"}>()

    constructor(public files: AnyMedia[], public import_file: (input: HTMLInputElement) => void, public delete_file: (item: AnyMedia) => void) {
        super(files.map(({hash, file}) => [hash, file]))
    }
    async are_files_ready() {return true}
    async get_file(hash: string) {return this.get(hash)}
    async get_imported_files() {return this.files}

	create_video_thumbnail(video: HTMLVideoElement): Promise<string> {
		const canvas = document.createElement("canvas")
		canvas.width = 150
		canvas.height = 50
		const ctx = canvas.getContext("2d")
				const f = (resolve: (url: string) => void) => {
			ctx?.drawImage(video, 0, 0, 150, 50)
			const url = canvas.toDataURL()
			resolve(url)
		}
		return new Promise<string>((resolve, reject) => {
			video.addEventListener("error", () => reject(Error("Could not load the video.")), {once:true})
			video.addEventListener("loadeddata", () => f(resolve), {once:true})
		})
	}

	create_image_elements(files: ImageFile[]) {
		const images: Image[] = files.map(({file, hash}) => {
			const image = document.createElement("img")
			const url = URL.createObjectURL(file)
			image.src = url
			return {element: image, file, hash, kind: "image", url}
		})
		return images
	}

	create_audio_elements(files: AudioFile[]) {
		const audios: Audio[] = files.map(({file, hash, duration}) => {
			const audio = document.createElement("audio")
			const url = URL.createObjectURL(file)
			audio.src = url
			audio.load()
			return {element: audio, file, hash, duration, kind: "audio", url}
		})
		return audios
	}

	async create_video_elements(files: VideoFile[]) {
		const videos: Video[] = []
		for(const {file, hash, frames, duration} of files) {
			const video = document.createElement('video')
			video.src = URL.createObjectURL(file)
			video.playsInline = true
			video.muted = true
			video.load()
			const url = await this.create_video_thumbnail(video)
			videos.push({element: video, file, hash, kind: "video", thumbnail: url, frames, duration})
		}
		return videos
	}

}
