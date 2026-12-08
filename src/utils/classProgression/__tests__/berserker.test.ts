import { expect, it } from 'vitest';
import { classReportSuite, slug } from '../../../../tests/fixtures/classReportSuite.ts';
import { REPORT, SAVAGE_ARSENAL_OPTIONS } from '../berserker.expect.ts';

/**
 * Integration test for the Berserker class progression.
 *
 * Expectations mirror the human-facing test report for this class and are inlined
 * here so the test stays self-contained. The test drives the REAL feature resolver
 * via the shared harness and asserts the resolver grants exactly what the report
 * claims across character creation (level 1) and leveling 2 -> 20.
 */

const CLASS_ID = 'berserker';

const suite = classReportSuite({
	className: 'Berserker',
	classId: CLASS_ID,
	report: REPORT,
});
const { summaries } = suite;

suite.creation();

suite.subclass();

suite.integrity();

suite.autoGrantUnion();

suite.asiSchedule();

suite.selectionPools(() => {
	it('offers the full Savage Arsenal option list when it is first unlocked (level 4)', () => {
		const summary = summaries[3];
		const pool = summary.offeredGroups[slug('Savage Arsenal')];
		expect(pool).toBeDefined();
		expect(pool.selectionCount).toBe(1);
		expect([...pool.options].sort()).toEqual([...SAVAGE_ARSENAL_OPTIONS()].sort());
	});
});
