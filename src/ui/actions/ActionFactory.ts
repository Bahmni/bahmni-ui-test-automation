import { PageFactory } from '../pages/PageFactory';
import { AuthActions } from './authActions';
import { RegistrationActions } from './registrationActions';
import { ClinicalActions } from './clinicalActions';
import { ObservationActions } from './observationActions';
import { DocumentActions } from './documentActions';
import { LabEntryActions } from './labEntryActions';
import { ReportActions } from './reportActions';
import { PrintPrescriptionActions } from './printPrescriptionActions';

export class ActionFactory {
  readonly auth: AuthActions;
  readonly registration: RegistrationActions;
  readonly clinical: ClinicalActions;
  readonly observation: ObservationActions;
  readonly document: DocumentActions;
  readonly labEntry: LabEntryActions;
  readonly report: ReportActions;
  readonly printPrescription: PrintPrescriptionActions;

  constructor(pageFactory: PageFactory) {
    this.auth = new AuthActions(pageFactory);
    this.registration = new RegistrationActions(pageFactory);
    this.clinical = new ClinicalActions(pageFactory);
    this.observation = new ObservationActions(pageFactory);
    this.document = new DocumentActions(pageFactory);
    this.labEntry = new LabEntryActions(pageFactory);
    this.report = new ReportActions(pageFactory);
    this.printPrescription = new PrintPrescriptionActions(pageFactory);
  }
}
