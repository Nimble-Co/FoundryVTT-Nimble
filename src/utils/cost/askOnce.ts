/** A question that is not asked again after a yes. It is asked again when its arguments change. */
export function askOnce<Args extends unknown[]>(
	ask: (...args: Args) => Promise<boolean>,
): (...args: Args) => Promise<boolean> {
	let agreedTo: string | null = null;
	return async (...args) => {
		const question = JSON.stringify(args);
		if (question === agreedTo) return true;
		const agreed = await ask(...args);
		if (agreed) agreedTo = question;
		return agreed;
	};
}
