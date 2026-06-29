import "./Accordion.css"
import { tags } from "../utils/seui.js"
import Events from "../Events.js"

const { div } = tags

/**
 * Toggle accordion content visibility
 * @param {Object} props
 * @param {string} [props.id] - The ID of the accordion to toggle.
 * @returns
 */
function toggle(props = {}) {
	try {
		document.querySelector(`#ui-accordion-${props.id} div.content`)?.classList?.toggle("open")
	} catch (e) {
		// do nothing
	}
}

/**
 * An `.ui-accordion` component that can be expanded or collapsed to show or hide content.
 * Usage:
 * ```js
 * AccordionUI({ id: "myId" }, "Accordion title", "Accordion content")
 * ```
 *
 * It listens for the `ui-accordion-toggle` event to toggle its visibility.
 * Usage:
 * ```js
 * Events.emit("ui-accordion-toggle", { id: "myId" });
 * ```
 *
 * @param {Object} props - The properties for the accordion.
 * @param {string} [props.id] - A identifier for the accordion instance.
 * @param {boolean} [props.isOpen] - Whether the accordion is initially open or closed.
 */
export default function Accordion(props = {}, ...children) {
	const key = props.id || String(performance.now()).replace(".", "-")

	return div(
		{
			id: "ui-accordion-" + key,
			class: "ui-accordion",
			oncreate: () => {
				Events.on('ui-accordion-toggle', toggle);
			},
			onunmount: () => {
				Events.off('ui-accordion-toggle', toggle);
			},
			onclick: (e) => {
				e.stopPropagation()
				//@ts-ignore
				if (!e.target || !e.target.closest("div.header")) return;
				//@ts-ignore
				e.currentTarget.querySelector("div.content").classList.toggle("open")
			}
		},
		div({
			class: "header",
			"aria-expanded": props.isOpen, // ARIA for screen readers
			"aria-controls": "accordion-content-" + key // Link header to content
		}, children[0]),
		div({
			id: "accordion-content-" + key,
			class: `content ${props.isOpen ? "open" : ""}`
		}, children[1])
	)
}
