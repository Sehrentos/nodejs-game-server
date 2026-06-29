import "./Inventory.css"
import { tags } from "../utils/seui.js"
import Events from "../Events.js"

const { div, header, ul, li } = tags

/**
 * An `.ui-inventory` component
 *
 * Events:
 * - ui-inventory-toggle
 *
 * @param {import("../State.js").State} state
 */
export function Inventory(state) {
	return div(
		{
			class: "ui card ui-inventory",
			"data-draggable": "true",
			oncreate: (e) => {
				// listen for the toggle event
				Events.on("ui-inventory-toggle", () => {
					//@ts-ignore
					e.target.classList.toggle("open")
				})
			}
		},
		header("Inventory"),
		ul({
			oncreate: (e) => {
				// subscribe to player changes for updates
				state.player.subscribe((player) => {
					/** @type {HTMLElement} */
					//@ts-ignore
					const ui = e.target
					if (!player.gid || player.inventory.length === 0) {
						ui.replaceChildren(li({ class: "no-items" }, "No items..."))
						return
					}
					ui.replaceChildren(...player.inventory.map(item => li(
						div({ class: "item-name" }, item.name),
						div({ class: "item-amount" }, `Amount: ${item.amount}`)
					)))
				}, true)
			}
		})
	)
}

export default Inventory
