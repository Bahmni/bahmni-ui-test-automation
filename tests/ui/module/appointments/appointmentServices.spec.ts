import { test, expect } from '../../../../src/api/fixtures/apiFixture';
import { PageFactory } from '../../../../src/ui/pages/PageFactory';
import { ActionFactory } from '../../../../src/ui/actions/ActionFactory';
import { LOCATIONS } from '../../../../test-data/api/constants';

const APPOINTMENTS_PRIVILEGE = 'app:appointments';

test.describe('Appointment services tests', { tag: ['@regression'] }, () => {
  const createdServiceNames: string[] = [];

  // Prerequisite: the logged-in user must hold the app:appointments privilege
  test.beforeAll(async ({ api }) => {
    expect(await api.user.hasPrivilege(APPOINTMENTS_PRIVILEGE), `admin user has ${APPOINTMENTS_PRIVILEGE}`).toBe(true);
  });

  test.afterAll(async ({ api }) => {
    const { body: services } = await api.appointment.getAllServices();
    for (const name of createdServiceNames) {
      const service = services.find((s) => s.name === name);
      if (service) await api.appointment.deleteService(service.uuid);
    }
    createdServiceNames.length = 0;
  });

  test('Add a new appointment service', async ({ page, api }) => {
    const bahmni = new PageFactory(page);
    const actions = new ActionFactory(bahmni);
    const serviceName = `AutoService ${Date.now()}`;
    createdServiceNames.push(serviceName);

    await actions.auth.loginAsAdmin();
    await actions.appointmentService.gotoServicesList();
    await actions.appointmentService.openAddServiceForm();
    await actions.appointmentService.fillAndSaveService({
      name: serviceName,
      description: 'Created by UI automation',
      speciality: 'ENT',
      location: LOCATIONS.opd1,
      durationMins: 20,
      startTime: '09:00',
      startMeridiem: bahmni.appointmentServicesPage.MERIDIEM.AM,
      endTime: '11:00',
      endMeridiem: bahmni.appointmentServicesPage.MERIDIEM.AM,
      maxLoad: 5,
    });

    await expect(bahmni.appointmentServicesPage.getSaveFailedNotification()).toHaveCount(0);
    // A successful save does not leave the form, so confirm the service via the API
    await expect
      .poll(async () => (await api.appointment.getAllServices()).body.some((s) => s.name === serviceName), {
        message: `service "${serviceName}" is created`,
      })
      .toBe(true);

    await actions.appointmentService.gotoServicesList();
    await expect(bahmni.appointmentServicesPage.getServiceRow(serviceName)).toBeVisible();
  });
});
