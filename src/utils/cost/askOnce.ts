/** A question that is not asked again after a yes. */
export function askOnce<Args extends unknown[]>(
	ask: (...args: Args) => Promise<boolean>,
): (...args: Args) => Promise<boolean> {
	let agreed = false;
	return async (...args) => {
		agreed ||= await ask(...args);
		return agreed;
	};
}
