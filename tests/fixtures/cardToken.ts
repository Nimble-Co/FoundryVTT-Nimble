interface CardTokenLook {
	actorName: string;
	name: string;
	img: string;
}

/** A token and its actor as a card reads them. With `form`, they show it now in place of `own`. */
export function cardToken(uuid: string, own: CardTokenLook, form: CardTokenLook | null = null) {
	const shown = form ?? own;
	return {
		documentName: 'Token',
		uuid,
		name: shown.name,
		texture: { src: shown.img },
		overrides: form ? { texture: { src: form.img } } : {},
		_source: { name: own.name, texture: { src: own.img } },
		object: null,
		actor: {
			documentName: 'Actor',
			type: 'character',
			name: shown.actorName,
			img: shown.img,
			system: { attributes: { armor: null } },
			_source: { name: own.actorName },
			effects: [
				{ id: 'e1', active: true, system: { form: form && { creature: { name: 'Owl' } } } },
			],
		},
	};
}
