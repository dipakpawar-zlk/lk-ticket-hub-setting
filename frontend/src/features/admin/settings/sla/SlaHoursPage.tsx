import { DAYS, HOLIDAYS, TIME_ZONES } from '../data/sla'
import { Button, Chip, Field, PageHead, Panel, Select, TextInput, useToast } from '../ui'
import styles from './SlaHoursPage.module.css'

/**
 * Settings → SLA & hours (reference screen W8). The boxes can be typed in but nothing is checked or saved,
 * and the holiday ✕ and "+ Add date" do nothing, as in the reference. Only Save does something: it shows a message.
 * TODO(backend): load the saved values, and save them with the Save button.
 */
export function SlaHoursPage() {
  const toast = useToast()

  return (
    <>
      <PageHead
        title="SLA & hours"
        description="When a request becomes overdue. Used by the Queue and Metrics."
      />
      <Panel className={styles.form}>
        <Field label="SLA">
          <span className={styles.inline}>
            <TextInput type="number" defaultValue={1} min={1} className={styles.number} />
            business day(s) from when the request is raised
          </span>
        </Field>
        <Field as="div" label="Business days">
          <div className={styles.days}>
            {DAYS.map((day) => (
              <label key={day.name} className={styles.day}>
                <input type="checkbox" defaultChecked={day.business} /> {day.name}
              </label>
            ))}
          </div>
        </Field>
        <Field as="div" label="Business hours">
          <span className={styles.inline}>
            <TextInput type="time" defaultValue="09:00" /> to <TextInput type="time" defaultValue="18:00" />
          </span>
        </Field>
        <Field label="Time zone" help="Dates, weeks and due times use this time zone. [A] default">
          <Select className={styles.zone} defaultValue={TIME_ZONES[0]}>
            {TIME_ZONES.map((zone) => (
              <option key={zone}>{zone}</option>
            ))}
          </Select>
        </Field>
        <Field as="div" label="Holidays">
          <div className={styles.holidays}>
            {HOLIDAYS.map((holiday) => (
              <Chip key={holiday}>{holiday} ✕</Chip>
            ))}
          </div>
          <span className={styles.inlineTop}>
            <TextInput type="date" aria-label="Add holiday" />
            <Button small>+ Add date</Button>
          </span>
        </Field>
        <div>
          <Button variant="primary" onClick={() => toast('Not saved: saving SLA settings is not built yet.')}>
            Save
          </Button>
        </div>
      </Panel>
    </>
  )
}
