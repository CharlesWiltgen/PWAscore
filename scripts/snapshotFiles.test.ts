/// <reference types="node" />
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeImmutableSnapshot } from './snapshotFiles'

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pwascore-snapshot-'))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('writeImmutableSnapshot', () => {
  test('writes a new snapshot once', () => {
    const path = join(dir, 'caniuse-v1.json')

    expect(writeImmutableSnapshot(path, '{"a":1}\n', 'caniuse', 'CACHE_VERSION')).toBe('written')
    expect(readFileSync(path, 'utf8')).toBe('{"a":1}\n')
  })

  test('leaves an identical snapshot untouched', () => {
    const path = join(dir, 'caniuse-v1.json')
    writeFileSync(path, '{"a":1}\n', 'utf8')

    expect(writeImmutableSnapshot(path, '{"a":1}\n', 'caniuse', 'CACHE_VERSION')).toBe(
      'unchanged'
    )
    expect(readFileSync(path, 'utf8')).toBe('{"a":1}\n')
  })

  test('refuses to overwrite an immutable filename with different bytes', () => {
    const path = join(dir, 'caniuse-v1.json')
    writeFileSync(path, '{"a":1}\n', 'utf8')

    expect(() =>
      writeImmutableSnapshot(path, '{"a":2}\n', 'caniuse', 'CACHE_VERSION')
    ).toThrow(/bump .*CACHE_VERSION/i)
    expect(readFileSync(path, 'utf8')).toBe('{"a":1}\n')
  })
})
