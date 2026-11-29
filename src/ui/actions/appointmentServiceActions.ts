import { PageFactory } from '../pages/PageFactory';

export interface NewServiceInput {
  name: string;
  description?: string;
  speciality?: string;
  location?: string;
  durationMins?: number;
  startTime: string;
  startMeridiem: string;
  endTime: string;
  endMeridiem: string;
  maxLoad?: number;
}

export class AppointmentServiceActions {
  constructor(private readonly bahmni: PageFactory) {}

  async openServicesList() {
    await this.bahmni.appointmentServicesPage.getServicesHeading().waitFor({ state: 'visible', timeout: 20000 });
  }

  async gotoServicesList() {
    await this.bahmni.appointmentServicesPage.goto();
    await this.openServicesList();
  }

  async openAddServiceForm() {
    await this.bahmni.appointmentServicesPage.clickAddService();
    await this.bahmni.appointmentServicesPage.getServiceNameInput().waitFor({ state: 'visible', timeout: 15000 });
  }

  async fillAndSaveService(input: NewServiceInput) {
    const servicesPage = this.bahmni.appointmentServicesPage;
    await servicesPage.fillServiceName(input.name);
    if (input.description) await servicesPage.fillDescription(input.description);
    if (input.speciality) await servicesPage.selectSpeciality(input.speciality);
    if (input.location) await servicesPage.selectLocation(input.location);
    if (input.durationMins !== undefined) await servicesPage.fillDuration(input.durationMins);
    await servicesPage.fillStartTime(input.startTime, input.startMeridiem);
    await servicesPage.fillEndTime(input.endTime, input.endMeridiem);
    if (input.maxLoad !== undefined) await servicesPage.fillMaxLoad(input.maxLoad);
    await servicesPage.clickSave();
  }
}
