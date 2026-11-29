import { Page, Locator } from '@playwright/test';
import { config } from '../../config/env.config';

/**
 * AppointmentServicesPage covers the Appointments admin screens:
 *  - Services list: ${BASE_URL}/bahmni-v2/appointments/admin/services
 *  - Add Service:   ${BASE_URL}/bahmni-v2/appointments/admin/services/add
 */
export class AppointmentServicesPage {
  private readonly page: Page;

  readonly MERIDIEM = { AM: 'AM', PM: 'PM' } as const;

  readonly DAYS = {
    SUNDAY: 'SUNDAY',
    MONDAY: 'MONDAY',
    TUESDAY: 'TUESDAY',
    WEDNESDAY: 'WEDNESDAY',
    THURSDAY: 'THURSDAY',
    FRIDAY: 'FRIDAY',
    SATURDAY: 'SATURDAY',
  } as const;

  constructor(page: Page) {
    this.page = page;
  }

  // Admin screens have no navigation entry from the home page, so they are opened by URL
  async goto() {
    await this.page.goto(`${config.baseUrl}/bahmni-v2/appointments/admin/services`);
  }

  // ---- Services list ----
  getServicesHeading(): Locator {
    return this.page.getByRole('heading', { name: 'Services', level: 2 });
  }

  getAddServiceButton(): Locator {
    return this.page.getByTestId('all-services-action-data-table-action-button-test-id');
  }

  getServicesTable(): Locator {
    return this.page.getByRole('table', { name: 'Services' });
  }

  // Fallback: no testid on list rows, so match the row by its name cell
  getServiceRow(serviceName: string): Locator {
    return this.getServicesTable()
      .getByRole('row')
      .filter({ has: this.page.getByRole('cell', { name: serviceName, exact: true }) });
  }

  async clickAddService() {
    await this.getAddServiceButton().click();
  }

  // ---- Add Service form ----
  getServiceNameInput(): Locator {
    return this.page.getByTestId('add-appointment-details-service-name-test-id');
  }

  getDescriptionInput(): Locator {
    return this.page.getByTestId('add-appointment-details-service-description-test-id');
  }

  getSpecialityCombobox(): Locator {
    return this.page.getByRole('combobox', { name: 'Speciality' });
  }

  getLocationCombobox(): Locator {
    return this.page.getByRole('combobox', { name: 'Location' });
  }

  getDurationInput(): Locator {
    return this.page.getByTestId('add-appointment-details-service-duration-mins-test-id');
  }

  // The availability row ids carry a generated suffix (e.g. start-time-rihvt8f-test-id), so match by prefix/suffix
  getStartTimeInput(): Locator {
    return this.page.locator('[data-testid^="start-time-"][data-testid$="-test-id"]').first();
  }

  getStartTimeMeridiemSelect(): Locator {
    return this.page.locator('[data-testid^="start-time-"][data-testid$="-meridiem"]').first();
  }

  getEndTimeInput(): Locator {
    return this.page.locator('[data-testid^="end-time-"][data-testid$="-test-id"]').first();
  }

  getEndTimeMeridiemSelect(): Locator {
    return this.page.locator('[data-testid^="end-time-"][data-testid$="-meridiem"]').first();
  }

  getMaxLoadInput(): Locator {
    return this.page.locator('[data-testid^="max-load-"]').first();
  }

  getDayButton(day: string): Locator {
    return this.page.locator(`[data-testid^="days-of-week-"][data-testid$="-${day}-btn-test-id"]`).first();
  }

  getSaveButton(): Locator {
    return this.page.getByTestId('save-btn-test-id');
  }

  getBackButton(): Locator {
    return this.page.getByTestId('back-btn-test-id');
  }

  getSaveFailedNotification(): Locator {
    return this.page.getByRole('status').filter({ hasText: 'Save Failed' }).first();
  }

  getUnsavedChangesModal(): Locator {
    return this.page.getByTestId('add-service-unsaved-changes-modal');
  }

  async fillServiceName(name: string) {
    await this.getServiceNameInput().fill(name);
  }

  async fillDescription(description: string) {
    await this.getDescriptionInput().fill(description);
  }

  async selectSpeciality(speciality: string) {
    await this.getSpecialityCombobox().click();
    await this.page.getByRole('option', { name: speciality, exact: true }).click();
  }

  async selectLocation(location: string) {
    await this.getLocationCombobox().click();
    await this.page.getByRole('option', { name: location, exact: true }).click();
  }

  async fillDuration(minutes: number) {
    await this.getDurationInput().fill(String(minutes));
  }

  async fillStartTime(time: string, meridiem: string) {
    await this.getStartTimeInput().fill(time);
    await this.getStartTimeMeridiemSelect().selectOption(meridiem);
  }

  async fillEndTime(time: string, meridiem: string) {
    await this.getEndTimeInput().fill(time);
    await this.getEndTimeMeridiemSelect().selectOption(meridiem);
  }

  async fillMaxLoad(maxLoad: number) {
    await this.getMaxLoadInput().fill(String(maxLoad));
  }

  // Every day starts selected; clicking a day toggles it off/on
  async toggleDay(day: string) {
    await this.getDayButton(day).click();
  }

  async clickSave() {
    await this.getSaveButton().click();
  }
}
