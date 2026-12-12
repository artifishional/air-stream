import { stream2 as stream } from '../stream.mjs'

const { describe, test, expect } = globalThis

describe('ups', () => {
  test('ups example', (done) => {
    const proJ = jest.fn()
    const ups = stream.ups(10)
    const hook = ups.get(({ value }) => proJ(value))
    setTimeout(() => {
      hook()
      expect(proJ.mock.calls).toEqual([
        [1], [2], [3], [4], [5],
      ])
      done()
    }, 450)
  })
})
