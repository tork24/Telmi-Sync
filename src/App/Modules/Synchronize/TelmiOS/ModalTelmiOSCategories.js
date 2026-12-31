import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocale } from '../../../Components/Locale/LocaleHooks.js'
import { useElectronListener } from '../../../Components/Electron/Hooks/UseElectronEvent.js'
import ModalLayoutPadded from '../../../Components/Modal/ModalLayoutPadded.js'
import ModalTitle from '../../../Components/Modal/ModalTitle.js'
import ModalContent from '../../../Components/Modal/ModalContent.js'
import ButtonIconTextImage from '../../../Components/Buttons/IconsTexts/ButtonIconTextImage.js'
import ButtonIconTextMicrophone from '../../../Components/Buttons/IconsTexts/ButtonIconTextMicrophone.js'
import ButtonIconTextMusic from '../../../Components/Buttons/IconsTexts/ButtonIconTextMusic.js'
import ButtonIconPlay from '../../../Components/Buttons/Icons/ButtonIconPlay.js'
import ButtonIconStop from '../../../Components/Buttons/Icons/ButtonIconStop.js'
import ButtonIconTrash from '../../../Components/Buttons/Icons/ButtonIconTrash.js'

import styles from './ModalTelmiOSCategories.module.scss'

const {ipcRenderer} = window.require('electron')

