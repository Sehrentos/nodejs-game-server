/**
 * @typedef {Object} TPacketSchema
 * @prop {number} size
 * @prop {TField[]} fields
 *
 * @typedef {Object} TField
 * @prop {string} name The name of the field
 * @prop {string} type Supported types: uint8, float32, todo more types
 * @prop {number} offset The place in the buffer/view at which the value should be retrieved.
 * @prop {number} [endian] use 0=Little Endian or 1=Big Endian. default 0
 */

/**
 * Packet Types
 */
export const PacketTypes = {
	PLAYER_MOVE: 100,
}

/**
 * Packet Schema
 * @type {Object<number, TPacketSchema>}
 */
export const PacketSchema = {
	[PacketTypes.PLAYER_MOVE]: {
		size: 9, // type(1) + x(4) + y(4)
		fields: [
			{ name: 'type', type: 'uint8', offset: 0 },
			{ name: 'x', type: 'float32', offset: 1 },
			{ name: 'y', type: 'float32', offset: 5 },
		]
	}
}

// defining booleans
// Define your Bits (Powers of 2)
// export const PlayerFlags = {
//     IS_GROUNDED: 1,  // 00000001
//     IS_JUMPING:  2,  // 00000010
//     IS_SHOOTING: 4,  // 00000100
//     IS_CROUCHING: 8, // 00001000
// };
// // Packing the Bits (Client)
// // To send multiple states, you use the Bitwise OR (|) operator.
// let inputByte = 0;
// if (player.onGround) inputByte |= PlayerFlags.IS_GROUNDED;
// if (keys.space)      inputByte |= PlayerFlags.IS_JUMPING;
// // Now inputByte is a single number (e.g., 3) representing both states.
// const buffer = PacketManager.write(PacketTypes.PLAYER_MOVE, {
//     x: 10.5,
//     y: 20.2,
//     flags: inputByte
// });
// Unpacking the Bits (Server)
// To check a state, use the Bitwise AND (&) operator.
// const decoded = PacketManager.read(type, buffer);
// const isJumping = (decoded.flags & PlayerFlags.IS_JUMPING) !== 0;
// const isGrounded = (decoded.flags & PlayerFlags.IS_GROUNDED) !== 0;

/**
 * @module PacketManager
 * @desc Handles reading and writing packets.
 *
 * @example
 * // server
 * import { PacketManager } from './PacketManager.js';
 * socket.on('message', (data) => {
 *     // data is a Node.js Buffer
 *     const type = data[0]; // Shortcut: same as data.readUInt8(0)
 *     const decoded = PacketManager.read(type, data);
 *     console.log("Server received:", decoded.x, decoded.y);
 * });
 * @example
 * // client
 * import { PacketManager, PacketTypes } from './PacketManager.js';
 * const buffer = PacketManager.write(PacketTypes.PLAYER_MOVE, {
 *     type: 100, x: 1.5, y: 2.5
 * });
 * socket.send(buffer);
 */
export class PacketManager {
	/**
	 * Works in Browser & Node
	 * Converts a Node Buffer or ArrayBuffer into a DataView
	 * @param {Buffer|ArrayBuffer|DataView} data
	 */
	static getSafeView(data) {
		if (data instanceof DataView) return data;
		if (typeof Buffer !== 'undefined' && data instanceof Buffer) {
			return new DataView(data.buffer, data.byteOffset, data.byteLength);
		}
		if (Uint8Array && data instanceof Uint8Array) {
			return new DataView(data.buffer, data.byteOffset, data.byteLength);
		}
		if (data instanceof ArrayBuffer) {
			// If it's a raw ArrayBuffer
			return new DataView(data);
		}
		// fallback: If it's a Node.js Buffer, we need to handle the offset and length correctly
		if (data.buffer) {
			return new DataView(data.buffer, data.byteOffset, data.byteLength);
		}
		throw new Error('Invalid data type');
	}

	/**
	 * Reads a packet from the raw data.
	 * @param {number} type the packet type
	 * @param {Buffer|ArrayBuffer|DataView} rawData the raw data to read from
	 * @returns {Object} the read packet data
	 */
	static read(type, rawData) {
		const view = this.getSafeView(rawData);
		/** @type {TPacketSchema} */
		const schema = PacketSchema[type];
		const result = {};

		schema.fields.forEach(f => {
			if (f.type === 'uint8') result[f.name] = view.getUint8(f.offset);
			if (f.type === 'float32') result[f.name] = view.getFloat32(f.offset, f.endian ? false : true);
		});

		return result;
	}

	/**
	 * Writes a packet into a raw Buffer.
	 * @param {number} type the packet type
	 * @param {Object} data the packet data to write
	 * @returns {ArrayBuffer} the raw Buffer containing the written packet data
	 * @example
	 * const buffer = PacketManager.write(100, { type: 100, x: 1.5, y: 2.5 });
	 * const buffer = PacketManager.write(100, { x: 1.5, y: 2.5 }); // same as above
	 * const buffer = PacketManager.write(PacketTypes.PLAYER_MOVE, { x: 1.5, y: 2.5 });
	 */
	static write(type, data) {
		/** @type {TPacketSchema} */
		const schema = PacketSchema[type];
		const buffer = new ArrayBuffer(schema.size);
		const view = new DataView(buffer);

		// schema.fields.forEach(f => {
		// 	if (f.type === 'uint8') view.setUint8(f.offset, data[f.name]);
		// 	if (f.type === 'float32') view.setFloat32(f.offset, data[f.name], f.endian ? false : true);
		// });

		schema.fields.forEach(f => {
			// Automatically inject the 'type' into the buffer at the correct offset
			if (f.name === 'type') {
				view.setUint8(f.offset, type);
			} else if (f.type === 'uint8') {
				view.setUint8(f.offset, data[f.name]);
			} else if (f.type === 'float32') {
				view.setFloat32(f.offset, data[f.name], f.endian ? false : true);
			}
		});

		return buffer;
	}
}
