import { stream2 as stream } from '../stream.mjs'
import { async } from '../../utils.mjs'
import { DomEvent } from './helpers.js'

const {
  describe, test, expect,

} = globalThis
const target = new DomEvent()

describe('events', () => {
  test('initialize without event', (done) => {
    const _ = async()
    const expected = [
      0,
    ]
    const queue1 = expected.values()
    stream
      .fromEvent(target, 'test-event')
      .reduce(() => 1, { local: 0 })
      .get(({ value }) => {
        expect(value).toEqual(queue1.next().value)
      })
    _(() => setTimeout(() => queue1.next().done && done()))
  })
})
