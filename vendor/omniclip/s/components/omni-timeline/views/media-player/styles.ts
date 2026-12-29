import {css} from "@benev/slate"

export const styles = css`
	:host {display:block; position:relative; height:100%;}

	.flex {
		display: flex;
		justify-content: center;
		height: 100%;
		width: 100%;
		flex-direction: column;
	}

	.project-name {
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0.5em;

		& .box {
			display: flex;
			align-items: center;
			border: 1px solid;
			border-radius: 10px;

			& .icons {
				display: flex;
				cursor: pointer;

				& .check {
					display: flex;
					color: green;
				}
			}

			& input {
				background: none;
				border: none;
				padding: 0.5em;
			}

			& svg {
				margin: 0.5em;
			}
		}
	}

	canvas {
		height: 100% !important;
		width: 100% !important; position:absolute !important; inset:0; touch-action:none;
	}

	.lower-canvas {
		background: black;
	}

	.canvas-container {
		position: relative;
		aspect-ratio: var(--film-ratio, 16/9);
		height: 100%;
	}

	.upper-canvas {
		z-index: 100;
	}

	figure {
		position: relative;
		min-height: 0;
        margin: auto;
        height: min(calc(100cqh - 50px), calc(100cqw / var(--film-aspect)));
        max-width: 100%;
        max-height: calc(100% - 48px);
		aspect-ratio: var(--film-ratio, 16/9);
		display: flex;
		justify-content: center;
	}
	
	video {
		width: 100%;
	}

	.controls {
		display: flex;
		justify-content: center;
		width: 100%;
		margin: 0.5em 0;
		z-index: 999;

		& button {
			display: flex;
			align-items: center;
		}

		& .fs {
			position: absolute;
			right: 1em;
		}
	}

	.controls[data-state="hidden"] {
		display: none;
	}

	.controls[data-state="visible"] {
		display: block;
	}

	.controls > *:first-child {
		margin-left: 0;
	}

	.controls .progress {
		cursor: pointer;
		width: 75.390625%;
	}

	.controls button {
		border: none;
		cursor: pointer;
		background: transparent;
		background-size: contain;
		background-repeat: no-repeat;
		display: flex;
		justify-content: center;
	}

	.controls button:hover,
	.controls button:focus {
		opacity: 0.5;
	}
	.controls progress {
		display: block;
		width: 100%;
		height: 81%;
		margin-top: 0.125rem;
		border: none;
		color: #0095dd;
		-moz-border-radius: 2px;
		-webkit-border-radius: 2px;
		border-radius: 2px;
	}

	.controls progress::-moz-progress-bar {
		background-color: #0095dd;
	}

	.controls progress::-webkit-progress-value {
		background-color: #0095dd;
	}
`
