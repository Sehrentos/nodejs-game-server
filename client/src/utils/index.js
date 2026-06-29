/**
 * Throttles a function to prevent it from being called too often, but only after a delay has passed.
 * @template T
 * @param {T} fn
 * @param {number} delay
 * @returns {T}
 */
export const throttle = (fn, delay) => {
	let timeout, lastTime
	//@ts-ignore
	return (...args) => {
		if (timeout) clearTimeout(timeout)
		// when called for the first time, call the function immediately
		// or when the last update was more than delay ms ago, call the function immediately
		if (lastTime == null || (Date.now() - lastTime > delay)) {
			lastTime = Date.now()
			//@ts-ignore
			fn(...args)
			return
		}
		// otherwise, call the function with delay
		timeout = setTimeout(() => {
			lastTime = Date.now()
			//@ts-ignore
			fn(...args)
		}, delay)
	}
}
