import { Browser, BrowserContext, expect, request, test } from '@playwright/test';
import { ApiFactory } from '../../../../src/api/ApiFactory';
import { PageFactory } from '../../../../src/ui/pages/PageFactory';
import { ActionFactory } from '../../../../src/ui/actions/ActionFactory';
import {
  ConsultationContext,
  setupConsultationContext,
  teardownConsultationContext,
} from '../../../../src/api/helpers/consultationSetup';
import { config } from '../../../../src/config/env.config';
import { FREQUENCIES, MedicationData, medicationFaker } from '../../../../test-data/common/medicationData';
import { AllergyData, generateAllergyData } from '../../../../test-data/common/allergyData';
import { diagnosisFaker } from '../../../../test-data/common/diagnosisData';
import {
  HistoryAndExaminationData,
  historyAndExaminationFaker,
} from '../../../../test-data/common/historyAndExaminationData';
import { medicalFaker } from '../../../../test-data/common/investigationData';
import { VitalsData, vitalsFaker } from '../../../../test-data/common/vitalsData';

const PRINT_MEDICATIONS_PRIVILEGE = 'app:clinical:printmedications';
const PRINT_PRESCRIPTION_PRIVILEGE = 'app:clinical:printPrescription';
const PRESCRIPTION_TEMPLATE_ID = 'PRESCRIPTION_ENCOUNTER_V1';
const LATEST_MEDICATIONS_TEMPLATE_ID = 'PRESCRIPTION_V1';

// One normal, one STAT and one PRN medicine. The medicine pool is small, so draw until the names differ: the
// server rejects a second active order for the same drug.
// Ticking STAT makes the form set the frequency to "Immediately" and disable the duration.
function normalStatAndPrnMedications(): { normal: MedicationData; stat: MedicationData; prn: MedicationData } {
  const names = new Set<string>();
  while (names.size < 3) names.add(medicationFaker.oralMedication().name);
  const [normalName, statName, prnName] = [...names];
  return {
    normal: { ...medicationFaker.oralMedication(), name: normalName },
    stat: { ...medicationFaker.oralMedication(), name: statName, frequency: FREQUENCIES.IMMEDIATELY, isStat: true },
    prn: { ...medicationFaker.oralMedication(), name: prnName, isPrn: true },
  };
}

// Runs API calls on a short-lived context of their own. The worker-wide `api` fixture sits idle while a long UI test
// runs, the server drops its idle connection, and the next POST then fails with "socket hang up".
async function withApi<T>(call: (api: ApiFactory) => Promise<T>): Promise<T> {
  const apiContext = await request.newContext({ ignoreHTTPSErrors: true });
  try {
    return await call(new ApiFactory(apiContext));
  } finally {
    await apiContext.dispose();
  }
}

// Checks a privilege on its own API context. The worker's shared context keeps the session cookie of whoever
// logged in last, so checking as the doctor there would make the later admin setup and cleanup run as the doctor.
async function doctorHasPrivilege(privilege: string): Promise<boolean> {
  const apiContext = await request.newContext({ ignoreHTTPSErrors: true });
  try {
    return await new ApiFactory(apiContext).user.hasPrivilege(privilege, 'doctor');
  } finally {
    await apiContext.dispose();
  }
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The label a document prints after the drug for a STAT or PRN medicine
const labelOf = (medication: MedicationData) => (medication.isStat ? 'STAT' : medication.isPrn ? 'PRN' : '');

// A medicine's dosage instructions as printed, e.g. "2 Tablet, Twice a day, After meals, Oral - 5 Days":
//  - the dosage unit label varies by environment, so it is matched with the unit's own pattern
//  - a PRN medicine prints "SOS" before the route
//  - a STAT medicine has no duration, so none may follow the route
function dosageLine(medication: MedicationData): string {
  const unit =
    medication.dosageUnit instanceof RegExp
      ? medication.dosageUnit.source.replace(/^\^|\$$/g, '')
      : escapeRegExp(medication.dosageUnit);
  const sos = medication.isPrn ? ', SOS' : '';
  const duration = medication.isStat
    ? '(?! - \\d)'
    : ` - ${medication.duration} ${escapeRegExp(medication.durationUnit)}`;
  return (
    `${medication.dosage} ${unit}, ${escapeRegExp(medication.frequency)}, ${escapeRegExp(medication.instructions)}` +
    `${sos}, ${escapeRegExp(medication.route)}${duration}`
  );
}

// A medication row: the drug name and its form, then the STAT/PRN label, then the dosage line.
//  - printed: the document must print the medicine's own label (a normal medicine has none)
//  - absent: the document must print no label, so the dosage line follows the form directly
//  - ignored: the label is not checked, whether or not the document prints one
type LabelCheck = 'printed' | 'absent' | 'ignored';

function medicationRow(medication: MedicationData, { label: check }: { label: LabelCheck }): RegExp {
  const label = {
    printed: labelOf(medication) ? ` ${labelOf(medication)}` : '',
    absent: '',
    ignored: '(?: STAT| PRN)?',
  }[check];
  return new RegExp(`${escapeRegExp(medication.name)}[^(]*\\([^)]*\\)${label} ${dosageLine(medication)}`);
}

// Conditions and diagnoses come from the same small pool, so draw until every name is different
function distinctConditionNames(count: number): string[] {
  const names = new Set<string>();
  while (names.size < count) names.add(diagnosisFaker.diagnosis());
  return [...names];
}

// The doctor role cannot mark a condition inactive (the row offers no "Mark as inactive" action), and creating a
// condition as inactive through the API leaves it active. So an admin does it in a browser context of its own,
// which is closed before the doctor starts, leaving the doctor's window as the only session in the test.
async function createInactiveConditionAsAdmin(browser: Browser, patientUuid: string, conditionName: string) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const actions = new ActionFactory(new PageFactory(page));
    await actions.auth.loginAsAdmin();
    await page.goto(`${config.baseUrl}/bahmni-v2/clinical/${patientUuid}`);
    await page.waitForLoadState('networkidle');
    await actions.clinical.addCondition(conditionName);
    await actions.clinical.verifyConditionDisplayed(conditionName, 'Active');
    await actions.clinical.markConditionAsInactive(conditionName);
    await actions.clinical.verifyConditionDisplayed(conditionName, 'Inactive');
  } finally {
    await context.close();
  }
}

