import { test, expect, request } from '@playwright/test';
import { PageFactory } from '../../../../src/ui/pages/PageFactory';
import { ActionFactory } from '../../../../src/ui/actions/ActionFactory';
import { generatePatientData } from '../../../../test-data/common/patientData';
import { ApiFactory } from '../../../../src/api/ApiFactory';
import { RELATED_PATIENT_EXT_URL } from '../../../../test-data/api/relatedPersonPayload';

test.describe('Patient registration tests', { tag: ['@regression'] }, () => {
  const createdPatientIds: string[] = [];

  test.afterEach(async () => {
    if (createdPatientIds.length === 0) return;
    const apiContext = await request.newContext({ ignoreHTTPSErrors: true });
    const api = new ApiFactory(apiContext);
    try {
      for (const id of createdPatientIds) {
        const { body } = await api.patient.search(id);
        const uuid = body.entry?.[0]?.resource.id;
        if (uuid) await api.patient.delete(uuid);
      }
    } finally {
      createdPatientIds.length = 0;
      await apiContext.dispose();
    }
  });

  test('Register and verify patient details', async ({ page }) => {
    const bahmni = new PageFactory(page);
    const actions = new ActionFactory(bahmni);
    const patientData = generatePatientData();

    await actions.auth.loginAsAdmin();
    await bahmni.homePage.navigateToModule(bahmni.homePage.MODULES.REGISTRATION);
    await bahmni.registrationSearchPage.clickCreateNewPatientBtn();

    await bahmni.createPatientPage.fillPatientDetails({
      firstName: patientData.firstName,
      lastName: patientData.lastName,
      gender: patientData.gender,
      dateOfBirth: patientData.dateOfBirth,
      middleName: patientData.middleName,
      phoneNumber: patientData.phoneNumber,
      email: patientData.email,
      address: patientData.address,
    });

    await bahmni.createPatientPage.uploadPhoto('patient-photo.png');
    await bahmni.createPatientPage.savePatient();
    await bahmni.createPatientPage.verifySuccessNotification();

    await expect(page).toHaveURL(/.*registration\/patient\/[a-f0-9-]+/);
    const patientId = await bahmni.createPatientPage.getPatientId();
    createdPatientIds.push(patientId);
    await expect(patientId).toBeTruthy();

    await actions.registration.searchAndOpenPatient(patientId);

    await expect(page).toHaveURL(/.*registration\/patient\/[a-f0-9-]+/);
    await actions.registration.verifyPatientBasicInformation(patientData);
    if (patientData.phoneNumber && patientData.email) {
      await actions.registration.verifyPatientContactInformation(patientData.phoneNumber, patientData.email);
    }
    if (patientData.address) {
      await actions.registration.verifyPatientAddressInformation(patientData.address);
    }
  });

  test('Verify patient relationship by adding a relationship and checking it in GET /RelatedPerson', async ({
    page,
  }) => {
    const bahmni = new PageFactory(page);
    const actions = new ActionFactory(bahmni);
    const father = generatePatientData();
    const son = generatePatientData();

    await actions.auth.loginAsAdmin();
    await bahmni.homePage.navigateToModule(bahmni.homePage.MODULES.REGISTRATION);
    await bahmni.registrationSearchPage.clickCreateNewPatientBtn();

    // The registration form requires a phone number
    await bahmni.createPatientPage.fillPatientDetails({
      firstName: father.firstName,
      lastName: father.lastName,
      gender: father.gender,
      dateOfBirth: father.dateOfBirth,
      phoneNumber: father.phoneNumber,
    });

    await bahmni.createPatientPage.savePatient();
    await bahmni.createPatientPage.verifySuccessNotification();
    const fatherId = await bahmni.createPatientPage.getPatientId();
    createdPatientIds.push(fatherId);

    await bahmni.createPatientPage.navigateToHomePage();
    await bahmni.homePage.navigateToModule(bahmni.homePage.MODULES.REGISTRATION);
    await bahmni.registrationSearchPage.clickCreateNewPatientBtn();

    await bahmni.createPatientPage.fillPatientDetails({
      firstName: son.firstName,
      lastName: son.lastName,
      gender: son.gender,
      dateOfBirth: son.dateOfBirth,
      phoneNumber: son.phoneNumber,
    });

    await bahmni.createPatientPage.addRelationshipForPatient('Father/ Son', `${father.firstName} ${father.lastName}`);
    await bahmni.createPatientPage.savePatient();
    await bahmni.createPatientPage.verifySuccessNotification();
    const sonId = await bahmni.createPatientPage.getPatientId();
    createdPatientIds.push(sonId);

    // The relationship is one record seen from both ends: the father is "Father" to the son, the son is "Son" to the father
    const apiContext = await request.newContext({ ignoreHTTPSErrors: true });
    try {
      const api = new ApiFactory(apiContext);
      const uuidOf = async (identifier: string) => {
        const { body } = await api.patient.search(identifier);
        const uuid = body.entry?.[0]?.resource.id;
        if (!uuid) throw new Error(`Patient ${identifier} was not found`);
        return uuid;
      };
      const fatherUuid = await uuidOf(fatherId);
      const sonUuid = await uuidOf(sonId);

      const { body: types } = await api.relatedPerson.getRelationshipTypes();
      const fatherSon = types.results.find((type) => type.aIsToB === 'Father' && type.bIsToA === 'Son');
      expect(fatherSon, 'a "Father/Son" relationship type exists').toBeDefined();

      const relationshipSeenFrom = async (patientUuid: string) => {
        const { status, body } = await api.relatedPerson.searchByPatientRaw(`Patient/${patientUuid}`);
        expect(status).toBe(200);
        expect(body.entry, `patient ${patientUuid} has exactly one relationship`).toHaveLength(1);
        return body.entry?.[0].resource;
      };

      const seenFromSon = await relationshipSeenFrom(sonUuid);
      expect(seenFromSon?.patient.reference).toBe(`Patient/${sonUuid}`);
      expect(seenFromSon?.relationship?.[0].coding?.[0].code).toBe(fatherSon?.uuid);
      expect(seenFromSon?.relationship?.[0].coding?.[0].display).toBe('Father');
      expect(seenFromSon?.extension?.find((e) => e.url === RELATED_PATIENT_EXT_URL)?.valueReference?.reference).toBe(
        `Patient/${fatherUuid}`
      );

      const seenFromFather = await relationshipSeenFrom(fatherUuid);
      expect(seenFromFather?.id, 'both patients see the same relationship').toBe(seenFromSon?.id);
      expect(seenFromFather?.patient.reference).toBe(`Patient/${fatherUuid}`);
      expect(seenFromFather?.relationship?.[0].coding?.[0].code).toBe(fatherSon?.uuid);
      expect(seenFromFather?.relationship?.[0].coding?.[0].display).toBe('Son');
      expect(seenFromFather?.extension?.find((e) => e.url === RELATED_PATIENT_EXT_URL)?.valueReference?.reference).toBe(
        `Patient/${sonUuid}`
      );
    } finally {
      await apiContext.dispose();
    }
  });
});