function ModalTelmiOSCategories ({telmiOS, onClose}) {
  const
    {getLocale} = useLocale(),
    [categories, setCategories] = useState([]),
    [busyMap, setBusyMap] = useState({}),
    [statusBanner, setStatusBanner] = useState(null),
    [playingName, setPlayingName] = useState(null),
    categoriesRef = useRef([]),
    labelSaveTimerRef = useRef(null),
    dirtyGroupedRef = useRef(new Map()),
    dirtyLabelRef = useRef(new Map()),
    audioRef = useRef(null)

  const stopAudio = useCallback(
    () => {
      if (audioRef.current) {
        audioRef.current.pause()
        audioRef.current.src = ''
        audioRef.current = null
      }
      setPlayingName(null)
    },
    []
  )

  const persistCategories = useCallback(
    (nextList, changedName) => {
      if (labelSaveTimerRef.current) {
        clearTimeout(labelSaveTimerRef.current)
        labelSaveTimerRef.current = null
      }
      if (telmiOS && telmiOS.drive && Array.isArray(nextList)) {
        ipcRenderer.send('telmios-categories-save', telmiOS, nextList, changedName || '')
      }
    },
    [telmiOS]
  )

  useEffect(
    () => {
      if (telmiOS && telmiOS.drive) {
        ipcRenderer.send('telmios-categories-get', telmiOS)
      }
    },
    [telmiOS]
  )

  useEffect(
    () => () => {
      if (labelSaveTimerRef.current) {
        clearTimeout(labelSaveTimerRef.current)
        labelSaveTimerRef.current = null
      }
      stopAudio()
    },
    [stopAudio]
  )

  useElectronListener(
    'telmios-categories-data',
    (data) => {
      if (Array.isArray(data)) {
        const dirtyGrouped = dirtyGroupedRef.current
        const dirtyLabel = dirtyLabelRef.current
        const merged = data.map((c) => ({
          ...c,
          grouped: dirtyGrouped.has(c.name) ? dirtyGrouped.get(c.name) : c.grouped,
          label: dirtyLabel.has(c.name) ? dirtyLabel.get(c.name) : (c.label || '')
        }))
        categoriesRef.current = merged
        setCategories(merged)
      }
    },
    [setCategories]
  )

  useElectronListener(
    'telmios-category-action-status',
    (payload) => {
      if (!payload || !payload.type || !payload.status) {
        return
      }
      const {categoryName, type, status, message} = payload
      if (type !== 'save' && categoryName) {
        setBusyMap((prev) => {
          const next = {...prev}
          if (status === 'running') {
            next[categoryName] = type
          } else {
            delete next[categoryName]
          }
          return next
        })
      }
      if (type === 'save' && status === 'success') {
        if (!labelSaveTimerRef.current) {
          dirtyGroupedRef.current.clear()
          dirtyLabelRef.current.clear()
        }
        return
      }
      setStatusBanner({type, status, categoryName: categoryName || '', message: message || ''})
    },
    [setBusyMap, setStatusBanner]
  )

  const onToggleGrouped = useCallback(
    (name, checked) => {
      dirtyGroupedRef.current.set(name, checked)
      const next = categoriesRef.current.map((c) => c.name === name ? {...c, grouped: checked} : c)
      categoriesRef.current = next
      setCategories(next)
      persistCategories(next, name)
    },
    [setCategories, persistCategories]
  )

  const onChangeLabel = useCallback(
    (name, value) => {
      dirtyLabelRef.current.set(name, value)
      const next = categoriesRef.current.map((c) => c.name === name ? {...c, label: value} : c)
      categoriesRef.current = next
      setCategories(next)
      if (labelSaveTimerRef.current) {
        clearTimeout(labelSaveTimerRef.current)
      }
      labelSaveTimerRef.current = setTimeout(() => {
        labelSaveTimerRef.current = null
        persistCategories(categoriesRef.current, name)
      }, 450)
    },
    [setCategories, persistCategories]
  )

  const onBlurLabel = useCallback(
    (name) => {
      if (labelSaveTimerRef.current) {
        persistCategories(categoriesRef.current, name)
      }
    },
    [persistCategories]
  )

  const onSetImage = useCallback(
    (cat) => ipcRenderer.send('telmios-category-set-image', telmiOS, cat),
    [telmiOS]
  )

  const onSetAudio = useCallback(
    (cat) => {
      if (playingName === cat.name) {
        stopAudio()
      }
      ipcRenderer.send('telmios-category-set-audio', telmiOS, cat)
    },
    [telmiOS, playingName, stopAudio]
  )

  const onGenerateAudio = useCallback(
    (cat) => {
      if (playingName === cat.name) {
        stopAudio()
      }
      if (labelSaveTimerRef.current) {
        persistCategories(categoriesRef.current, cat.name)
      }
      setBusyMap((prev) => ({...prev, [cat.name]: 'audio'}))
      setStatusBanner({type: 'audio', status: 'running', categoryName: cat.name, message: ''})
      ipcRenderer.send('telmios-category-generate-audio', telmiOS, cat)
    },
    [telmiOS, playingName, stopAudio, persistCategories]
  )

  const onTogglePlayAudio = useCallback(
    (cat) => {
      if (playingName === cat.name) {
        stopAudio()
        return
      }
      stopAudio()
      if (!cat.audio) {
        return
      }
      const audio = new Audio(cat.audio)
      audioRef.current = audio
      setPlayingName(cat.name)
      audio.onended = () => {
        if (audioRef.current === audio) {
          audioRef.current = null
          setPlayingName(null)
        }
      }
      audio.onerror = () => {
        if (audioRef.current === audio) {
          audioRef.current = null
          setPlayingName(null)
        }
      }
      audio.play().catch(() => {
        if (audioRef.current === audio) {
          audioRef.current = null
          setPlayingName(null)
        }
      })
    },
    [playingName, stopAudio]
  )

  const onDeleteCategory = useCallback(
    (cat) => {
      if (playingName === cat.name) {
        stopAudio()
      }
      dirtyGroupedRef.current.delete(cat.name)
      dirtyLabelRef.current.delete(cat.name)
      ipcRenderer.send('telmios-category-delete', telmiOS, cat)
    },
    [telmiOS, playingName, stopAudio]
  )

  const handleClose = useCallback(
    () => {
      if (labelSaveTimerRef.current) {
        persistCategories(categoriesRef.current, '')
      }
      onClose()
    },
    [persistCategories, onClose]
  )

  const renderStatusBanner = () => {
    if (!statusBanner) {
      return null
    }
    const {type, status, categoryName, message} = statusBanner
    let className = styles.statusRunning
    let text = ''
    if (type === 'save') {
      className = styles.statusError
      const detail = message ? getLocale(message) : ''
      text = getLocale('telmios-category-save-error') + (detail ? ' : ' + detail : '')
    } else if (status === 'running') {
      className = styles.statusRunning
      text = getLocale(type === 'audio' ? 'telmios-category-audio-running' : 'telmios-category-image-running', categoryName)
    } else if (status === 'success') {
      className = styles.statusSuccess
      const key = type === 'delete' ?
        'telmios-category-delete-success' :
        (type === 'audio' ? 'telmios-category-audio-success' : 'telmios-category-image-success')
      text = getLocale(key, categoryName)
    } else {
      className = styles.statusError
      const key = type === 'delete' ?
        'telmios-category-delete-error' :
        (type === 'audio' ? 'telmios-category-audio-error' : 'telmios-category-image-error')
      const title = getLocale(key)
      const detail = message ? getLocale(message) : ''
      text = title + ' (' + categoryName + ')' + (detail ? ' : ' + detail : '')
    }
    return <div className={[styles.statusBanner, className].join(' ')}>{text}</div>
  }

  return <ModalLayoutPadded isClosable={true}
                            onClose={handleClose}>
    <ModalTitle>{getLocale('telmios-categories')} :</ModalTitle>
    <ModalContent>
      <p className={styles.meta}>{getLocale('telmios-categories-help')}</p>
      {renderStatusBanner()}
      {
        categories.length === 0 ?
          <p className={styles.empty}>{getLocale('telmios-categories-empty')}</p> :
          <ul className={styles.list}>
            {
              categories.map((cat) => {
                const busyType = busyMap[cat.name] || null
                const isBusy = busyType !== null
                const isPlaying = playingName === cat.name
                return <li key={cat.name} className={[styles.row, cat.grouped ? styles.rowGrouped : ''].join(' ')}>
                  {
                    cat.hasImage && cat.image ?
                      <img className={styles.thumb} src={cat.image} alt=""/> :
                      <div className={styles.thumbPlaceholder}>640×480</div>
                  }
                  <div className={styles.info}>
                    <span className={styles.name}>{cat.name}</span>
                    <span className={styles.meta}>
                      {cat.count} {(cat.count === 1 ? getLocale('story') : getLocale('stories')).toLowerCase()} · {cat.hasAudio ? 'MP3 ✓' : getLocale('telmios-category-no-audio')}
                    </span>
                    <input type="text"
                           className={styles.labelInput}
                           value={cat.label || ''}
                           placeholder={getLocale('telmios-category-tts-placeholder', cat.name)}
                           onChange={(e) => onChangeLabel(cat.name, e.target.value)}
                           onBlur={() => onBlurLabel(cat.name)}/>
                  </div>
                  <label className={[styles.toggleLabel, cat.grouped ? styles.toggleLabelOn : ''].join(' ')}>
                    <input type="checkbox"
                           className={styles.switchInput}
                           checked={cat.grouped}
                           onChange={(e) => onToggleGrouped(cat.name, e.target.checked)}/>
                    <span className={styles.switchTrack}>
                      <span className={styles.switchThumb}/>
                    </span>
                    <span>{cat.grouped ? getLocale('telmios-category-grouped-on') : getLocale('telmios-category-grouped-off')}</span>
                  </label>
                  <div className={styles.actions}>
                    {
                      cat.hasAudio && cat.audio &&
                      (isPlaying ?
                        <ButtonIconStop className={styles.playButton}
                                        title={getLocale('telmios-category-stop-audio')}
                                        onClick={() => onTogglePlayAudio(cat)}/> :
                        <ButtonIconPlay className={styles.playButton}
                                        title={getLocale('telmios-category-play-audio')}
                                        onClick={() => onTogglePlayAudio(cat)}/>)
                    }
                    <ButtonIconTextImage text={busyType === 'image' ? 'PNG...' : 'PNG'}
                                         rounded={true}
                                         disabled={isBusy}
                                         onClick={() => onSetImage(cat)}/>
                    <ButtonIconTextMicrophone text={busyType === 'audio' ? 'TTS...' : 'TTS'}
                                              rounded={true}
                                              disabled={isBusy}
                                              onClick={() => onGenerateAudio(cat)}/>
                    <ButtonIconTextMusic text={busyType === 'audio' ? '...' : 'MP3'}
                                         rounded={true}
                                         disabled={isBusy}
                                         title={getLocale('telmios-category-import-audio')}
                                         onClick={() => onSetAudio(cat)}/>
                    {
                      cat.count === 0 &&
                      <ButtonIconTrash className={styles.deleteButton}
                                       title={getLocale('telmios-category-delete')}
                                       disabled={isBusy}
                                       onClick={() => onDeleteCategory(cat)}/>
                    }
                  </div>
                </li>
              })
            }
          </ul>
      }
    </ModalContent>
  </ModalLayoutPadded>
}

export default ModalTelmiOSCategories
