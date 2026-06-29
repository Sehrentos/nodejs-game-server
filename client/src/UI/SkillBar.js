import "./SkillBar.css"
import { throttle } from "../utils/index.js"
import { tags } from "../utils/seui.js"
import { sendSkill } from "../events/sendSkill.js"
import { SKILL_STATE } from "../../../shared/enum/Skill.js"
import { SKILL } from "../../../shared/data/SKILL.js"
import Events from "../Events.js"

const { div, button } = tags

const UPDATE_THROTTLE_DELAY = 1000

// get these from State.player.value.skills
// const skillList = [SKILL_ID.HEAL, SKILL_ID.STRIKE, SKILL_ID.TAME]

/**
 * toggle the .active class for a short time on the skill button for the given id
 * @param {HTMLElement} ui
 * @param {number} id
 * @param {"active"|"error"} type
 */
function toggleSkillUse(ui, id, type) {
	/** @type {HTMLButtonElement} */
	//@ts-ignore
	const btn = ui.querySelector(`button[data-skill-id="${id}"]`)
	if (!btn) return
	// remove previous active classes
	btn.classList.remove("active", "error")
	btn.classList.add(type)
	btn.disabled = true

	setTimeout(() => {
		try {
			btn.classList.remove("active", "error")
			btn.disabled = false
		} catch (_e) {/* silent */ }
	}, 250)
}

/**
 * An `.ui-skill-bar` component
 *
 * @param {import("../State.js").State} state
 *
 * @returns {HTMLElement}
 */
export function SkillBar(state) {
	let unsubscribe
	return div({
		class: "ui card ui-skill-bar centered-x open",
		"data-draggable": "true",
		oncreate: (event) => {
			/** @type {HTMLDivElement} */
			//@ts-ignore
			const ui = event.target
			// update skillbar UI from player state
			// use throttle to avoid updating too often
			unsubscribe = state.player.subscribe(throttle((player) => {
				if (!player.gid || !player.skills || player.skills.length === 0) {
					return ui.replaceChildren(
						button({ class: "skill-bar-button", }, "No skills"),
						button({ class: "open-skill-tree", }, "⁝⁝⁝")
					)
				}
				ui.replaceChildren(...(player.skills).map((id) => button({
					class: "skill-bar-button",
					"data-skill-id": String(id),
					title: SKILL[id]?.desc, // optional
				}, SKILL[id]?.name || "Unknown")),
					button({ class: "open-skill-tree", }, "⁝⁝⁝")
				)
			}, UPDATE_THROTTLE_DELAY), true)

			Events.on("ui-skillbar-skill-use",
				/** @param {import("../../../server/src/events/sendSkillUse.js").TSkillUsePacket} data */
				(data) => {
					if (!data) return;
					// const skill = SKILL[data.id] || SKILL[SKILL_ID.NONE];
					// const state = STATE[data.state] || STATE[SKILL_STATE.NONE];
					// @ts-ignore toggle UI active class for the given skill id when success
					toggleSkillUse(event.target, data.id, data.state === SKILL_STATE.OK ? "active" : "error")
				})
		},
		onunmount: () => {
			unsubscribe?.()
			Events.off("ui-skillbar-skill-use")
		},
		onclick: (event) => {
			/** @type {HTMLElement} */
			// @ts-ignore
			const target = event.target
			if (target == null) return
			// open skill tree
			if (target.classList.contains("open-skill-tree")) {
				// state.ui.get("skilltree")?.dispatchEvent(new Event("toggleskilltree"))
				Events.emit("ui-skill-tree-toggle")
				return
			}
			// skill button
			if (target.classList.contains("skill-bar-button")) {
				const id = Number(target.dataset['skillId'])
				if (!id) return
				state.socket?.send(sendSkill(id))
				toggleSkillUse(target, id, "active")
				return
			}
		},
		// /** @param {CustomEvent<import("../../../server/src/events/sendSkillUse.js").TSkillUsePacket>} event */
		// onskillbarupdate: (event) => {
		// 	if (!event.target) return
		// 	const data = event.detail
		// 	// const skill = SKILL[data.id] || SKILL[SKILL_ID.NONE];
		// 	// const state = STATE[data.state] || STATE[SKILL_STATE.NONE];
		// 	// @ts-ignore toggle UI active class for the given skill id when success
		// 	toggleSkillBar(event.target, data.id, data.state === SKILL_STATE.OK ? "active" : "error")
		// }
		// state.ui.get("skillbar")?.dispatchEvent(new CustomEvent("skillbarupdate", { detail: data }));
	})
}

export default SkillBar
