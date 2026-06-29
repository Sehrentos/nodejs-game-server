import "./SkillTree.css"
import { throttle } from "../utils/index.js"
import { tags } from "../utils/seui.js"
import { SKILL } from "../../../shared/data/SKILL.js"
import Events from "../Events.js"

const { div, span, header, button } = tags

const UPDATE_THROTTLE_DELAY = 5000

/**
 * Toggle visibility
 * @param {boolean} [visible] optional. set visibility with boolean or use toggle when undefined
 */
function toggle(visible) {
	const ui = document.querySelector(".ui-skill-tree")
	if (!ui) return
	switch (visible) {
		case true:
			ui.classList.add("open")
			break;
		case false:
			ui.classList.remove("open")
			break;
		default:
			ui.classList.toggle("open")
			break;
	}
}

/**
 * An `.ui-skill-tree` component
 *
 * @param {import("../State.js").State} state
 *
 * @returns {HTMLElement}
 */
export default function SkillTreeUI(state) {
	let unsubscribe
	return div(
		{
			class: "ui card ui-skill-tree",
			"data-draggable": "true",
			onclick: (event) => {
				//@ts-ignore
				if (!event.target || !event.target.closest("button.close")) return;
				toggle(false)
			},
			oncreate: (event) => {
				Events.on("ui-skill-tree-toggle", toggle)
				// update skillbar UI from player state
				// use throttle to avoid updating too often
				unsubscribe = state.player.subscribe(throttle((player) => {
					/** @type {HTMLDivElement} */
					//@ts-ignore
					const ui = event.target
					if (!player.gid || !player.skills || player.skills.length === 0) {
						return ui.querySelector("div.content")?.replaceChildren(
							div("No skills yet...")
						)
					}
					// map skill data to the ui
					ui.querySelector("div.content")?.replaceChildren(
						...Object.keys(SKILL)
							.filter(id => player.skills.includes(Number(id)))
							.map((key) => div({ class: "skill" },
								div({ class: "name" }, SKILL[key].name),
								div({ class: "desc" }, SKILL[key].desc),
								// div({class:"icon"}, SKILL[key].icon),
							))
					)
				}, UPDATE_THROTTLE_DELAY), true)
			}
		},
		header(
			span("Skill Tree"),
			button({ class: "close" }, "X"),
		),
		div({ class: "content" })
	)
}
