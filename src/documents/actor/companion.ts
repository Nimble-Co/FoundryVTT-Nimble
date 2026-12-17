import { companionMaxHp, type NimbleCompanionData } from '../../models/actor/CompanionDataModel.js';
import CharacterMovementConfigDialog from '../../view/dialogs/CharacterMovementConfigDialog.svelte';
import GenericDialog from '../dialogs/GenericDialog.svelte.js';
import { NimbleBaseActor } from './base.svelte.js';
import { buildMonsterPrototypeTokenDefaults } from './monsterPrototypeTokenDefaults.js';

export class NimbleCompanion extends NimbleBaseActor<'companion'> {
	declare system: NimbleCompanionData;

	#dialogs: Record<string, any>;

	constructor(data, context) {
		super(data, context);

		this.#dialogs = {};
	}

	protected override async _preCreate(
		data: Actor.CreateData,
		options: Actor.Database.PreCreateOptions,
		user: User.Stored,
		// biome-ignore lint/suspicious/noConfusingVoidType: Matching parent class signature
	): Promise<boolean | void> {
		this.updateSource({
			prototypeToken: {
				...buildMonsterPrototypeTokenDefaults(),
				disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY,
			},
		} as Record<string, unknown>);

		return super._preCreate(data, options, user);
	}

	override prepareDerivedData() {
		super.prepareDerivedData();

		const actorData = this.system;

		actorData.attributes.hp.max = companionMaxHp(
			actorData.attributes.hpPerLevel,
			actorData.details.level,
			actorData.attributes.hp.max,
		);

		Object.entries(actorData.savingThrows).forEach(([_, save]) => {
			save.mod = save.bonus ?? 0;
		});
	}

	async configureMovement() {
		this.#dialogs.configureMovement ??= new GenericDialog(
			`${this.name}: Configure Movement Speeds`,
			CharacterMovementConfigDialog,
			{ document: this },
			{ classes: ['nimble-window'], icon: 'fa-solid fa-person-running', width: 600 },
		);

		this.#dialogs.configureMovement.setTitle(`${this.name}: Configure Movement Speeds`);
		await this.#dialogs.configureMovement.render(true);
	}
}
