export type DocumentTemplate = 'a4' | 'mini80mm';

export interface DocumentPreferences {
  salesOrderTemplate: DocumentTemplate;
  purchaseOrderTemplate: DocumentTemplate;
  dispatchTemplate: DocumentTemplate;
  journalTemplate: DocumentTemplate;
}

export const DOCUMENT_PRINT_DEFAULTS: DocumentPreferences = {
  salesOrderTemplate: 'a4',
  purchaseOrderTemplate: 'a4',
  dispatchTemplate: 'a4',
  journalTemplate: 'a4',
};
