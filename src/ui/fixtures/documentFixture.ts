// Test-scoped fixture: API patient + pre-uploaded documents, uploaded before dashboard nav so the documents widget sees them on first render.
import { test as base, Page } from '@playwright/test';
import { PageFactory } from '../pages/PageFactory';
import { ActionFactory } from '../actions/ActionFactory';
import { DocumentApiHelper } from '../../utils/document-api-helper';
import {
  SharedClinicalContext,
  createSharedClinicalContext,
  disposeSharedClinicalContext,
} from './sharedClinicalContext';

type DocumentSetup = {
  bahmni: PageFactory;
  actions: ActionFactory;
  page: Page;
  patientUuid: string;
};

type DocumentFixtures = {
  documentSetup: DocumentSetup;
};

type SharedDocumentFixtures = {
  sharedDocumentContext: SharedClinicalContext;
  sharedDocumentSetup: DocumentSetup;
};

const DOCUMENT_IDENTIFIER = 'patientImageAndHistory';
const DOCUMENT_TYPE = 'Patient File';
const TOTAL_DOCUMENTS = 2;

const DOCUMENTS_TO_UPLOAD = [
  {
    fileName: 'PatientHistory',
    filePath: 'test-data/common/patientHistory.pdf',
    fileType: 'pdf',
    format: 'pdf',
    contentType: 'application/pdf',
  },
  {
    fileName: 'Prescription',
    filePath: 'test-data/common/prescription.png',
    fileType: 'image',
    format: 'png',
    contentType: 'image/png',
  },
];

export const test = base.extend<DocumentFixtures>({
  documentSetup: async ({ browser }, use) => {
    const ctx = await createSharedClinicalContext(browser, 'api', async ({ apiContext, patientUuid }) => {
      const documentApi = new DocumentApiHelper(apiContext);
      await documentApi.uploadAndRegisterDocuments(patientUuid, DOCUMENTS_TO_UPLOAD);
    });

    await use({ bahmni: ctx.bahmni, actions: ctx.actions, page: ctx.page, patientUuid: ctx.patientUuid });

    await disposeSharedClinicalContext(ctx);
  },
});

// Worker-scoped variant: one browser session (and one seeded patient) shared by every test in the worker,
// for serial describes whose tests each start from the home page and register their own patient.
export const sharedTest = base.extend<object, SharedDocumentFixtures>({
  sharedDocumentContext: [
    async ({ browser }, use) => {
      const ctx = await createSharedClinicalContext(browser, 'api', async ({ apiContext, patientUuid }) => {
        const documentApi = new DocumentApiHelper(apiContext);
        await documentApi.uploadAndRegisterDocuments(patientUuid, DOCUMENTS_TO_UPLOAD);
      });
      await use(ctx);
      await disposeSharedClinicalContext(ctx);
    },
    { scope: 'worker' },
  ],

  sharedDocumentSetup: [
    async ({ sharedDocumentContext }, use) => {
      const { bahmni, actions, page, patientUuid } = sharedDocumentContext;
      await use({ bahmni, actions, page, patientUuid });
    },
    { scope: 'worker' },
  ],
});

export { expect } from './expectExtensions';
export { DOCUMENT_IDENTIFIER, DOCUMENT_TYPE, TOTAL_DOCUMENTS };
