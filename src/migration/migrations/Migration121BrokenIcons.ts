import { MigrationBase, type MigrationKind } from '../MigrationBase.js';

/** Icon paths that the packs had and Foundry does not have, with the icon that replaces each. */
const ICON_REPLACEMENTS: Record<string, string> = {
	'icons/commodities/biological/stinger-insect-green.webp':
		'icons/creatures/abilities/stinger-poison-scorpion-brown.webp',
	'icons/commodities/treasure/egg-gold.webp':
		'icons/commodities/treasure/egg-ornate-green-gold.webp',
	'icons/creatures/abilities/fangs-teeth-sharp.webp':
		'icons/creatures/abilities/fangs-teeth-bite.webp',
	'icons/creatures/abilities/mouth-teeth-rows-purple.webp':
		'icons/creatures/abilities/mouth-teeth-rows-red.webp',
	'icons/creatures/abilities/wing-membrane-red.webp':
		'icons/creatures/abilities/wing-batlike-red-pink.webp',
	'icons/creatures/claws/claw-hooked-black.webp': 'icons/creatures/claws/pincer-crab-brown.webp',
	'icons/creatures/invertebrates/spider-swarm-green.webp':
		'icons/creatures/invertebrates/spider-skull-green.webp',
	'icons/creatures/invertebrates/swarm-bees.webp':
		'icons/creatures/invertebrates/wasp-swarm-attack.webp',
	'icons/creatures/mammals/rodent-rat-cluster-gray.webp':
		'icons/creatures/mammals/rodent-rat-diseaed-gray.webp',
	'icons/creatures/mammals/rodent-rat-leaping.webp':
		'icons/creatures/mammals/rodent-rat-green.webp',
	'icons/creatures/mammals/rodent-rat-smelling.webp':
		'icons/creatures/mammals/rodent-rat-diseaed-gray.webp',
	'icons/creatures/reptiles/snake-hissing-green.webp':
		'icons/creatures/reptiles/snake-fangs-bite-green.webp',
	'icons/creatures/reptiles/snake-tail-green.webp':
		'icons/creatures/reptiles/serpent-horned-green.webp',
	'icons/creatures/slimes/slime-face-melting-yellow-brown.webp':
		'icons/creatures/slimes/slime-face-melting-green.webp',
	'icons/equipment/shield/buckler-wooden-round.webp':
		'icons/equipment/shield/buckler-wooden-boss.webp',
	'icons/magic/acid/projectile-bolts-smoke-green.webp':
		'icons/magic/acid/projectile-smoke-glowing.webp',
	'icons/magic/control/silhouette-aura-energy-purple.webp':
		'icons/magic/defensive/illusion-evasion-echo-purple.webp',
	'icons/magic/death/hand-undead-skeleton-fire-yellow.webp':
		'icons/magic/death/hand-undead-skeleton-fire-green.webp',
	'icons/magic/life/heart-area-circle-green.webp':
		'icons/magic/life/heart-area-circle-red-green.webp',
	'icons/magic/nature/root-vine-barred.webp': 'icons/magic/nature/root-vine-entwined-thorns.webp',
	'icons/magic/nature/root-vine-caduceus.webp':
		'icons/magic/nature/root-vine-entangle-foot-green.webp',
	'icons/magic/nature/root-vine-spiral-glow-teal.webp':
		'icons/magic/nature/root-vine-spiral-thorns-teal.webp',
	'icons/magic/nature/thorns-vines-barrage.webp':
		'icons/magic/acid/projectile-needles-salvo-green.webp',
	'icons/magic/perception/eye-ringed-glow-yellow.webp':
		'icons/magic/perception/eye-ringed-green.webp',
	'icons/magic/unholy/orb-colllecting-energy-green.webp':
		'icons/magic/unholy/orb-collecting-energy-green.webp',
	'icons/skills/melee/strike-hooked-above.webp': 'icons/magic/nature/root-vine-hand-strike.webp',
	'icons/skills/melee/unarmed-punch-fist-yellow.webp':
		'icons/skills/melee/unarmed-punch-fist-yellow-red.webp',
	'icons/skills/melee/whip-bolt-blue.webp': 'icons/weapons/misc/whip-red-yellow.webp',
	'icons/skills/wounds/injury-triangle-flesh.webp':
		'icons/skills/wounds/injury-triple-slash-bleed.webp',
	'icons/tools/instruments/cymbal-gong-gold.webp': 'icons/tools/instruments/bell-gold.webp',
	'icons/tools/traps/trap-jaw-green.webp': 'icons/environment/traps/trap-jaw-green.webp',
};

interface HasIcon {
	name?: string;
	img?: string | null;
}

function replaceIcon(source: HasIcon): void {
	const replacement = ICON_REPLACEMENTS[source.img ?? ''];
	if (replacement) source.img = replacement;
}

/** Gives existing items and effects a working icon where the packs had a path that does not exist. */
class Migration121BrokenIcons extends MigrationBase {
	static override readonly version = 121;

	override readonly version = Migration121BrokenIcons.version;

	override readonly title = 'Broken icons';

	override readonly kind: MigrationKind = 'content';

	override async updateItem(source: HasIcon & { effects?: HasIcon[] }): Promise<void> {
		// Snakeman's Spit shared the broken icon of Coiling Strike, but it is a ranged attack.
		if (
			source.name === 'Spit.' &&
			source.img === 'icons/creatures/reptiles/snake-tail-green.webp'
		) {
			source.img = 'icons/magic/acid/projectile-smoke-glowing.webp';
		} else {
			replaceIcon(source);
		}
		// The runner does not call updateEffect for the effects of an actor's items.
		for (const effect of source.effects ?? []) replaceIcon(effect);
	}

	override async updateEffect(source: HasIcon): Promise<void> {
		replaceIcon(source);
	}
}

export { Migration121BrokenIcons };
