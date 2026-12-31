const
  versionStringToObject = (str) => {
    if (typeof str !== 'string') {
      return null
    }
    const cleaned = str.trim().replace(/^v/i, '')
    const dashIndex = cleaned.indexOf('-')
    const core = dashIndex === -1 ? cleaned : cleaned.substring(0, dashIndex)
    const suffix = dashIndex === -1 ? '' : cleaned.substring(dashIndex + 1).toLowerCase()
    const parts = core.split('.').map((v) => parseInt(v, 10))
    if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
      return null
    }
    return {major: parts[0], minor: parts[1], fix: parts[2], suffix}
  },

  versionObjectToString = (v) => {
    if (v === null || v === undefined) {
      return ''
    }
    if (typeof v === 'string') {
      return v.trim().replace(/^v/i, '')
    }
    return v.major + '.' + v.minor + '.' + v.fix + (v.suffix ? '-' + v.suffix : '')
  },

  isFlamVersion = (v) => {
    const vo = typeof v === 'string' ? versionStringToObject(v) : v
    return vo !== null && typeof vo.suffix === 'string' && vo.suffix.includes('flam')
  },

  isNewerVersion = (a, b) => {
    const
      va = typeof a === 'string' ? versionStringToObject(a) : a,
      vb = typeof b === 'string' ? versionStringToObject(b) : b

    if (va === null || vb === null) {
      return false
    }

    if (
      va.major < vb.major ||
      (va.major === vb.major && va.minor < vb.minor) ||
      (va.major === vb.major && va.minor === vb.minor && va.fix < vb.fix)
    ) {
      return true
    }

    // Same numeric version: prompt migration from non-FLAM (official) to FLAM fork
    if (
      va.major === vb.major &&
      va.minor === vb.minor &&
      va.fix === vb.fix &&
      !isFlamVersion(va) &&
      isFlamVersion(vb)
    ) {
      return true
    }

    return false
  }

export { versionStringToObject, versionObjectToString, isFlamVersion, isNewerVersion }
