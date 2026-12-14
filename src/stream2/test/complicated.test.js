import { stream2 as stream } from '../stream.mjs'
import { async } from '../../utils.mjs'
import Propagate from '../propagate.mjs'

const { describe, test, expect } = globalThis

describe('complicated', () => {
  test('Classic combine from several source', (done) => {
    const _ = async()
    const expected = [
      [0, 10],
      [2, 10],
      [2, 14],
      [5, 14],
      [5, 20],
    ]
    const queue1 = expected.values()
    let cb1
    const rc1 = stream.fromCbFn((_cb1) => {
      cb1 = _cb1
    })
    let cb2
    const rc2 = stream.fromCbFn((_cb2) => {
      cb2 = _cb2
    })
    _(() => {
      cb1(2)
      cb2(2)
    })
    _(() => {
      cb1(3)
      cb2(3)
    })
    const red1 = rc1
      .reduce(() => (acc, next) => acc + next, { local: 0 })
    const red2 = rc2
      .reduce(() => (acc, next) => acc + next * 2, { local: 10 })
    stream
      .with(
        [red1, red2],
        () => (updates, combined) => combined.map(({ value }) => value),
      )
      .get(({ value }) => expect(value).toEqual(queue1.next().value))
    _(() => queue1.next().done && done())
  })

  test('Connecting with ret4 after full message queue from the same source', (done) => {
    const _ = async()
    const expected = [
      [2, 14],
      [5, 20],
    ]
    const queue1 = expected.values()
    const rc = stream.fromCbFn((cb) => {
      _(() => cb(2))
      _(() => cb(3))
    })
    const red1 = rc
      .reduce(() => (acc, next) => acc + next, { local: 0 })
    const red2 = rc
      .reduce(() => (acc, next) => acc + next * 2, { local: 10 })
    red1.get()
    red2.get()
    _(() => {
      stream
        .with(
          [red1, red2],
          () => (updates, combined) => combined.map(({ value }) => value),
        )
        .get(({ value }) => expect(value).toEqual(queue1.next().value))
    })
    _(() => queue1.next().done && done())
  })

  test('Connecting with ret4 from the same source', (done) => {
    const _ = async()
    const expected = [
      [0, 10],
      [2, 14],
      [5, 20],
    ]
    const queue1 = expected.values()
    const rc = stream.fromCbFn((cb) => {
      _(() => cb(2))
      _(() => cb(3))
    })
    const red1 = rc
      .reduce(() => (acc, next) => acc + next, { local: 0 })
    const red2 = rc
      .reduce(() => (acc, next) => acc + next * 2, { local: 10 })
    stream
      .with(
        [red1, red2],
        () => (updates, combined) => combined.map(({ value }) => value),
      )
      .get(({ value }) => {
        expect(value).toEqual(queue1.next().value)
      })
    _(() => queue1.next().done && done())
  })

  test('Cancel queue event with ret4 from the same source', (done) => {
    const _ = async()
    const expected = [
      'reT4',
      [0, 10],
      [-2, 6],
      'reT4',
      [0, 10],
      [3, 16],
    ]
    const queue1 = expected.values()
    const rc = stream.fromCbFn((cb) => {
      _(() => cb(-2))
      _(() => cb(3))
    })
    const red1 = rc
      .reduce(() => (acc, next) => {
        if (next < 0) {
          Propagate.interrupt({ msg: 'Don\'t use unexpected values' })
        }
        return acc + next
      }, { local: 0 })
    const red2 = rc
      .reduce(() => (acc, next) => acc + next * 2, { local: 10 })
    stream
      .with(
        [red1, red2],
        () => (updates, combined) => combined.map(({ value }) => value),
      )
      .side(() => {
        expect('reT4').toEqual(queue1.next().value)
        return ([{ value }]) => {
          expect(value).toEqual(queue1.next().value)
        }
      })
      .connect()
    _(() => queue1.next().done && done())
  })

  /**
   * Граф зависимостей (полная модель game.ts: local +
   * remote игроки в combineAll -> withlatest -> combine):
   *
   *   bridge$ ──> players$ ──> [p1$(local+remote), p2$(remote)] ──> combineAll() (allPaddles$)
   *                                                                        |         \
   *   tick$ (ups) ─────────────────────────────────────────────> withlatest([allPaddles$])
   *                                                                        |          |
   *                                                                     ball$         |
   *                                                                        \         /
   *                                                                   combine([allPaddles$, ball$])
   */
  test('game.ts full diamond topology with combineAll, withlatest and combine', (done) => {
    const _ = async()
    const results = []

    const bridge$ = stream.fromCbFn((cb) => {
      _(() => cb({ path: 'players', data: [/**/'p1', 'p2'/**/] }))
      _(() => cb({ path: 'p1', data: 200 }))
      _(() => cb({ path: 'p2', data: 200 }))
    })

    const makeWay = (path) => bridge$
      .filter((m) => m.path === path)
      .map((m) => m.data)

    const input$ = stream.fromCbFn(() => {})
    const moveStep$ = input$.filter((d) => d !== 0)
    const tick$ = stream.ups(20).store()

    const players$ = stream
      .emptyChannel()
      .reduce((_, next) => next, { remote: makeWay('players') })

    const cache = new Map()
    const getPaddle = (id) => {
      if (!cache.has(id)) {
        const src$ = id === 'p1' ? moveStep$ : stream.emptyChannel()
        const x$ = src$.reduce((acc, v) => acc + v, { remote: makeWay(id) })
        cache.set(id, x$.map((x) => ({ id, x })).store())
      }
      return cache.get(id)
    }

    const allPaddles$ = players$
      .map((ids) => ids.map(getPaddle))
      .store()
      .combineAll()

    const ball$ = tick$
      .withlatest([allPaddles$], ([tick, paddles]) => ({ tick, paddles }))
      .reduce((acc, { tick }) => tick, { local: 0 })

    const unsub = stream
      .combine([allPaddles$, ball$], ([paddles, ball]) => ({ paddles, ball }))
      .get(({ value }) => {
        results.push(value)
      })

    setTimeout(() => {
      unsub()
      expect(results.length).toBeGreaterThan(0)
      done()
    }, 120)
  })
})
