import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	buildRealIndex,
	getClassMeta,
	restoreMocks,
	simulateProgression,
} from './classProgression.ts';
import type { LevelSummary, Report } from './classProgression.types.ts';

/** Slugify a report display group name into the resolver's group identifier. */
export function slug(name: string): string {
	return name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '');
}

/** Full ability-name -> abbreviation map used by the class definitions. */
export const ABILITY_ABBR: Readonly<Record<string, string>> = Object.freeze({
	strength: 'STR',
	dexterity: 'DEX',
	constitution: 'CON',
	intelligence: 'INT',
	wisdom: 'WIS',
	will: 'WILL',
	charisma: 'CHA',
});

export interface ClassReportSuiteOptions {
	/** The class name as the describe titles show it. */
	className: string;
	classId: string;
	report: Report;
	/** Whether a level's auto feature that names one of its pools surfaces as an option feature. */
	optionDrivenPools?: boolean;
}

type MoreTests = () => void;

/**
 * The checks every class progression test makes against its report. Loads the class's 20 level
 * summaries before the file's tests, into `summaries`. Each block runs `more` inside its describe,
 * after the shared tests, for the checks of one class.
 */
export function classReportSuite({
	className,
	classId,
	report,
	optionDrivenPools = true,
}: ClassReportSuiteOptions) {
	const summaries: LevelSummary[] = [];

	beforeAll(async () => {
		summaries.push(...(await simulateProgression(await buildRealIndex(), classId)));
	});

	afterAll(() => {
		restoreMocks();
	});

	function creation(more?: MoreTests): void {
		describe(`${className} character creation (level 1)`, () => {
			it('has the reported hit die and starting HP', () => {
				const meta = getClassMeta(classId);
				expect(meta.hitDieSize).toBe(report.hitDie);
				expect(meta.startingHp).toBe(report.startingHp);
			});

			it('has the reported key abilities', () => {
				const meta = getClassMeta(classId);
				const abbrs = meta.keyAbilityScores.map((a) => ABILITY_ABBR[a] ?? a);
				expect(abbrs).toEqual(report.keyAbilities);
			});

			it('has the reported saving throws', () => {
				const meta = getClassMeta(classId);
				expect(ABILITY_ABBR[meta.savingThrows.advantage]).toBe(report.savingThrows.adv);
				expect(ABILITY_ABBR[meta.savingThrows.disadvantage]).toBe(report.savingThrows.dis);
			});

			it('grants the reported starting gear', () => {
				const meta = getClassMeta(classId);
				expect(meta.startingGear).toEqual(report.startingGear);
			});

			it(
				report.caster
					? 'is a caster with the reported mana formula'
					: 'is a non-caster with no mana formula',
				() => {
					const meta = getClassMeta(classId);
					expect(meta.caster).toBe(report.caster);
					expect(meta.manaFormula).toBe(report.manaFormula);
				},
			);

			it('auto-grants exactly the reported level 1 features', () => {
				const l1 = summaries[0];
				const granted = new Set([...l1.newAutoGrants, ...l1.optionFeatureNames]);
				expect([...granted].sort()).toEqual([...report.levels[0].auto].sort());
			});

			more?.();
		});
	}

	function subclass(more?: MoreTests): void {
		describe(`${className} subclass configuration`, () => {
			it('selects a subclass at the reported level', () => {
				expect(getClassMeta(classId).subclassSelectLevel).toBe(report.subclassSelectLevel);
			});

			it('exposes exactly the reported number of subclasses', () => {
				expect(getClassMeta(classId).subclassGroups.length).toBe(report.subclasses.length);
			});

			more?.();
		});
	}

	function integrity(more?: MoreTests): void {
		describe(`${className} integrity invariants`, () => {
			it('produces exactly 20 level summaries', () => {
				expect(summaries).toHaveLength(20);
				summaries.forEach((s, i) => {
					expect(s.level).toBe(i + 1);
				});
			});

			it('never auto-grants the same feature at more than one level', () => {
				const counts = new Map<string, number>();
				for (const s of summaries) {
					for (const name of s.newAutoGrants) counts.set(name, (counts.get(name) ?? 0) + 1);
				}
				const duplicated = [...counts.entries()].filter(([, n]) => n > 1);
				expect(duplicated).toEqual([]);
			});

			it('offers no pool with fewer options than required picks', () => {
				for (const s of summaries) {
					for (const [group, pool] of Object.entries(s.offeredGroups)) {
						expect(
							pool.selectionCount,
							`${group} @ L${s.level} selectionCount`,
						).toBeGreaterThanOrEqual(1);
						expect(
							pool.options.length,
							`${group} @ L${s.level} options vs count`,
						).toBeGreaterThanOrEqual(pool.selectionCount);
					}
				}
			});

			more?.();
		});
	}

	function autoGrantUnion(more?: MoreTests): void {
		describe(`${className} auto-grant union across all levels`, () => {
			it('grants (auto or via option picker) exactly the reported set of features', () => {
				const actual = new Set<string>();
				for (const s of summaries) {
					for (const name of s.newAutoGrants) actual.add(name);
					for (const name of s.optionFeatureNames) actual.add(name);
				}
				const expected = new Set<string>();
				for (const lvl of report.levels) for (const name of lvl.auto) expected.add(name);
				expect([...actual].sort()).toEqual([...expected].sort());
			});

			more?.();
		});
	}

	function asiSchedule(more?: MoreTests): void {
		describe(`${className} ASI schedule`, () => {
			it('matches the reported ability-score-increase schedule level by level', () => {
				const actual = summaries.map((s) => ({ level: s.level, asi: s.asi }));
				const expected = report.levels.map((l) => ({ level: l.level, asi: l.asi }));
				expect(actual).toEqual(expected);
			});

			more?.();
		});
	}

	function selectionPools(more?: MoreTests): void {
		describe(`${className} selection pools per level`, () => {
			for (const reportLevel of report.levels) {
				const { level } = reportLevel;

				it(`offers the reported pool groups at level ${level}`, () => {
					const summary = summaries[level - 1];
					const expectedGroups = reportLevel.pools.map((p) => slug(p.group)).sort();
					const actualGroups = Object.keys(summary.offeredGroups).sort();
					expect(actualGroups).toEqual(expectedGroups);
				});

				if (!optionDrivenPools) continue;

				// Levels whose report auto feature is itself an option-driven pool (#708):
				// the feature name (slugified) matches one of the level's pool groups.
				const optionDriven = reportLevel.auto.filter((name) =>
					reportLevel.pools.some((p) => slug(p.group) === slug(name)),
				);
				if (optionDriven.length > 0) {
					it(`surfaces option feature(s) ${optionDriven.join(', ')} at level ${level}`, () => {
						const summary = summaries[level - 1];
						expect([...summary.optionFeatureNames].sort()).toEqual([...optionDriven].sort());
					});
				}
			}

			more?.();
		});
	}

	return { summaries, creation, subclass, integrity, autoGrantUnion, asiSchedule, selectionPools };
}
