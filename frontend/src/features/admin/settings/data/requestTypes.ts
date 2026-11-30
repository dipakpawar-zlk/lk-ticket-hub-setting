export type RequestType = {
  name: string
  desc: string
  /** For example "v3". The list shows it as "v3 published". */
  version: string
  /** True when there is a draft with changes that are not live yet. */
  draft: boolean
  active: boolean
  /** How many fields the agent fills in. */
  fields: number
  /** What the type does in Zoho, in words. */
  actions: string
}

/**
 * The reference's sample request types. All of it is made up.
 * TODO(backend): GET /api/v1/admin/request-types will replace this list.
 */
export const REQUEST_TYPES: RequestType[] = [
  {
    name: 'Address change',
    desc: 'Customer moved; update the Lead address',
    version: 'v3',
    draft: false,
    active: true,
    fields: 4,
    actions: 'Update 4 Lead fields',
  },
  {
    name: 'Do Not Contact',
    desc: 'Customer asks not to be contacted',
    version: 'v1',
    draft: false,
    active: true,
    fields: 0,
    actions: 'Set Lead Status = DNC',
  },
  {
    name: 'Evidence upload',
    desc: 'Customer sends documents',
    version: 'v2',
    draft: false,
    active: true,
    fields: 1,
    actions: 'Attach files to Lead',
  },
  {
    name: 'Name change',
    desc: 'Customer legal name change',
    version: 'v2',
    draft: true,
    active: true,
    fields: 3,
    actions: 'Update 2 Lead fields, attach files',
  },
  {
    name: 'Phone change',
    desc: 'New phone number',
    version: 'v1',
    draft: false,
    active: false,
    fields: 1,
    actions: 'Update 1 Lead field',
  },
]

/** One form field of the request type being edited, and where its answer goes in Zoho. */
export type FormFieldRow = {
  label: string
  kind: string
  need: 'required' | 'optional'
  goes: string
  /**
   * The Lead fields offered in the dropdown, the first one being the chosen one. Left out when the answer
   * does not go to a single Lead field (a file is attached to the Lead instead).
   * TODO(backend): Zoho field API names live in configuration, never in business logic (CLAUDE.md).
   * These are demo text only.
   */
  leadFields?: string[]
}

/** The reference's sample form fields for "Name change". */
export const NAME_CHANGE_FIELDS: FormFieldRow[] = [
  {
    label: 'First name',
    kind: 'text',
    need: 'required',
    goes: 'Update Lead field',
    leadFields: ['First Name · First_Name', 'Mobile · Mobile', 'Street · Street'],
  },
  {
    label: 'Last name',
    kind: 'text',
    need: 'required',
    goes: 'Update Lead field',
    leadFields: ['Last Name · Last_Name', 'Mobile · Mobile', 'Street · Street'],
  },
  { label: 'Proof', kind: 'file', need: 'optional', goes: 'Attach files to Lead' },
]