// The prescription's sections, in the order the template prints them
const PRESCRIPTION_SECTIONS = [
  'Allergies',
  'Conditions',
  'Diagnosis',
  'Chief Complaint',
  'Medications',
  'Investigations',
  'Vitals',
  'Provider Details',
] as const;

// The text between a section's heading and the next section's heading
function sectionOf(text: string, heading: (typeof PRESCRIPTION_SECTIONS)[number]): string {
  const start = text.indexOf(heading);
  const next = PRESCRIPTION_SECTIONS[PRESCRIPTION_SECTIONS.indexOf(heading) + 1];
  const end = next ? text.indexOf(next, start + heading.length) : text.length;
  return start === -1 ? '' : text.slice(start, end === -1 ? text.length : end);
}

// A vital sign prints as "<label> (<normal range>) <value>", e.g. "Pulse (60 - 100) 72"
function vitalSign(label: string, value: string): RegExp {
  return new RegExp(`${escapeRegExp(label)} \\([^)]*\\) ${escapeRegExp(value)}`);
}

// Everything the doctor enters for the patient, so both tests can check the printed documents against it
interface PrintScenario {
  patientName: string;
  patientIdentifier: string;
  allergy: AllergyData;
  activeCondition: string;
  inactiveCondition: string;
  diagnosis: string;
  vitals: VitalsData;
  historyAndExamination: HistoryAndExaminationData;
  labInvestigation: string;
  radiologyInvestigation: string;
  normal: MedicationData;
  stat: MedicationData;
  prn: MedicationData;
}

