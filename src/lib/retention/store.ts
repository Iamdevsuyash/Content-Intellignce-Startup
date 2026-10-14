import type { OutreachCreate, RetentionContact, RetentionContactUpdate, RetentionLanguage, RetentionOutreach } from "./types";
import type { ValidInput } from "./validate";

export class DuplicateContactError extends Error {
  constructor() {
    super("A contact with this phone number already exists");
  }
}

/**
 * Persistence for retention data, kept apart from the main Repository so the module can be added
 * or removed without touching it. Every method is scoped to the workspace; a foreign id behaves as
 * "not found". Inputs arrive already validated (see validate.ts).
 */
export interface RetentionStore {
  listContacts(workspaceId: string): Promise<RetentionContact[]>;
  getContact(workspaceId: string, id: string): Promise<RetentionContact | null>;
  /** Throws DuplicateContactError when the workspace already has the phone number. */
  createContact(workspaceId: string, input: ValidInput, defaultLanguage: RetentionLanguage): Promise<RetentionContact>;
  /** Only the fields present in `patch` change. `optedOut` true/false sets or clears the opt-out. */
  updateContact(workspaceId: string, id: string, patch: RetentionContactUpdate): Promise<RetentionContact | null>;
  deleteContact(workspaceId: string, id: string): Promise<void>;
  /**
   * Creates new contacts and updates existing ones (matched by phone) with the fields the file
   * carried. Never clears an opt-out. Returns counts.
   */
  upsertContacts(workspaceId: string, inputs: ValidInput[], defaultLanguage: RetentionLanguage): Promise<{ created: number; updated: number }>;
  listOutreach(workspaceId: string, since: Date): Promise<RetentionOutreach[]>;
  /** Records a message and bumps nothing else. Null when the contact is not in this workspace. */
  recordOutreach(workspaceId: string, data: OutreachCreate): Promise<RetentionOutreach | null>;
}
