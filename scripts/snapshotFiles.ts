/// <reference types="node" />
/**
 * Write a generated snapshot under a filename that is served as immutable.
 *
 * The filename carries the cache version, so silently replacing its bytes
 * would violate the published cache contract. Refuse a different payload and
 * tell the operator which version constant to bump.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'

export type SnapshotWriteResult = 'written' | 'unchanged'

export function writeImmutableSnapshot(
  path: string,
  body: string,
  label: string,
  versionConstant: string
): SnapshotWriteResult {
  if (existsSync(path)) {
    if (readFileSync(path, 'utf8') === body) return 'unchanged'

    throw new Error(
      `${label} snapshot content changed for ${path}. `
      + `Bump ${versionConstant} so the immutable filename changes, then `
      + 'regenerate.'
    )
  }

  writeFileSync(path, body, 'utf8')
  return 'written'
}
