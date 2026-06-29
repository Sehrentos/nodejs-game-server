import Observable from "./utils/Observable.js";
import { DIR, RANGE, SIZE, TYPE } from '../../shared/enum/Entity.js'
import { MAP_ID, MAP_NAME } from '../../shared/enum/WorldMap.js'
import { WorldMap } from '../../shared/models/WorldMap.js'
import { NPCS } from '../../shared/data/NPCS.js'
import { SPR_ID } from '../../shared/enum/Sprite.js'
import { Entity } from "../../shared/models/Entity.js";
import { ITEMS } from "../../shared/data/ITEMS.js";

/**
 * Game state constainer
 *
 * TEST MODE: This is a test version of the State class for testing
 */
export class State {
	constructor() {
		/**
		 * Page root element that contains all game UI
		 * @type {null|HTMLElement}
		 */
		this.root = null

		// /** @type {import("./locale/locale.js").TLocale|null} */
		// this.locale= null

		/**
		 * Game UI elements / components
		 * @type {Map<string, HTMLElement>}
		 */
		this.ui = new Map()

		/**
		 * The renderer for the game
		 * @type {import("./Renderer.js").default|null}
		 */
		this.renderer = null

		/**
		 * The key control for the game
		 * @type {import("./control/KeyControl.js").default|null}
		 */
		this.keyControl = null

		/**
		 * The touch control for the game
		 * @type {import("./control/TouchControl.js").default|null}
		 */
		this.touchControl = null

		/**
		 * Authentication state
		 * @type {import("./Auth.js").Auth|null}
		 */
		this.auth = null

		/**
		 * WebSocket controller
		 * @type {import("./control/SocketControl.js").default|null}
		 */
		this.socket = null

		/**
		 * Player state
		 * @type {Observable<null|import("../../shared/models/Entity.js").Entity>}
		 */
		this.player = new Observable(new Entity({
			type: TYPE.PLAYER,
			gid: `123-456-789`, // for testing only
			spriteId: SPR_ID.PLAYER_MALE,
			name: 'TestPlayer',
			lastMap: MAP_ID.LOBBY_TOWN,
			lastX: 1000,
			lastY: 700,
			size: SIZE.MEDIUM,
			dir: DIR.DOWN,
			hp: 200,
			hpMax: 200,
			mp: 100,
			mpMax: 100,
			level: 1,
			jobLevel: 1,
			baseExp: 0,
			jobExp: 0,
			money: 0,
			range: RANGE.SHORT,
			atk: 10,
			atkMultiplier: 1,
			mAtk: 10,
			mAtkMultiplier: 1,
			eAtk: 10,
			eDef: 10,
			def: 10,
			defMultiplier: 1,
			mDef: 10,
			mDefMultiplier: 1,
			dodge: 10,
			dodgeMultiplier: 1,
			speed: 10,
			str: 10,
			agi: 10,
			vit: 10,
			int: 10,
			dex: 10,
			luk: 10,
			hit: 10,
			hpRecovery: 10,
			mpRecovery: 10,
			job: 0,
			sex: 0,
			//#region Arrays
			skills: [],
			equipment: [],
			inventory: [
				{
					...ITEMS.KNIFE,
					amount: 1,
				},
				{
					...ITEMS.STONE,
					amount: 3,
				},
				{
					...ITEMS.WOOD,
					amount: 5,
				},
			],
			quests: [],
			//#endregion
			partyId: 0,
			latency: 0
		}))

		/**
		 * Player controller
		 * @type {import("./control/PlayerControl.js").default|null}
		 */
		this.playerControl = null

		/**
		 * World map state
		 * @type {Observable<null|import("../../shared/models/WorldMap.js").WorldMap>}
		 */
		this.map = new Observable(new WorldMap({
			id: MAP_ID.LOBBY_TOWN,
			name: MAP_NAME[MAP_ID.LOBBY_TOWN],
			spriteId: SPR_ID.MAP_LOBBY_TOWN,
			isTown: true,
			width: 2000,
			height: 1400,
			entities: [
				// inject player
				this.player.value,
				// portals
				new Entity({
					type: TYPE.PORTAL,
					lastX: 20,
					lastY: 900,
					portalId: 2,//"Flower town",
					portalX: 1925,
					portalY: 770,
					range: RANGE.SHORT,
					size: SIZE.SMALL,
				}),
				new Entity({ // hidden portal in the lake (left top corner)
					type: TYPE.PORTAL,
					visible: false, // when hidden. no packet is sent to client in map update
					lastX: 205,
					lastY: 125,
					portalId: 5, //"Under water 2",
					portalX: 1000,
					portalY: 100,
					range: 150,
					size: SIZE.SMALL,
				}),
				new Entity({
					type: TYPE.PORTAL,
					lastX: 1975,
					lastY: 702,
					portalId: 6,//"Plain fields 1",
					portalX: 50,
					portalY: 800 / 2,
					range: RANGE.SHORT,
					size: SIZE.SMALL,
				}),
				new Entity({
					type: TYPE.PORTAL,
					lastX: 975,
					lastY: 25,
					portalId: 8,//"Plain fields 3",
					portalX: 2000 / 2,
					portalY: 1400 - 75,
					range: RANGE.SHORT,
					size: SIZE.SMALL,
				}),
				new Entity({
					type: TYPE.PORTAL,
					lastX: 1005,
					lastY: 1365,
					portalId: 9,//"Dungeon 1",
					portalX: 2000 / 2,
					portalY: 75,
					range: RANGE.SHORT,
					size: SIZE.SMALL,
				}),
				// NPCs
				new Entity({
					...NPCS.TOWNSFOLK,
					lastX: 960,
					lastY: 1058,
					dir: DIR.UP,
				}),
				new Entity({
					...NPCS.BLACKSMITH,
					lastX: 505,
					lastY: 665,
					dir: DIR.DOWN,
				}),
				new Entity({
					...NPCS.TOOL_DEALER,
					lastX: 1169,
					lastY: 743,
					dir: DIR.DOWN,
				}),
				new Entity({
					...NPCS.MERCHANT,
					lastX: 606,
					lastY: 698,
					dir: DIR.LEFT,
				}),
				new Entity({
					...NPCS.STRANGER,
					lastX: 1863,
					lastY: 788,
					dir: DIR.UP,
				}),
			]
		}))

		/**
		 * Chat state
		 * @type {Observable<import("../../server/src/events/sendChat.js").TChatPacket[]>}
		 */
		this.chat = new Observable([{
			type: "chat",
			channel: "default",
			from: "info",
			to: "world",
			message: `Move with WASD or Arrow keys.
			Press "I" to see inventory. Type "/help" for commands.
			Press "Escape" to open exit menu.
			Welcome to the test world! Explore and have fun!`,
			timestamp: Date.now()
		}])
	}
}

/**
 * Singleton instance of the game state
 */
const state = new State();
export default state
