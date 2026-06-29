import { COOLDOWN_SOCKET_SEND_MAP, COOLDOWN_SOCKET_SEND_PLAYER } from "../../../shared/Constants.js";
import { sendMapUpdate, buildMapUpdateForPlayer } from "./sendMap.js";
import { sendPlayerUpdate } from "./sendPlayer.js";

/**
 * Player update/tick
 * --
 * Used to send frequent updates to the client:
 * - send `updateMap` contains full map state
 * - send `updatePlayer` contains full player state
 *
 * - Aggregated Updates (Batching)
 * - Delta Updates
 *
 * @param {import("../../../shared/models/Entity.js").Entity} player
 * @param {number} timestamp
 */
export default function onEntityUpdatePlayer(player, timestamp) {
	try {
		const ctrl = player.control
		const map = ctrl.map
		if (!ctrl.socket) return

		// TODO Aggregated Updates (Batching):
		// Core Concept: Multiple updates for different entities are combined into
		// a single packet before being sent to the client. This reduces the overhead of sending individual packets.
		// Implementation: The server buffers updates for a short period and
		// then packages them together into a single message.

		// TODO Delta Updates:
		// Core Concept: Instead of sending the complete state of an entity every
		// time it changes, the server sends only the differences (deltas) from
		// the previous update. For example, if an entity's position changes slightly,
		// the server only sends the change in coordinates, not the entire position.
		// Implementation: The server tracks the changes in entity properties
		// (position, rotation, health, etc.).
		// It then generates a small packet containing only the changed values.

		// send full map state update
		// so the client can update the map and it's entities
		// uses delta updates to update entity positions
		let deltaUpdates = null
		if (ctrl._socketSentMapUpdateCd.isExpired(timestamp) && map != null) {
			ctrl._socketSentMapUpdateCd.set(timestamp + COOLDOWN_SOCKET_SEND_MAP)
			// use cached map deltas computed by World
			const deltas = ctrl.world.getMapDeltas(map, timestamp)
			if (deltas && deltas.length > 0) {
				deltaUpdates = buildMapUpdateForPlayer(player, map, deltas)
			}
		}

		// send full player state update (e.g. every 1-10 seconds).
		// Note: This uses delta updates to update player state.
		let playerUpdate = null
		if (ctrl._socketSentPlayerUpdateCd.isExpired(timestamp)) {
			ctrl._socketSentPlayerUpdateCd.set(timestamp + COOLDOWN_SOCKET_SEND_PLAYER)
			playerUpdate = sendPlayerUpdate(player)
		}

		// send combined batch if both updates exist to reduce number of socket.send calls
		if (deltaUpdates != null && playerUpdate != null) {
			try {
				const batch = { type: 'batch', updates: [JSON.parse(deltaUpdates), JSON.parse(playerUpdate)] }
				ctrl.socket.send(JSON.stringify(batch))
			} catch (e) {
				// fallback to separate sends on parse/stringify error
				ctrl.socket.send(deltaUpdates)
				ctrl.socket.send(playerUpdate)
			}
		} else {
			if (deltaUpdates != null) ctrl.socket.send(deltaUpdates)
			if (playerUpdate != null) ctrl.socket.send(playerUpdate)
		}

		// TODO implement other player updates, like stats that needs to be more frequent?
		// skills, equipment, inventory, quests for example, does not need to be updated so frequently.

		// check if player is alive, for the rest of the function
		if (player.hp <= 0) return

		// automatic HP recovery
		// calculate how much hp to restore on each tick
		ctrl.autoRegenerate(timestamp)

		// find entities in nearby for an auto-attack
		ctrl.nearbyAutoAttack(timestamp)

		// continue following target if set
		if (ctrl._follow != null) {
			ctrl.follow(ctrl._follow, timestamp)
		}

		// continue moving to set position if set
		if (ctrl._moveTo != null) {
			ctrl.moveTo(ctrl._moveTo.x, ctrl._moveTo.y, timestamp)
		}

	} catch (/** @type {*} */ex) {
		console.error(`[Event.onEntityUpdatePlayer] "${player.name}" error:`, ex.message || ex || '[no-code]');
	}
}
