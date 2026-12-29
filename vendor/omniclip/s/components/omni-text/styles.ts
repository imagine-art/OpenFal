import {css} from "@benev/slate"

export const styles = css`
	:host {
		display: block;
		overflow: auto;
	}

	.examples {
		display: flex;

		& .example {
			background: black;
			font-size: 1.5em;
			border-radius: 5px;
			margin: .25em; width: 100%;
			padding: .45em .6em;
			position: relative;
			
			&:hover {
				& .add-btn {
					display: flex;
				}
			}

			& .add-btn {
				margin: 0.4em;
				display: flex;
				border-radius: 7px;
				position: absolute;
				bottom: 0;
				right: 0;
				cursor: pointer;

				& svg {
					width: 25px;
					height: 25px;
					opacity: 0.5;
					color: white;

					&:hover {
						opacity: 0.7;
					}
				}
			}
		}
	}
`
