import {css} from "@benev/slate"

export const styles = css`
	form {
		margin: .6em 0;
	}

	.placeholder {
		justify-content: center;
		align-items: center;

		& svg {
			width: 50px;
			height: 80px;
		}
	}

	.import-btn {
		display: flex;
		gap: 0.1em;
		letter-spacing: 0.5px;
		transition: opacity 0.5s ease 0s;
		color: inherit;
		cursor: pointer;

		&:hover {
			opacity: 0.8;
		}
	}
	
	.hide {
		display: none;
	}

	.media {
		display: flex;
		padding: .25em .25em 1.4em;
		max-height: 90%;
		flex-wrap: wrap;
		gap: 1em;
		overflow-y: scroll;
		overflow-x: hidden;

		& .box {
			align-self: start;
			aspect-ratio: 16/9;
			display: flex;
			flex-direction: column;
			min-width: 78px;
			flex: 40%;
			border: 1px solid #302f2f;
			border-radius: 2px;
			position: relative;

			& img {
				width: 100%;
				height: 100%;
				object-fit: fill;
			}

			& .media-element {
				position: relative;
				cursor: pointer;
				height: 100%;
				display: flex;
				justify-content: center;
				align-items: center;

				& .duration {
					display: flex;
					position: absolute;
					color: white;
					bottom: 0;
					left: 0;
				}

				& video {
					object-fit: fill;
					height: 100%;
					width: 100%;
				}

				& .add-btn {
                    bottom: 0;
					margin: 0.4em;
					display: flex; padding: 3px; position: absolute; right: 0;
					background: #333;
					border-radius: 7px;

					& svg {
						color: white;
					}
				}

				& .delete-btn {
                    top: 0;
					margin: 0.4em;
					display: flex; padding: 3px; position: absolute; right: 0;
					background: #333;
					border-radius: 7px;
					
					& svg {
						color: #ff9898;
					}
				}

				& svg {
					width: 20px;
					height: 20px;
					opacity: 0.5;

					&:hover {
						opacity: 0.7;
					}
				}
			}

			& .audio {
				& svg:not(.add-btn svg, .delete-btn svg) {
					width: 35%;
					height: 35%;
				}
				&:hover {
					& svg:not(.add-btn svg, .delete-btn svg) {
						opacity: 0.7;
					}
				}
			}

			& .media-name {
				position: absolute;
				bottom: -12px;
				white-space: nowrap;
				overflow: hidden;
				text-overflow: ellipsis;
				width: 100%;
				font-size: 0.6em;
			}

			&:hover {

				& .media-element {
					outline: 2px solid #3c3b3b;
					border-radius: 2px;
				}

				& .add-btn {
					display: flex;
					position: absolute;
					bottom: 0;
					right: 0;
				}

				& .delete-btn {
					display: flex;
					position: absolute;
					top: 0;
					right: 0;
				}
			}
		}
`
