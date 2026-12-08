interface SidebarEffect {
	system: { form?: object | null };
	parent: { isToken?: boolean } | null;
}

/**
 * The Actors sidebar shows the name and the image of a Form. Core draws the sidebar again only when
 * the actor itself changes, not when an effect changes what it shows.
 */
export function registerActorTransformInActorsSidebar(): void {
	const redraw = ({ system, parent }: SidebarEffect) => {
		if (system.form && !parent?.isToken) game.actors.render();
	};
	const on = (name: string) => Hooks.on(name as never, redraw as never);
	on('createActiveEffect');
	on('updateActiveEffect');
	on('deleteActiveEffect');
}
