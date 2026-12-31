import { useLocale } from '../Locale/LocaleHooks.js'
import ModalDialogConfirm from '../Modal/Templates/ModalDialogs/ModalDialogConfirm.js'

function ModalTelmiOSUpdateConfirm ({currentVersion, latestVersion, isFlamMigration, onConfirm, onClose}) {
  const {getLocale} = useLocale()
  const message = isFlamMigration ?
    getLocale('telmios-update-flam-confirm', currentVersion, latestVersion) :
    getLocale('telmios-update-confirm', currentVersion, latestVersion)

  return <ModalDialogConfirm title={getLocale('telmios-update')}
                             message={message}
                             onConfirm={onConfirm}
                             onClose={onClose}/>
}

export default ModalTelmiOSUpdateConfirm