test.describe('Clinical print tests', { tag: ['@regression'] }, () => {
  // Both tests print from the same patient, so the data is entered once and the doctor's window is shared. The config
  // runs tests in parallel, which would give each test its own setup, so serial mode keeps them together in a worker.
  test.describe.configure({ mode: 'serial' });

  let consultationCtx: ConsultationContext | undefined;
  let doctorContext: BrowserContext | undefined;
  let bahmni: PageFactory;
  let actions: ActionFactory;
  let scenario: PrintScenario;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(10 * 60_000);

    await test.step('Prerequisite: the doctor can print medications and prescriptions', async () => {
      for (const privilege of [PRINT_MEDICATIONS_PRIVILEGE, PRINT_PRESCRIPTION_PRIVILEGE]) {
        expect(await doctorHasPrivilege(privilege), `doctor user has ${privilege}`).toBe(true);
      }
    });

    const ctx = await test.step('Prerequisite: a patient with an active visit', async () => {
      consultationCtx = await withApi((api) => setupConsultationContext(api));
      return consultationCtx;
    });
    const { body: patient } = await withApi((api) => api.patient.getById(ctx.patientUuid));
    const [activeCondition, inactiveCondition, diagnosis] = distinctConditionNames(3);
    scenario = {
      patientName: `${patient.name[0].given.join(' ')} ${patient.name[0].family}`,
      patientIdentifier: patient.identifier[0].value,
      allergy: generateAllergyData(),
      activeCondition,
      inactiveCondition,
      diagnosis,
      vitals: vitalsFaker.normalVitals(),
      historyAndExamination: historyAndExaminationFaker.simpleHistoryAndExamination(),
      labInvestigation: medicalFaker.investigation_single(),
      radiologyInvestigation: medicalFaker.investigation_radiology(),
      ...normalStatAndPrnMedications(),
    };

    await test.step('Prerequisite: the patient has an inactive condition', async () => {
      await createInactiveConditionAsAdmin(browser, ctx.patientUuid, scenario.inactiveCondition);
    });

    doctorContext = await browser.newContext();
    const page = await doctorContext.newPage();
    bahmni = new PageFactory(page);
    actions = new ActionFactory(bahmni);

    await test.step('Prerequisite: the doctor opens the patient and adds everything in consultation', async () => {
      await actions.auth.loginAsDoctor();
      await page.goto(`${config.baseUrl}/bahmni-v2/clinical/${ctx.patientUuid}`);
      await page.waitForLoadState('networkidle');
      await actions.clinical.addAllergyInConsultation(scenario.allergy);
      await actions.clinical.addConditionAndDiagnosisInConsultation(scenario.activeCondition, scenario.diagnosis);
      await actions.observation.addVitalsInConsultation(scenario.vitals);
      await actions.observation.addHistoryAndExaminationInConsultation(scenario.historyAndExamination);
      await actions.clinical.addInvestigationsInConsultation([
        scenario.labInvestigation,
        scenario.radiologyInvestigation,
      ]);
      for (const medication of [scenario.normal, scenario.stat, scenario.prn]) {
        await actions.clinical.addMedicationInConsultation(medication);
      }
      await bahmni.clinicalPage.waitForDashboardDataReady();
    });
  });

  // Each test starts from a freshly loaded dashboard, so neither depends on what the other left on the page:
  //  - right after saving, "Print latest medications" answers "Unable to print: No medications prescribed for this
  //    visit"; it only sees the saved medicines once the dashboard has been reloaded
  //  - printing latest medications removes the print button and its dropdown from the header until the page is reloaded
  test.beforeEach(async () => {
    await bahmni.clinicalPage.reloadDashboard();
  });

  test.afterAll(async () => {
    await doctorContext?.close();
    if (!consultationCtx) return;
    const patientCtx = consultationCtx;
    // Cleanup ends the visit and then deletes the patient, so a failure on the first call would leave the patient
    // behind. Retry once.
    try {
      await withApi((api) => teardownConsultationContext(api, patientCtx));
    } catch {
      await withApi((api) => teardownConsultationContext(api, patientCtx));
    }
  });

  test('Print latest medications prints the visit medicines with their dosage instructions and no STAT or PRN label', async () => {
    const { normal, stat, prn } = scenario;

    const printed = await test.step('Click Print latest medications', async () => {
      await expect(bahmni.printPrescriptionPage.getPrintLatestMedicationsButton()).toBeEnabled();
      return actions.printPrescription.printLatestMedications();
    });

    await test.step('The server rendered the medications of this patient and visit', async () => {
      expect(printed.status).toBe(200);
      expect(printed.request.templateId).toBe(LATEST_MEDICATIONS_TEMPLATE_ID);
      expect(printed.request.format).toBe('html');
      expect(printed.request.context.patientUUID).toBe(consultationCtx?.patientUuid);
      // The consultation runs in a visit the UI starts itself, so it is not the visit created in setup
      const { body: visits } = await withApi((api) =>
        api.visit.getActiveByPatientRaw(consultationCtx?.patientUuid ?? '')
      );
      expect(visits.results.map((visit) => visit.uuid)).toContain(printed.request.context.visitUuid);
    });

    await test.step('The document shows the patient and the treatment table', async () => {
      expect(printed.text).toContain('Prescriptions');
      expect(printed.text).toContain(scenario.patientName);
      expect(printed.text).toContain(scenario.patientIdentifier);
      for (const heading of ['TREATMENT', 'S. No.', 'Drug Name', 'Dosage Instructions', 'Start Date']) {
        expect(printed.text, `document has "${heading}"`).toContain(heading);
      }
    });

    await test.step('Every medicine appears with its dosage instructions', async () => {
      // The STAT medicine has no duration and the PRN medicine prints "SOS" before its route
      expect(printed.text, `normal medicine ${normal.name}`).toMatch(medicationRow(normal, { label: 'ignored' }));
      expect(printed.text, `STAT medicine ${stat.name}`).toMatch(medicationRow(stat, { label: 'ignored' }));
      expect(printed.text, `PRN medicine ${prn.name}`).toMatch(medicationRow(prn, { label: 'ignored' }));
    });

    await test.step('The document prints no STAT or PRN label, only SOS for the PRN medicine', async () => {
      // Unlike the encounter prescription, this document does not label STAT and PRN medicines: the dosage line
      // follows the drug and its form directly. A STAT medicine shows only as "Immediately" with no duration.
      expect(printed.text, `no label after ${stat.name}`).toMatch(medicationRow(stat, { label: 'absent' }));
      expect(printed.text, `no label after ${prn.name}`).toMatch(medicationRow(prn, { label: 'absent' }));
      expect(printed.text, `no label after ${normal.name}`).toMatch(medicationRow(normal, { label: 'absent' }));
    });
  });

  test('Print prescription lists the allergies, conditions, diagnosis, history and examination, vitals, investigations and medicines', async () => {
    const { allergy, activeCondition, inactiveCondition, diagnosis, vitals, historyAndExamination } = scenario;
    const { labInvestigation, radiologyInvestigation, normal, stat, prn } = scenario;

    const printed = await test.step('Print the prescription for the consultation', async () => {
      await expect(bahmni.printPrescriptionPage.getPrintMenuToggle()).toBeEnabled();
      return actions.printPrescription.printPrescriptionForConsultation();
    });

    await test.step('The prescription is the encounter prescription for this patient', async () => {
      expect(printed.status).toBe(200);
      expect(printed.request.templateId).toBe(PRESCRIPTION_TEMPLATE_ID);
      expect(printed.request.format).toBe('html');
      expect(printed.request.context.patientUUID).toBe(consultationCtx?.patientUuid);
      expect(printed.text).toContain('Encounter Prescription');
      expect(printed.text).toContain(scenario.patientName);
      expect(printed.text).toContain(scenario.patientIdentifier);
      for (const section of PRESCRIPTION_SECTIONS) {
        expect(printed.text, `prescription has the "${section}" section`).toContain(section);
      }
    });

    await test.step('Allergies lists the allergy with its severity and reaction', async () => {
      // The allergen prints under its concept name, e.g. "Penicillins" for Penicillin
      expect(sectionOf(printed.text, 'Allergies')).toMatch(
        new RegExp(`${escapeRegExp(allergy.allergen)}\\w* ${allergy.severity} ${allergy.reaction}`)
      );
    });

    await test.step('Conditions lists the active condition and leaves out the inactive one', async () => {
      const conditions = sectionOf(printed.text, 'Conditions');
      expect(conditions, 'active condition is listed').toContain(activeCondition);
      expect(conditions, 'inactive condition is not listed').not.toContain(inactiveCondition);
    });

    await test.step('Diagnosis lists the diagnosis with its certainty', async () => {
      expect(sectionOf(printed.text, 'Diagnosis')).toContain(`${diagnosis} Confirmed`);
    });

    await test.step('Chief Complaint lists the History and Examination chief complaint and duration', async () => {
      expect(sectionOf(printed.text, 'Chief Complaint')).toContain(
        `${historyAndExamination.chiefComplaint} ${historyAndExamination.duration} ${historyAndExamination.durationUnit}`
      );
    });

    await test.step('Medications lists every medicine with its dosage instructions and STAT or PRN label', async () => {
      const medications = sectionOf(printed.text, 'Medications');
      for (const medication of [normal, stat, prn]) {
        expect(medications, `prescription lists ${medication.name}`).toContain(medication.name);
      }
      // The STAT medicine has no duration, the PRN medicine prints "SOS" before its route, and the labels follow the drug
      expect(medications, `normal medicine ${normal.name}`).toMatch(medicationRow(normal, { label: 'printed' }));
      expect(medications, `STAT label after ${stat.name}`).toMatch(medicationRow(stat, { label: 'printed' }));
      expect(medications, `PRN label after ${prn.name}`).toMatch(medicationRow(prn, { label: 'printed' }));
    });

    await test.step('Investigations lists the lab and radiology orders under their own headings', async () => {
      const investigations = sectionOf(printed.text, 'Investigations');
      expect(investigations).toMatch(
        new RegExp(
          `Lab Order .*${escapeRegExp(labInvestigation)}.* Radiology .*${escapeRegExp(radiologyInvestigation)}`
        )
      );
    });

    await test.step('Vitals lists every vital sign recorded', async () => {
      const vitalsSection = sectionOf(printed.text, 'Vitals');
      expect(vitalsSection).toMatch(vitalSign('Temperature', vitals.temperature));
      expect(vitalsSection).toMatch(vitalSign('Pulse', vitals.pulse));
      expect(vitalsSection).toMatch(vitalSign('Respiratory rate', vitals.respiratoryRate));
      expect(vitalsSection).toMatch(vitalSign('Systolic blood pressure', vitals.systolicBP));
      expect(vitalsSection).toMatch(vitalSign('Diastolic blood pressure', vitals.diastolicBP));
      expect(vitalsSection).toContain(`Body position ${vitals.bodyPosition}`);
      expect(vitalsSection).toMatch(
        vitalSign('Arterial blood oxygen saturation (pulse oximeter)', vitals.oxygenSaturation)
      );
    });
  });
});
