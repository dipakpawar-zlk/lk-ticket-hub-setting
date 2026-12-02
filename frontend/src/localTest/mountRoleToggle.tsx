import { createRoot } from 'react-dom/client'

import { RoleToggle } from './RoleToggle'

/** LOCAL TESTING ONLY. Puts the role toggle in its own React root above the app, and makes room for it. */
const host = document.createElement('div')
host.id = 'local-test-role-toggle'
document.body.appendChild(host)
document.body.style.paddingTop = '40px'
createRoot(host).render(<RoleToggle />)
