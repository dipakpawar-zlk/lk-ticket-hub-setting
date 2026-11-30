import { Link } from 'react-router'

import { REQUEST_TYPES } from '../data/requestTypes'
import { SETTINGS_SCREENS } from '../layout/navConfig'
import { Badge, Button, buttonClass, PageHead, TableCard, Toggle, ui, useToast } from '../ui'
import styles from './RequestTypes.module.css'

/** Settings → Request types (reference screen W7). The switches and the new-type button are for show, as in the reference. */
export function RequestTypesPage() {
  const toast = useToast()

  return (
    <>
      <PageHead
        title="Request types"
        description="What agents can raise, and what each type changes in Zoho. No code changes needed."
        actions={
          <Button variant="primary" onClick={() => toast('Opens an empty request type')}>
            + New request type
          </Button>
        }
      />
      <TableCard>
        <thead>
          <tr>
            <th>Name</th>
            <th>What it does in Zoho</th>
            <th className={ui.num}>Form fields</th>
            <th>Version</th>
            <th>Active</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {REQUEST_TYPES.map((type) => (
            <tr key={type.name}>
              <td>
                <b>{type.name}</b>
                <div className={`${ui.muted} ${styles.desc}`}>{type.desc}</div>
              </td>
              <td>{type.actions}</td>
              <td className={ui.num}>{type.fields}</td>
              <td className={ui.nowrap}>
                {type.version} published
                {type.draft && (
                  <>
                    {' · '}
                    <Badge tone="amber">Draft has changes</Badge>
                  </>
                )}
              </td>
              <td>
                <Toggle on={type.active}>{type.active ? 'On' : 'Off'}</Toggle>
              </td>
              <td>
                {/* TODO(backend): the Edit link will open the chosen type. The reference always opens "Name change". */}
                <Link to={SETTINGS_SCREENS.typeEdit.path} className={buttonClass({ small: true })}>
                  Edit
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </TableCard>
    </>
  )
}
