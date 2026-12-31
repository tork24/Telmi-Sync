import { useEffect, useMemo, useRef, useState } from 'react'
import { useElectronEmitter, useElectronListener } from '../Electron/Hooks/UseElectronEvent.js'
import TelmiOSContext from './TelmiOSContext.js'
import { useModal } from '../Modal/ModalHooks.js'
import ModalElectronTaskVisualizer from '../Electron/Modal/ModalElectronTaskVisualizer.js'
import ModalTelmiOSUpdateConfirm from './ModalTelmiOSUpdateConfirm.js'

const formatVersion = (v) => {
  if (!v) {
    return ''
  }
  return v.major + '.' + v.minor + '.' + v.fix + (v.suffix ? '-' + v.suffix : '')
}

const telmiOSToString = (telmiOS) => {
  return telmiOS === null ?
    '' :
    telmiOS.drive + '_' + telmiOS.telmiOS.label + '-v' + formatVersion(telmiOS.telmiOS.version)
}

const {ipcRenderer} = window.require('electron')

function TelmiOSProvider ({children}) {
  const
    [telmiOS, setTelmiOS] = useState(null),
    [diskusage, setDiskusage] = useState(null),
    [stories, setStories] = useState([]),
    [music, setMusic] = useState([]),
    lastCheckedRef = useRef(''),
    {addModal, rmModal} = useModal(),
    data = useMemo(() => ({...telmiOS, diskusage, stories, music}), [telmiOS, diskusage, stories, music])

  useElectronListener(
    'telmios-data',
    (t) => {
      if (telmiOSToString(t) !== telmiOSToString(telmiOS)) {
        setTelmiOS(t)
        if (t === null) {
          lastCheckedRef.current = ''
          setDiskusage(null)
          setStories([])
          setMusic([])
        }
      }
    },
    [setTelmiOS, telmiOS]
  )

  useElectronListener('telmios-diskusage-data', (du) => setDiskusage(du), [setDiskusage])
  useElectronEmitter('telmios-diskusage', [telmiOS])

  useEffect(
    () => {
      if (telmiOS !== null) {
        const key = telmiOSToString(telmiOS)
        if (key !== lastCheckedRef.current) {
          lastCheckedRef.current = key
          ipcRenderer.send('telmios-check-update', telmiOS)
        }
      }
    },
    [telmiOS]
  )

  useElectronListener(
    'telmios-check-update-data',
    (info) => {
      if (info && info.hasUpdate && telmiOS !== null) {
        addModal((key) => {
          const modal = <ModalTelmiOSUpdateConfirm key={key}
                                                   currentVersion={info.currentVersion}
                                                   latestVersion={info.latestVersion}
                                                   isFlamMigration={info.isFlamMigration}
                                                   onConfirm={() => {
                                                     addModal((key2) => {
                                                       const updateModal = <ModalElectronTaskVisualizer key={key2}
                                                                                                        taskName="telmios-update"
                                                                                                        dataSent={[telmiOS]}
                                                                                                        onClose={() => rmModal(updateModal)}/>
                                                       return updateModal
                                                     })
                                                   }}
                                                   onClose={() => rmModal(modal)}/>
          return modal
        })
      }
    },
    [telmiOS, addModal, rmModal]
  )

  useElectronListener('telmios-stories-data', (telmiOSStories) => setStories(telmiOSStories), [setStories])
  useElectronEmitter('telmios-stories-get', [telmiOS])

  useElectronListener('telmios-musics-data', (telmiOSMusics) => setMusic(telmiOSMusics), [setMusic])
  useElectronEmitter('telmios-musics-get', [telmiOS])

  return <TelmiOSContext.Provider value={data}>{children}</TelmiOSContext.Provider>
}

export default TelmiOSProvider
