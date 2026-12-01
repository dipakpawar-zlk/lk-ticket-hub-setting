import { Link } from 'react-router'

import { NAME_CHANGE_FIELDS } from '../data/requestTypes'
import { SETTINGS_SCREENS } from '../layout/navConfig'
import {
  Button,
  Callout,
  Chip,
  Field,
  LinkButton,
  PageHead,
  Panel,
  PanelCaption,
  SectionTitle,
  Select,
  TextInput,
  Toggle,
  ui,
  useToast,
} from '../ui'
import styles from './RequestTypes.module.css'

/**
 * Settings → Request types → Edit (reference screen W7, edit). It always shows "Name change", as the
 * reference does. Remove, Add field and Add fixed value are for show and do nothing.
 * TODO(backend): load the chosen type, and save and publish it.
 */
export function RequestTypeEditPage() {
  const toast = useToast()

  return (
    <>
      <PageHead
        crumb={
          <Link to={SETTINGS_SCREENS.types.path} className={ui.link}>
            ← Request types
          </Link>
        }
        title="Request type: Name change"
        description="v2 published · the draft has changes that aren't live yet"
        actions={<Toggle on>Active</Toggle>}
      />
      <Panel className={styles.details}>
        <Field label="Name">
          <TextInput type="text" defaultValue="Name change" />
        </Field>
        <Field label="Description">
          <TextInput type="text" defaultValue="Customer legal name change" />
        </Field>
      </Panel>

      <section>
        <SectionTitle>Form fields</SectionTitle>
        <Panel>
          <PanelCaption>
            What the agent fills in, and where each answer goes in Zoho when a team lead clicks Apply &
            Complete.
          </PanelCaption>
          {NAME_CHANGE_FIELDS.map((field) => (
            <div key={field.label} className={styles.fieldRow}>
              <span className={styles.grip} aria-hidden="true">
                ≡
              </span>
              <b>{field.label}</b>
              <Chip>{field.kind}</Chip>
              <span className={ui.muted}>{field.need}</span>
              <span>
                → {field.goes}
                {field.leadFields && (
                  <>
                    {' '}
                    <Select aria-label="Lead field" defaultValue={field.leadFields[0]}>
                      {field.leadFields.map((option) => (
                        <option key={option}>{option}</option>
                      ))}
                    </Select>
                  </>
                )}
              </span>
              <LinkButton danger className={styles.remove} aria-label="Remove field">
                ✕
              </LinkButton>
            </div>
          ))}
          <div className={styles.addRow}>
            <Button small>+ Add field</Button>
          </div>
        </Panel>
      </section>

      <section>
        <SectionTitle>Fixed values on complete</SectionTitle>
        <Panel>
          <PanelCaption>
            Set a Lead field to the same value every time, for example Lead Status for Do Not Contact.
          </PanelCaption>
          <div className={ui.muted}>None</div>
          <div className={styles.addRow}>
            <Button small>+ Add fixed value</Button>
          </div>
        </Panel>
      </section>

      <Callout tone="ok" icon="✓" title="Checked against the live Zoho Lead fields">
        <div className={styles.checks}>
          <span>All fields exist in Zoho</span>
          <span>All can be written</span>
          <span>Types match</span>
          <span>A Zoho Task is always created on the Lead</span>
        </div>
      </Callout>

      <div className={styles.actions}>
        <Button onClick={() => toast('Shows the agent form as agents will see it')}>
          Preview agent form
        </Button>
        <Button onClick={() => toast('Not saved: saving drafts is not built yet.')}>Save draft</Button>
        <Button variant="primary" onClick={() => toast('Not published: publishing is not built yet.')}>
          Publish v3
        </Button>
      </div>
    </>
  )
}
