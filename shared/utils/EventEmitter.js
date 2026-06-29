/**
 * @constructor
 * A simple event emitter class for managing custom events.
 *
 * Allows subscribing(on) to events, unsubscribing(off), and notifying(emit) events with data.
 */
export class EventEmitter {
	constructor() {
		/**
		 * @type {{ [eventName: string]: Array<Function> }} - EventEmitter listeners
		 */
		this.listeners = {};
	}

	/**
	 * @param {string} eventName
	 * @param {*} callback
	 */
	on(eventName, callback) {
		if (!this.listeners[eventName]) {
			this.listeners[eventName] = [];
		}
		this.listeners[eventName].push(callback);
		return this;
	}

	/**
	 * @param {string} eventName
	 * @param {*} [callback] - The callback function to remove. If not provided, all callbacks for the event will be removed.
	 */
	off(eventName, callback) {
		if (this.listeners[eventName]) {
			// Remove all instances of the callback function
			if (!callback) {
				this.listeners[eventName] = [];
			} else {
				// Remove the callback function from the event
				this.listeners[eventName] = this.listeners[eventName].filter(
					(listener) => listener !== callback
				);
			}
		}
		return this;
	}

	/**
	 * @param {string} eventName
	 * @param {...*} data
	 * @returns {Array} - An array of results from the emitted event (callbacks)
	 */
	emit(eventName, ...data) {
		let results = [];
		if (this.listeners[eventName]) {
			this.listeners[eventName].forEach((listener) => {
				// Call each listener with the data and store the results
				results.push(listener(...data));
			});
		}
		return results;
	}
}

export default EventEmitter
