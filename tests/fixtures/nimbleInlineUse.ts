import { cardOf, forgetInlineUses, syncInlineUses } from '#utils/chat/inlineUses.js';
import type { InlineUseFixture } from './inlineUse.js';

type DocumentClass = new (...args: any[]) => object;

const FIXTURE_MEMBERS = ['id', 'isAuthor', 'canUserModify', 'getFlag', 'setFlag', 'unsetFlag'];

/**
 * The Inline Use of a fixture, made again from `Base` (a chat message class such as
 * NimbleChatMessage), with the id and flag methods of the fixture document. Call it after
 * `inlineUseFixture`; the fixture's `restore` puts the class back.
 */
export function inlineUseOfClass<T>(fixture: InlineUseFixture, Base: DocumentClass): T {
	const config = CONFIG as unknown as { ChatMessage: { documentClass: DocumentClass } };
	const Fixture = config.ChatMessage.documentClass;
	const useId = (fixture.use as { id: string }).id;
	class InlineUseBase extends Base {}
	for (const key of FIXTURE_MEMBERS) {
		const descriptor = Object.getOwnPropertyDescriptor(Fixture.prototype, key);
		if (descriptor) Object.defineProperty(InlineUseBase.prototype, key, descriptor);
	}
	config.ChatMessage.documentClass = InlineUseBase;
	forgetInlineUses();
	syncInlineUses(fixture.host as never, { quiet: true });
	return cardOf(useId) as T;
}
