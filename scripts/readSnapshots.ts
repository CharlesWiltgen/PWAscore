/// <reference types="node" />
/**
 * Point the compatibility loader at the generated snapshot files for Node
 * build scripts (score history and initial-state generation).
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setSnapshotFetcher } from '../app/utils/canIUseLoader'

export function installSnapshotFileFetcher(publicDataDir: string): void {
  setSnapshotFetcher(async (url) => {
    const file = join(publicDataDir, url.replace(/^\/data\//, ''))
    try {
      return new Response(readFileSync(file), {
        headers: { 'content-type': 'application/json' }
      })
    } catch {
      throw new Error(
        `Missing data snapshot ${url}; run pnpm run generate-data-snapshots first`
      )
    }
  })
}
